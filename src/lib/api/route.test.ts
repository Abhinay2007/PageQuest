import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { z } from "zod";
import type { ProfileRow } from "@/types/database";
import { ApiError } from "./errors";
import { defineRoute, withRouteErrors, type RouteDeps } from "./route";

const user = { id: "user-1" } as User;
const supabase = {} as SupabaseClient;
const profile = {
  id: "user-1",
  display_name: "Aarav",
  avatar: "fox",
} as ProfileRow;

function deps(overrides: Partial<RouteDeps> = {}): Partial<RouteDeps> {
  return {
    getUser: vi.fn(async () => user),
    createSupabase: vi.fn(() => supabase),
    getProfile: vi.fn(async () => profile),
    ...overrides,
  };
}

describe("defineRoute", () => {
  it("returns 401 when no user is signed in", async () => {
    const handler = vi.fn();
    const route = defineRoute({}, handler, deps({ getUser: async () => null }));
    const response = await route(new Request("http://test/api/x"));
    expect(response.status).toBe(401);
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toMatchObject({ code: "UNAUTHORIZED" });
    expect(handler).not.toHaveBeenCalled();
  });

  it("runs user-auth handlers with parsed body, params and profile null", async () => {
    const handler = vi.fn(async ({ body, params, profile }) => ({ body, params, profile }));
    const route = defineRoute(
      {
        params: z.object({ id: z.string() }),
        body: z.object({ name: z.string() }),
        status: 201,
      },
      handler,
      deps()
    );

    const response = await route(
      new Request("http://test/api/items/abc", {
        method: "POST",
        body: JSON.stringify({ name: "Neha" }),
      }),
      { params: Promise.resolve({ id: "abc" }) }
    );

    expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({
      body: { name: "Neha" },
      params: { id: "abc" },
      profile: null,
    });
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("requires a profile in profile mode and passes it to the handler", async () => {
    const missing = defineRoute({ auth: "profile" }, vi.fn(), deps({ getProfile: async () => null }));
    const missingResponse = await missing(new Request("http://test/api/x"));
    expect(missingResponse.status).toBe(409);
    await expect(missingResponse.json()).resolves.toMatchObject({ code: "PROFILE_REQUIRED" });

    const handler = vi.fn(async ({ profile }) => ({ profile }));
    const route = defineRoute({ auth: "profile" }, handler, deps());
    const response = await route(new Request("http://test/api/x"));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ profile });
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("maps validation failures to 400 VALIDATION_ERROR", async () => {
    const handler = vi.fn();
    const route = defineRoute(
      { body: z.object({ count: z.number().int().min(1) }) },
      handler,
      deps()
    );
    const response = await route(
      new Request("http://test/api/x", { method: "POST", body: JSON.stringify({ count: 0 }) })
    );
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ code: "VALIDATION_ERROR" });
    expect(handler).not.toHaveBeenCalled();
  });

  it("maps invalid JSON bodies to 400 INVALID_JSON", async () => {
    const { parseJsonBody } = await import("./request");
    const route = defineRoute(
      { body: z.object({ name: z.string() }) },
      vi.fn(),
      { ...deps(), parseJson: parseJsonBody }
    );
    const response = await route(
      new Request("http://test/api/x", { method: "POST", body: "{" })
    );
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ code: "INVALID_JSON" });
  });

  it("maps ApiError thrown by the handler", async () => {
    const route = defineRoute(
      {},
      async () => {
        throw new ApiError(404, "NOT_FOUND", "Missing");
      },
      deps()
    );
    const response = await route(new Request("http://test/api/x"));
    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ error: "Missing", code: "NOT_FOUND" });
  });

  it("allows guests in optional auth mode without loading a profile", async () => {
    const getProfile = vi.fn(async () => profile);
    const handler = vi.fn(async ({ user, profile: loaded }) => ({
      userId: user?.id ?? null,
      profile: loaded,
    }));
    const route = defineRoute(
      { auth: "optional" },
      handler,
      deps({ getUser: async () => null, getProfile })
    );
    const response = await route(new Request("http://test/api/public"));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ userId: null, profile: null });
    expect(getProfile).not.toHaveBeenCalled();
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("passes the signed-in user in optional auth mode", async () => {
    const handler = vi.fn(async ({ user }) => ({ userId: user?.id ?? null }));
    const route = defineRoute({ auth: "optional" }, handler, deps());
    const response = await route(new Request("http://test/api/public"));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ userId: "user-1" });
  });
});

describe("withRouteErrors", () => {
  it("maps thrown errors and returns successful responses untouched", async () => {
    const ok = withRouteErrors(async () => Response.json({ ok: true }));
    const okResponse = await ok(new Request("http://test/api/x"));
    expect(okResponse.status).toBe(200);
    await expect(okResponse.json()).resolves.toEqual({ ok: true });

    const failed = withRouteErrors(async () => {
      throw new ApiError(403, "NOPE", "Nope");
    });
    const failedResponse = await failed(new Request("http://test/api/x"));
    expect(failedResponse.status).toBe(403);
    expect(failedResponse.headers.get("cache-control")).toBe("no-store");
  });

  it("reraises Next.js internal control-flow errors", async () => {
    const bailout = Object.assign(new Error("bailout"), { digest: "NEXT_REDIRECT" });
    const route = withRouteErrors(async () => {
      throw bailout;
    });
    await expect(route(new Request("http://test/api/x"))).rejects.toBe(bailout);
  });
});
