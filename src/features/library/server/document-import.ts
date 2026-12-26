import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { langToSarvamCode, type Lang } from "@/content/languages";
import { ApiError } from "@/lib/api/errors";
import { singleflight } from "@/lib/cache/singleflight";
import {
  getDocumentParseStatus,
  getDocumentParseText,
  isTerminalParseStatus,
  submitDocumentParse,
  type DocumentContentType,
  type DocumentParseStatus,
} from "@/lib/sarvam/vision";
import { throwDbError } from "@/lib/supabase/errors";
import type { DocumentParseJobRow } from "@/types/database";
import { consumeAiQuota } from "@/features/ai/server/quota";
import {
  createCustomPassageFromDocument,
  getCustomPassage,
  type CustomPassage,
} from "./custom-passages";
import { CUSTOM_PASSAGE_TITLE_MAX_CHARS } from "@/features/library/passage-text";

export interface DocumentParseJobView {
  jobId: string;
  title: string;
  lang: Lang;
  status: DocumentParseStatus;
  passageId: string | null;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ImportedDocumentResult {
  job: DocumentParseJobView;
  passage: CustomPassage;
}

function toJobView(row: DocumentParseJobRow): DocumentParseJobView {
  return {
    jobId: row.job_id,
    title: row.title,
    lang: row.lang,
    status: row.status,
    passageId: row.passage_id,
    errorMessage: row.error_message,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function loadOwnedJob(
  supabase: SupabaseClient,
  userId: string,
  jobId: string
): Promise<DocumentParseJobRow> {
  const cleaned = jobId.trim();
  if (!cleaned) {
    throw new ApiError(404, "PARSE_JOB_NOT_FOUND", "Yeh document job nahi mila.");
  }
  const { data, error } = await supabase
    .from("document_parse_jobs")
    .select("*")
    .eq("job_id", cleaned)
    .eq("user_id", userId)
    .maybeSingle();
  throwDbError(error, "load document parse job");
  if (!data) {
    throw new ApiError(404, "PARSE_JOB_NOT_FOUND", "Yeh document job nahi mila.");
  }
  return data as DocumentParseJobRow;
}

async function refreshJobStatus(
  supabase: SupabaseClient,
  row: DocumentParseJobRow,
  now: Date
): Promise<DocumentParseJobRow> {
  if (isTerminalParseStatus(row.status)) return row;
  const live = await getDocumentParseStatus(row.job_id);
  const { data, error } = await supabase
    .from("document_parse_jobs")
    .update({
      status: live.status,
      error_message: live.errorMessage,
      updated_at: now.toISOString(),
    })
    .eq("job_id", row.job_id)
    .eq("user_id", row.user_id)
    .select("*")
    .single();
  throwDbError(error, "update document parse job status");
  if (!data) {
    throw new ApiError(500, "DATABASE_ERROR", "Document job update nahi ho paya.");
  }
  return data as DocumentParseJobRow;
}

export async function createDocumentParseJob(
  supabase: SupabaseClient,
  userId: string,
  input: {
    file: Blob;
    fileName: string;
    title: string;
    lang: Lang;
    contentType?: DocumentContentType;
  },
  now: Date = new Date()
): Promise<DocumentParseJobView> {
  const title = input.title.replace(/\s+/g, " ").trim();
  if (!title) {
    throw new ApiError(422, "INVALID_TITLE", "Passage ka shirshak likho.");
  }
  if (title.length > CUSTOM_PASSAGE_TITLE_MAX_CHARS) {
    throw new ApiError(
      422,
      "TITLE_TOO_LONG",
      `Shirshak ${CUSTOM_PASSAGE_TITLE_MAX_CHARS} akshar se chhota rakho.`
    );
  }

  await consumeAiQuota(supabase, userId, "document_parse", { now });
  const submission = await submitDocumentParse(input.file, {
    fileName: input.fileName,
    languageCode: langToSarvamCode(input.lang),
    outputFormat: "md",
    contentType: input.contentType,
  });

  const { data, error } = await supabase
    .from("document_parse_jobs")
    .insert({
      job_id: submission.jobId,
      user_id: userId,
      title,
      lang: input.lang,
      status: submission.status,
      passage_id: null,
      error_message: null,
      created_at: now.toISOString(),
      updated_at: now.toISOString(),
    })
    .select("*")
    .single();
  throwDbError(error, "create document parse job");
  if (!data) {
    throw new ApiError(500, "DATABASE_ERROR", "Document job save nahi ho paya.");
  }
  return toJobView(data as DocumentParseJobRow);
}

export async function getDocumentParseJob(
  supabase: SupabaseClient,
  userId: string,
  jobId: string,
  now: Date = new Date()
): Promise<DocumentParseJobView> {
  const row = await loadOwnedJob(supabase, userId, jobId);
  const refreshed = await refreshJobStatus(supabase, row, now);
  return toJobView(refreshed);
}

export async function importDocumentParseJob(
  supabase: SupabaseClient,
  userId: string,
  jobId: string,
  now: Date = new Date()
): Promise<ImportedDocumentResult> {
  return singleflight(`document-import:${userId}:${jobId}`, async () => {
    const initial = await loadOwnedJob(supabase, userId, jobId);

    if (initial.passage_id) {
      const existing = await getCustomPassage(supabase, userId, initial.passage_id);
      if (existing) {
        return { job: toJobView(initial), passage: existing };
      }
      // Passage was deleted; clear the dangling link and allow re-import if results still exist.
      const { data: cleared, error: clearError } = await supabase
        .from("document_parse_jobs")
        .update({ passage_id: null, updated_at: now.toISOString() })
        .eq("job_id", initial.job_id)
        .eq("user_id", userId)
        .select("*")
        .single();
      throwDbError(clearError, "clear deleted document passage link");
      if (!cleared) {
        throw new ApiError(500, "DATABASE_ERROR", "Document job update nahi ho paya.");
      }
      initial.passage_id = null;
    }

    const row = await refreshJobStatus(supabase, initial, now);
    if (!isTerminalParseStatus(row.status)) {
      throw new ApiError(
        409,
        "PARSE_NOT_READY",
        "Document abhi parse ho raha hai — thodi der baad phir try karo."
      );
    }
    if (row.status === "failed" || row.status === "rejected") {
      throw new ApiError(422, "PARSE_FAILED", "Document parse nahi ho paya — dusra page try karo.");
    }

    const parsed = await getDocumentParseText(row.job_id);
    const passage = await createCustomPassageFromDocument(
      supabase,
      userId,
      { title: row.title, lang: row.lang, text: parsed.text },
      now
    );

    const { data: updated, error: updateError } = await supabase
      .from("document_parse_jobs")
      .update({
        status: row.status,
        passage_id: passage.id,
        error_message: null,
        updated_at: now.toISOString(),
      })
      .eq("job_id", row.job_id)
      .eq("user_id", userId)
      .select("*")
      .single();
    throwDbError(updateError, "link document parse job to passage");
    if (!updated) {
      throw new ApiError(500, "DATABASE_ERROR", "Document job update nahi ho paya.");
    }

    return { job: toJobView(updated as DocumentParseJobRow), passage };
  });
}
