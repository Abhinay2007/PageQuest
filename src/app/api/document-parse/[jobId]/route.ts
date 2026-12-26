import { z } from "zod";
import { defineRoute } from "@/lib/api/route";
import { getDocumentParseJob } from "@/features/library/server/document-import";

const paramsSchema = z.object({ jobId: z.string().trim().min(1).max(200) });

export const GET = defineRoute(
  { auth: "profile", params: paramsSchema },
  async ({ supabase, user, params }) => {
    const job = await getDocumentParseJob(supabase, user.id, params.jobId);
    return { job };
  }
);
