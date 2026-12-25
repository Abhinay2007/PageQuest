import "server-only";
import type { User } from "@supabase/supabase-js";
import type { z } from "zod";
import { getUserFromRequest } from "@/lib/supabase/auth";
import { ApiError } from "./errors";

export async function requireUser(request: Request): Promise<User> {
  const user = await getUserFromRequest(request);
  if (!user) {
    throw new ApiError(401, "UNAUTHORIZED", "Pehle app me sign in karo.");
  }
  return user;
}

export async function parseJsonBody<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new ApiError(400, "INVALID_JSON", "Request data valid JSON nahi hai.");
  }
  return schema.parse(body);
}

/** Parse a JSON body while also requiring an authenticated user (cookie or bearer token). */
export async function requireUserAndBody<T>(request: Request, schema: z.ZodType<T>): Promise<{ user: User; body: T }> {
  const user = await requireUser(request);
  const body = await parseJsonBody(request, schema);
  return { user, body };
}
