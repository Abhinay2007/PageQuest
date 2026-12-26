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
import { assertAiQuotaAvailable, consumeAiQuota } from "@/features/ai/server/quota";
import {
  getCustomPassage,
  prepareDocumentPassage,
  type CustomPassage,
  type PreparedDocumentPassage,
} from "./custom-passages";
import {
  CUSTOM_PASSAGE_MAX_COUNT,
  CUSTOM_PASSAGE_TITLE_MAX_CHARS,
} from "@/features/library/passage-text";

export interface DocumentParseJobView {
  jobId: string;
  title: string;
  lang: Lang;
  status: DocumentParseStatus;
  passageId: string | null;
  hasParsedText: boolean;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ImportedDocumentResult {
  job: DocumentParseJobView;
  passage: CustomPassage;
}

const DEFAULT_LIST_LIMIT = 20;
const MAX_LIST_LIMIT = 50;

function hasCachedText(row: DocumentParseJobRow): boolean {
  return typeof row.parsed_text === "string" && row.parsed_text.length > 0;
}

function toJobView(row: DocumentParseJobRow): DocumentParseJobView {
  return {
    jobId: row.job_id,
    title: row.title,
    lang: row.lang,
    status: row.status,
    passageId: row.passage_id,
    hasParsedText: hasCachedText(row),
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

export async function listDocumentParseJobs(
  supabase: SupabaseClient,
  userId: string,
  limit: number = DEFAULT_LIST_LIMIT
): Promise<DocumentParseJobView[]> {
  const safeLimit = Math.min(MAX_LIST_LIMIT, Math.max(1, Math.trunc(limit)));
  const { data, error } = await supabase
    .from("document_parse_jobs")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(safeLimit);
  throwDbError(error, "list document parse jobs");
  return ((data ?? []) as DocumentParseJobRow[]).map(toJobView);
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

  await assertAiQuotaAvailable(supabase, userId, "document_parse", { now });
  const submission = await submitDocumentParse(input.file, {
    fileName: input.fileName,
    languageCode: langToSarvamCode(input.lang),
    outputFormat: "md",
    contentType: input.contentType,
  });

  // Failed/validation-rejected submits above do not cost quota; count only
  // real Sarvam Parse jobs that were accepted.
  await consumeAiQuota(supabase, userId, "document_parse", { now });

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
      parsed_text: null,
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

interface FinalizeOutcomeRow {
  outcome?: string | null;
  passage_id?: string | null;
}

async function runFinalizeDocumentImport(
  supabase: SupabaseClient,
  userId: string,
  jobId: string,
  prepared: PreparedDocumentPassage,
  parsedText: string,
  now: Date
): Promise<{ outcome: string; passageId: string | null }> {
  const { data, error } = await supabase.rpc("finalize_document_import", {
    p_job_id: jobId,
    p_user_id: userId,
    p_title: prepared.title,
    p_lang: prepared.lang,
    p_paragraphs: prepared.paragraphs,
    p_parsed_text: parsedText,
    p_now: now.toISOString(),
  });
  throwDbError(error, "finalize document import");

  const result = (Array.isArray(data) ? data[0] : data) as FinalizeOutcomeRow | undefined;
  return {
    outcome: typeof result?.outcome === "string" ? result.outcome : "",
    passageId: typeof result?.passage_id === "string" ? result.passage_id : null,
  };
}

async function clearPassageLink(
  supabase: SupabaseClient,
  userId: string,
  jobId: string,
  now: Date
): Promise<void> {
  const { error } = await supabase
    .from("document_parse_jobs")
    .update({ passage_id: null, updated_at: now.toISOString() })
    .eq("job_id", jobId)
    .eq("user_id", userId);
  throwDbError(error, "clear deleted document passage link");
}

export async function importDocumentParseJob(
  supabase: SupabaseClient,
  userId: string,
  jobId: string,
  now: Date = new Date()
): Promise<ImportedDocumentResult> {
  return singleflight(`document-import:${userId}:${jobId}`, async () => {
    let initial = await loadOwnedJob(supabase, userId, jobId);

    if (initial.passage_id) {
      const existing = await getCustomPassage(supabase, userId, initial.passage_id);
      if (existing) {
        return { job: toJobView(initial), passage: existing };
      }
      // Passage was deleted; clear the dangling link and allow re-import if results still exist.
      await clearPassageLink(supabase, userId, initial.job_id, now);
      initial = { ...initial, passage_id: null };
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

    let parsedText = hasCachedText(row) ? (row.parsed_text as string) : "";
    if (!parsedText) {
      const parsed = await getDocumentParseText(row.job_id);
      parsedText = parsed.text;
      // Cache the real Sarvam result so retries after validation/limit/quota
      // failures do not fetch the results endpoint again.
      const { error: cacheError } = await supabase
        .from("document_parse_jobs")
        .update({ parsed_text: parsedText, updated_at: now.toISOString() })
        .eq("job_id", row.job_id)
        .eq("user_id", userId);
      throwDbError(cacheError, "cache parsed document text");
    }

    const prepared = prepareDocumentPassage({
      title: row.title,
      lang: row.lang,
      text: parsedText,
    });

    for (let attempt = 0; attempt < 2; attempt++) {
      const finalized = await runFinalizeDocumentImport(
        supabase,
        userId,
        row.job_id,
        prepared,
        parsedText,
        now
      );

      if (finalized.outcome === "created" || finalized.outcome === "existing") {
        if (!finalized.passageId) {
          throw new ApiError(500, "DATABASE_ERROR", "Document import save nahi ho paya.");
        }
        const passage = await getCustomPassage(supabase, userId, finalized.passageId);
        if (passage) {
          const updatedRow = await loadOwnedJob(supabase, userId, row.job_id);
          return { job: toJobView(updatedRow), passage };
        }
        if (finalized.outcome === "existing") {
          // A stale link pointed at a deleted passage; clear it and retry once.
          await clearPassageLink(supabase, userId, row.job_id, now);
          continue;
        }
        throw new ApiError(500, "DATABASE_ERROR", "Imported passage load nahi ho paya.");
      }

      if (finalized.outcome === "not_found") {
        throw new ApiError(404, "PARSE_JOB_NOT_FOUND", "Yeh document job nahi mila.");
      }
      if (finalized.outcome === "failed") {
        throw new ApiError(422, "PARSE_FAILED", "Document parse nahi ho paya — dusra page try karo.");
      }
      if (finalized.outcome === "not_ready") {
        throw new ApiError(
          409,
          "PARSE_NOT_READY",
          "Document abhi parse ho raha hai — thodi der baad phir try karo."
        );
      }
      if (finalized.outcome === "limit") {
        throw new ApiError(
          409,
          "PASSAGE_LIMIT_REACHED",
          `Apne custom passages ki limit (${CUSTOM_PASSAGE_MAX_COUNT}) poori ho gayi — kuch purane delete karo.`
        );
      }
      throw new ApiError(500, "DATABASE_ERROR", "Document import save nahi ho paya.");
    }

    throw new ApiError(500, "DATABASE_ERROR", "Document import save nahi ho paya.");
  });
}
