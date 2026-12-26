import { describe, expect, it } from "vitest";
import {
  ProviderError,
  classifyProviderStatus,
} from "./errors";

describe("classifyProviderStatus", () => {
  it("classifies provider failures by HTTP status", () => {
    expect(classifyProviderStatus(null)).toBe("network");
    expect(classifyProviderStatus(undefined)).toBe("network");
    expect(classifyProviderStatus(402)).toBe("credits");
    expect(classifyProviderStatus(429)).toBe("rate_limit");
    expect(classifyProviderStatus(401)).toBe("auth");
    expect(classifyProviderStatus(403)).toBe("auth");
    expect(classifyProviderStatus(400)).toBe("invalid_request");
    expect(classifyProviderStatus(422)).toBe("invalid_request");
    expect(classifyProviderStatus(500)).toBe("upstream");
    expect(classifyProviderStatus(503)).toBe("upstream");
  });
});

describe("ProviderError", () => {
  it("derives kind from status unless explicitly given", () => {
    expect(new ProviderError("rate limited", { status: 429 }).kind).toBe("rate_limit");
    expect(new ProviderError("no status").kind).toBe("network");
    expect(
      new ProviderError("timeout", { status: 408, kind: "timeout" }).kind
    ).toBe("timeout");
  });

  it("keeps status and cause for callers", () => {
    const cause = new Error("socket closed");
    const error = new ProviderError("upstream failed", { status: 502, cause });
    expect(error.name).toBe("ProviderError");
    expect(error.status).toBe(502);
    expect(error.kind).toBe("upstream");
    expect(error.cause).toBe(cause);
  });
});
