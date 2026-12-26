import "server-only";
import { randomUUID } from "node:crypto";
import { SarvamError, sarvamRequest } from "./client";

export const DOCUMENT_PARSE_PATH = "/doc-ai/v1/job/parse";
/** Default Document AI Parse model; docs say omit `model` to use it. */
export const SARVAM_VISION_MODEL = "sarvam-vision-v1";
export const DOCUMENT_AI_MAX_BYTES = 100 * 1024 * 1024;
export const DOCUMENT_AI_ALLOWED_EXTENSIONS = [
  "pdf",
  "png",
  "jpg",
  "jpeg",
  "tif",
  "tiff",
  "docx",
  "zip",
] as const;

export type DocumentParseStatus =
  | "pending"
  | "running"
  | "completed"
  | "partially_completed"
  | "failed"
  | "rejected";

export type DocumentOutputFormat = "md" | "html" | "json";
export type DocumentContentType = "printed" | "handwritten" | "mixed";

const TERMINAL_STATUSES = new Set<DocumentParseStatus>([
  "completed",
  "partially_completed",
  "failed",
  "rejected",
]);

const ALL_STATUSES = new Set<DocumentParseStatus>([
  "pending",
  "running",
  "completed",
  "partially_completed",
  "failed",
  "rejected",
]);

export function isTerminalParseStatus(status: DocumentParseStatus): boolean {
  return TERMINAL_STATUSES.has(status);
}

export function documentExtension(fileName: string): string {
  const base = fileName.trim().toLowerCase();
  const dot = base.lastIndexOf(".");
  return dot >= 0 ? base.slice(dot + 1) : "";
}

export function isSupportedDocumentFile(fileName: string): boolean {
  const extension = documentExtension(fileName);
  return (DOCUMENT_AI_ALLOWED_EXTENSIONS as readonly string[]).includes(extension);
}

function parseStatus(value: unknown): DocumentParseStatus {
  if (typeof value === "string" && ALL_STATUSES.has(value as DocumentParseStatus)) {
    return value as DocumentParseStatus;
  }
  throw new SarvamError("Document AI returned an unknown job status", {
    kind: "invalid_response",
    code: "BAD_DOCUMENT_STATUS",
  });
}

export interface ParseJobSubmission {
  jobId: string;
  status: DocumentParseStatus;
  runId: string | null;
}

export interface SubmitParseOptions {
  languageCode: string;
  fileName: string;
  outputFormat?: DocumentOutputFormat;
  contentType?: DocumentContentType;
  idempotencyKey?: string;
}

/** Submit a Parse job (`POST /doc-ai/v1/job/parse`). Returns immediately with a job id. */
export async function submitDocumentParse(
  file: Blob,
  options: SubmitParseOptions
): Promise<ParseJobSubmission> {
  if (file.size === 0) {
    throw new SarvamError("Document file is empty", { code: "EMPTY_FILE" });
  }
  if (file.size > DOCUMENT_AI_MAX_BYTES) {
    throw new SarvamError("Document file is too large", { code: "FILE_TOO_LARGE" });
  }
  if (!isSupportedDocumentFile(options.fileName)) {
    throw new SarvamError("Unsupported document file type", { code: "UNSUPPORTED_FILE_TYPE" });
  }

  const form = new FormData();
  form.append("file", file, options.fileName);
  form.append("language", options.languageCode);
  form.append("output_format", options.outputFormat ?? "md");
  if (options.contentType) form.append("content_type", options.contentType);

  const res = await sarvamRequest(
    DOCUMENT_PARSE_PATH,
    {
      method: "POST",
      headers: { "Idempotency-Key": options.idempotencyKey ?? randomUUID() },
      body: form,
    },
    { timeoutMs: 120_000, retries: 1 }
  );

  let data: { job_id?: unknown; status?: unknown; run_id?: unknown };
  try {
    data = (await res.json()) as typeof data;
  } catch (error) {
    throw new SarvamError("Document AI returned a non-JSON response", {
      kind: "invalid_response",
      cause: error,
    });
  }
  if (typeof data.job_id !== "string" || !data.job_id.trim()) {
    throw new SarvamError("Document AI did not return a job id", {
      kind: "invalid_response",
      code: "MISSING_JOB_ID",
    });
  }

  return {
    jobId: data.job_id,
    status: parseStatus(data.status),
    runId: typeof data.run_id === "string" ? data.run_id : null,
  };
}

export interface ParseJobStatus {
  jobId: string;
  status: DocumentParseStatus;
  errorMessage: string | null;
  pagesTotal: number | null;
  pagesProcessed: number | null;
  pagesSucceeded: number | null;
  pagesFailed: number | null;
}

function numberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function errorMessageFrom(value: unknown): string | null {
  if (!value || typeof value !== "object") return null;
  const error = value as { message?: unknown };
  return typeof error.message === "string" && error.message.trim() ? error.message.trim() : null;
}

