export class AiGenerationError extends Error {
  constructor(message: string, options: { cause?: unknown } = {}) {
    super(message, { cause: options.cause });
    this.name = "AiGenerationError";
  }
}

/** Extract the JSON object from model text (tolerates fences/prose around it). */
export function extractJsonFromContent(content: string): unknown {
  const cleaned = content.replace(/```(?:json)?/gi, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) {
    throw new AiGenerationError("Model output did not contain a JSON object");
  }
  try {
    return JSON.parse(cleaned.slice(start, end + 1));
  } catch (error) {
    throw new AiGenerationError("Model output was not valid JSON", { cause: error });
  }
}

export function formatZodIssues(issues: { path: PropertyKey[]; message: string }[]): string {
  return issues.map((issue) => `${issue.path.map(String).join(".") || "root"}: ${issue.message}`).join("; ");
}
