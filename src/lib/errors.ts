export type ProviderFailureKind =
  | "timeout"
  | "rate_limit"
  | "credits"
  | "auth"
  | "invalid_request"
  | "upstream"
  | "network"
  | "invalid_response";

export function classifyProviderStatus(status: number | null | undefined): ProviderFailureKind {
  if (status == null) return "network";
  if (status === 402) return "credits";
  if (status === 429) return "rate_limit";
  if (status === 401 || status === 403) return "auth";
  if (status >= 400 && status < 500) return "invalid_request";
  return "upstream";
}

/** Failure contract shared by provider adapters and the HTTP error mapper. */
export class ProviderError extends Error {
  readonly status: number | null;
  readonly kind: ProviderFailureKind;

  constructor(
    message: string,
    options: {
      status?: number | null;
      kind?: ProviderFailureKind;
      cause?: unknown;
    } = {}
  ) {
    super(message, { cause: options.cause });
    this.name = "ProviderError";
    this.status = options.status ?? null;
    this.kind = options.kind ?? classifyProviderStatus(options.status);
  }
}

export class AiGenerationError extends Error {
  constructor(message: string, options: { cause?: unknown } = {}) {
    super(message, { cause: options.cause });
    this.name = "AiGenerationError";
  }
}

export class QuizGenerationError extends Error {
  constructor(message: string, options: { cause?: unknown } = {}) {
    super(message, { cause: options.cause });
    this.name = "QuizGenerationError";
  }
}