/** Poll a Parse job (`GET /doc-ai/v1/job/{job_id}/status`). */
export async function getDocumentParseStatus(jobId: string): Promise<ParseJobStatus> {
  if (!jobId.trim()) {
    throw new SarvamError("Document AI job id is required", { code: "MISSING_JOB_ID" });
  }
  const res = await sarvamRequest(
    `/doc-ai/v1/job/${encodeURIComponent(jobId)}/status`,
    { method: "GET" },
    { timeoutMs: 30_000, retries: 1 }
  );
  let data: {
    job_id?: unknown;
    status?: unknown;
    error?: unknown;
    usage?: { pages_total?: unknown; pages_processed?: unknown; pages_succeeded?: unknown; pages_failed?: unknown };
    documents?: unknown;
  };
  try {
    data = (await res.json()) as typeof data;
  } catch (error) {
    throw new SarvamError("Document AI returned a non-JSON status response", {
      kind: "invalid_response",
      cause: error,
    });
  }

  const status = parseStatus(data.status);
  let errorMessage = errorMessageFrom(data.error);
  if (!errorMessage && Array.isArray(data.documents)) {
    for (const document of data.documents) {
      const candidate = errorMessageFrom((document as { error?: unknown } | null)?.error);
      if (candidate) {
        errorMessage = candidate;
        break;
      }
    }
  }

  return {
    jobId: typeof data.job_id === "string" ? data.job_id : jobId,
    status,
    errorMessage,
    pagesTotal: numberOrNull(data.usage?.pages_total),
    pagesProcessed: numberOrNull(data.usage?.pages_processed),
    pagesSucceeded: numberOrNull(data.usage?.pages_succeeded),
    pagesFailed: numberOrNull(data.usage?.pages_failed),
  };
}

/**
 * Extract ordered plain text from a Parse `/results` JSON response.
 * Sorts documents as returned, pages by `page_num` and blocks by `reading_order`.
 */
export function extractParseTextFromResult(result: unknown): string {
  if (!result || typeof result !== "object") return "";
  const payload = result as { type?: unknown; documents?: unknown };
  if (payload.type !== "digitise" || !Array.isArray(payload.documents)) return "";

  const documentTexts: string[] = [];
  for (const document of payload.documents) {
    if (!document || typeof document !== "object") continue;
    const pages = Array.isArray((document as { pages?: unknown }).pages)
      ? ((document as { pages?: unknown[] }).pages as unknown[])
      : [];
    const orderedPages = pages
      .map((page, index) => ({ page, index }))
      .sort((left, right) => {
        const leftPage = (left.page as { page_num?: unknown } | null)?.page_num;
        const rightPage = (right.page as { page_num?: unknown } | null)?.page_num;
        const leftNum = typeof leftPage === "number" ? leftPage : left.index;
        const rightNum = typeof rightPage === "number" ? rightPage : right.index;
        return leftNum - rightNum || left.index - right.index;
      });

    const pageTexts: string[] = [];
    for (const { page } of orderedPages) {
      if (!page || typeof page !== "object") continue;
      const blocks = Array.isArray((page as { blocks?: unknown }).blocks)
        ? ((page as { blocks?: unknown[] }).blocks as unknown[])
        : [];
      const orderedBlocks = blocks
        .map((block, index) => ({ block, index }))
        .sort((left, right) => {
          const leftOrder = (left.block as { reading_order?: unknown } | null)?.reading_order;
          const rightOrder = (right.block as { reading_order?: unknown } | null)?.reading_order;
          const leftNum = typeof leftOrder === "number" ? leftOrder : left.index;
          const rightNum = typeof rightOrder === "number" ? rightOrder : right.index;
          return leftNum - rightNum || left.index - right.index;
        })
        .map(({ block }) => {
          const text = (block as { text?: unknown } | null)?.text;
          return typeof text === "string" ? text.trim() : "";
        })
        .filter(Boolean);
      if (orderedBlocks.length > 0) pageTexts.push(orderedBlocks.join("\n\n"));
    }
    if (pageTexts.length > 0) documentTexts.push(pageTexts.join("\n\n"));
  }

  return documentTexts.join("\n\n").trim();
}

/** Fetch ordered text from a finished Parse job (`GET /doc-ai/v1/job/{job_id}/results`). */
export async function getDocumentParseText(
  jobId: string
): Promise<{ text: string; status: DocumentParseStatus }> {
  const res = await sarvamRequest(
    `/doc-ai/v1/job/${encodeURIComponent(jobId)}/results`,
    { method: "GET" },
    { timeoutMs: 60_000, retries: 1 }
  );
  let data: unknown;
  try {
    data = await res.json();
  } catch (error) {
    throw new SarvamError("Document AI returned a non-JSON results response", {
      kind: "invalid_response",
      cause: error,
    });
  }

  const status = parseStatus((data as { status?: unknown } | null)?.status);
  if (!isTerminalParseStatus(status)) {
    throw new SarvamError("Document AI results are not ready yet", { code: "RESULTS_NOT_READY" });
  }
  const text = extractParseTextFromResult(data);
  if (!text) {
    throw new SarvamError("Document AI returned no readable text", {
      kind: "invalid_response",
      code: "EMPTY_PARSE_RESULT",
    });
  }
  return { text, status };
}
