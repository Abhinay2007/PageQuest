import "server-only";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import type { z } from "zod";
import { getProfileRow } from "@/features/profile/server/store";
import { createAdminClient } from "@/lib/supabase/admin";
import { getUserFromRequest } from "@/lib/supabase/auth";
import type { ProfileRow } from "@/types/database";
import { ApiError, errorResponse } from "./errors";
import { parseJsonBody } from "./request";

export interface RouteDeps {
  getUser(request: Request): Promise<User | null>;
  createSupabase(): SupabaseClient;
  getProfile(supabase: SupabaseClient, userId: string): Promise<ProfileRow | null>;
  parseJson<T>(request: Request, schema: z.ZodType<T>): Promise<T>;
}

const defaultDeps: RouteDeps = {
  getUser: getUserFromRequest,
  createSupabase: createAdminClient,
  getProfile: getProfileRow,
  parseJson: parseJsonBody,
};

export type AuthMode = "user" | "profile" | "optional";

export interface RouteContext<P, B, A extends AuthMode> {
  request: Request;
  params: P;
  user: A extends "optional" ? User | null : User;
  supabase: SupabaseClient;
  body: B;
  /** Loaded by the wrapper only when `auth: "profile"`; otherwise `null`. */
  profile: A extends "profile" ? ProfileRow : null;
}

export interface RouteConfig<P, B, A extends AuthMode> {
  /** `"user"` requires only a session; `"profile"` also requires a created profile. */
  auth?: A;
  params?: z.ZodType<P>;
  body?: z.ZodType<B>;
  status?: number;
}

type RouteHandler<P, B, A extends AuthMode> = (
  context: RouteContext<P, B, A>
) => Promise<unknown> | unknown;

/**
 * One seam for every authenticated API route: auth gate, optional profile gate,
 * params/body parsing, admin client, JSON response, and error mapping.
 * `deps` is injectable for tests; production routes use the defaults.
 */
export function defineRoute<
  P = Record<string, never>,
  B = undefined,
  A extends AuthMode = "user",
>(
  config: RouteConfig<P, B, A>,
  handler: RouteHandler<P, B, A>,
  deps: Partial<RouteDeps> = {}
): (request: Request, context?: { params: Promise<P> }) => Promise<Response> {
  const resolved: RouteDeps = { ...defaultDeps, ...deps };
  const authMode: AuthMode = config.auth ?? "user";

  return async (request, context) => {
    try {
      const user = await resolved.getUser(request);
      if (!user && authMode !== "optional") {
        throw new ApiError(401, "UNAUTHORIZED", "Pehle app me sign in karo.");
      }

      const rawParams = context?.params ? await context.params : ({} as P);
      const params = config.params ? config.params.parse(rawParams) : rawParams;
      const body = config.body
        ? await resolved.parseJson(request, config.body)
        : (undefined as B);
      const supabase = resolved.createSupabase();

      let profile: ProfileRow | null = null;
      if (authMode === "profile") {
        if (!user) {
          throw new ApiError(401, "UNAUTHORIZED", "Pehle app me sign in karo.");
        }
        profile = await resolved.getProfile(supabase, user.id);
        if (!profile) {
          throw new ApiError(409, "PROFILE_REQUIRED", "Pehle apna profile banao.");
        }
      }

      const data = await handler({
        request,
        params,
        user: user as A extends "optional" ? User | null : User,
        supabase,
        body,
        profile: profile as A extends "profile" ? ProfileRow : null,
      });

      return Response.json(data, {
        status: config.status ?? 200,
        headers: { "Cache-Control": "no-store" },
      });
    } catch (error) {
      return errorResponse(error);
    }
  };
}

/** Error-mapping wrapper for the two cookie-based auth routes (no admin client). */
export function withRouteErrors(
  handler: (request: Request) => Promise<Response>
): (request: Request) => Promise<Response> {
  return async (request) => {
    try {
      return await handler(request);
    } catch (error) {
      return errorResponse(error);
    }
  };
}
