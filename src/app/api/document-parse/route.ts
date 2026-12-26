import { DEFAULT_LANG, isLang, type Lang } from "@/content/languages";
import { ApiError } from "@/lib/api/errors";
import { defineRoute } from "@/lib/api/route";
import { formString, parseFormData } from "@/lib/api/request";
import {
  DOCUMENT_AI_MAX_BYTES,
  isSupportedDocumentFile,
  type DocumentContentType,
} from "@/lib/sarvam/vision";
import {
  createDocumentParseJob,
  listDocumentParseJobs,
} from "@/features/library/server/document-import";

const CONTENT_TYPES: readonly DocumentContentType[] = ["printed", "handwritten", "mixed"];

function parseContentType(raw: string | null): DocumentContentType {
  if (!raw || !raw.trim()) return "printed";
  const cleaned = raw.trim();
  if ((CONTENT_TYPES as readonly string[]).includes(cleaned)) {
    return cleaned as DocumentContentType;
  }
  throw new ApiError(422, "INVALID_CONTENT_TYPE", "Document type printed, handwritten ya mixed hona chahiye.");
}

function defaultTitleFromFileName(fileName: string): string {
  const withoutExtension = fileName.replace(/\.[^.]+$/, "");
  const cleaned = withoutExtension.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  return cleaned || "Document";
}

export const GET = defineRoute({ auth: "profile" }, async ({ supabase, user }) => {
  const jobs = await listDocumentParseJobs(supabase, user.id);
  return { jobs };
});

export const POST = defineRoute({ auth: "profile", status: 201 }, async ({ request, supabase, user }) => {
  const form = await parseFormData(request, "Document form sahi nahi hai.");

  const ownership = (formString(form, "ownershipConfirmed") ?? "").trim().toLowerCase();
  if (ownership !== "true" && ownership !== "1") {
    throw new ApiError(
      422,
      "OWNERSHIP_REQUIRED",
      "Confirm karo ki yeh page tumhara hai ya public domain hai."
    );
  }

  const uploaded = form.get("file");
  if (!uploaded || typeof uploaded === "string") {
    throw new ApiError(400, "MISSING_DOCUMENT", "Document file (PDF, image ya DOCX) bhejo.");
  }
  if (uploaded.size === 0) {
    throw new ApiError(400, "EMPTY_DOCUMENT", "Document file khali hai.");
  }
  if (uploaded.size > DOCUMENT_AI_MAX_BYTES) {
    throw new ApiError(413, "DOCUMENT_TOO_LARGE", "Document 100 MB se chhota hona chahiye.");
  }

  const fileName = uploaded.name || formString(form, "fileName")?.trim() || "document.pdf";
  if (!isSupportedDocumentFile(fileName)) {
    throw new ApiError(
      422,
      "UNSUPPORTED_FILE_TYPE",
      "PDF, PNG, JPG, TIFF, DOCX ya ZIP file upload karo."
    );
  }

  const rawLang = (formString(form, "lang") ?? "").trim();
  let lang: Lang = DEFAULT_LANG;
  if (rawLang) {
    if (!isLang(rawLang)) {
      throw new ApiError(422, "INVALID_LANGUAGE", "Yeh bhasha supported nahi hai.");
    }
    lang = rawLang;
  }

  const title = formString(form, "title")?.trim() || defaultTitleFromFileName(fileName);
  const contentType = parseContentType(formString(form, "contentType"));

  const job = await createDocumentParseJob(supabase, user.id, {
    file: uploaded,
    fileName,
    title,
    lang,
    contentType,
  });
  return { job };
});
