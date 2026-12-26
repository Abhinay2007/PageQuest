import "server-only";
import {
  ProviderError,
  classifyProviderStatus,
  type ProviderFailureKind,
} from "@/lib/errors";
import { getSarvamEnv } from "@/lib/env";

export const SARVAM_BASE_URL = "https://api.sarvam.ai";

export class SarvamError extends ProviderError {
  readonly code: string | null;
  readonly requestId: string | null;

  constructor(
    message: string,
    options: {
      status?: number | null;
      kind?: ProviderFailureKind;
      code?: string | null;
      requestId?: string | null;
      cause?: unknown;
    } = {}
  ) {
    super(message, {
      status: options.status,
      kind: options.kind ?? classifyProviderStatus(options.status),
      cause: options.cause,
    });
    this.name = "SarvamError";
    this.code = options.code ?? null;
    this.requestId = options.requestId ?? null;
  }
}

interface SarvamRequestOptions {
  /** Total timeout in milliseconds (per attempt). */
  timeoutMs?: number;
  /** Number of retries after the first attempt for transient failures (429/502/503/network). */
  retries?: number;
}

const RETRYABLE_STATUSES = new Set([429, 502, 503]);

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isJsonBody(body: BodyInit | null | undefined): boolean {
  return typeof body === "string";
}

/**
 * Low-level authenticated request helper for every Sarvam model.
 * - Uses the server-only key.
 * - Enforces timeouts.
 * - Retries transient failures with short backoff.
 * - Normalises errors into SarvamError without ever exposing the API key.
 */
export async function sarvamRequest(
  path: string,
  init: RequestInit = {},
  options: SarvamRequestOptions = {}
): Promise<Response> {
  const env = getSarvamEnv();
  const timeoutMs = options.timeoutMs ?? 30_000;
  const retries = options.retries ?? 1;
  const url = path.startsWith("http") ? path : `${SARVAM_BASE_URL}${path}`;

  const headers = new Headers(init.headers);
  headers.set("api-subscription-key", env.SARVAM_API_KEY);
  if (isJsonBody(init.body) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  // FormData must let fetch set its own multipart boundary.

  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        ...init,
        headers,
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (res.ok) return res;

      let code: string | null = null;
      let message = `Sarvam request failed with HTTP ${res.status}`;
      let requestId: string | null = null;
      try {
        const errorBody = (await res.json()) as {
          error?: { message?: string; code?: string; request_id?: string } | string;
          message?: string;
          code?: string;
          request_id?: string;
        };
        if (typeof errorBody.error === "string") {
          message = errorBody.error;
        } else if (errorBody.error) {
          message = errorBody.error.message ?? message;
          code = errorBody.error.code ?? null;
          requestId = errorBody.error.request_id ?? null;
        } else {
          message = errorBody.message ?? message;
          code = errorBody.code ?? null;
          requestId = errorBody.request_id ?? null;
        }
      } catch {
        // Non-JSON error body — keep the status-based message.
      }

      const error = new SarvamError(message, { status: res.status, code, requestId });

      if (RETRYABLE_STATUSES.has(res.status) && attempt < retries) {
        lastError = error;
        await sleep(400 * 2 ** attempt);
        continue;
      }
      throw error;
    } catch (error) {
      if (error instanceof SarvamError) throw error;

      const timedOut = error instanceof Error && error.name === "TimeoutError";
      const message = timedOut
        ? `Sarvam request timed out after ${timeoutMs}ms`
        : error instanceof Error
          ? error.message
          : "Unknown Sarvam network error";

      lastError = new SarvamError(message, {
        kind: timedOut ? "timeout" : "network",
        cause: error,
      });

      if (attempt < retries) {
        await sleep(400 * 2 ** attempt);
        continue;
      }
      throw lastError;
    }
  }

  throw lastError instanceof Error ? lastError : new SarvamError("Sarvam request failed");
}

export async function sarvamJson<T>(
  path: string,
  init: RequestInit = {},
  options: SarvamRequestOptions = {}
): Promise<T> {
  const res = await sarvamRequest(path, init, options);
  try {
    return (await res.json()) as T;
  } catch (error) {
    throw new SarvamError("Sarvam returned a non-JSON response", {
      kind: "invalid_response",
      cause: error,
    });
  }
}
