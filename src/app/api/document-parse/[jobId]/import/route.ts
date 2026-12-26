import { z } from "zod";
import { defineRoute } from "@/lib/api/route";
import { importDocumentParseJob } from "@/features/library/server/document-import";

const paramsSchema = z.object({ jobId: z.string().trim().min(1).max(200) });

export const POST = defineRoute(
  { auth: "profile", params: paramsSchema },
  async ({ supabase, user, params }) => {
    return importDocumentParseJob(supabase, user.id, params.jobId);
  }
);
