import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { apiError, handle } from "@/lib/api";
import { db, schema } from "@/lib/db";
import { requireUser } from "@/lib/users";

export const GET = handle(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const [job] = await db()
    .select()
    .from(schema.conversionJobs)
    .where(and(eq(schema.conversionJobs.id, id), eq(schema.conversionJobs.userId, user.id)));
  if (!job) return apiError("NOT_FOUND", "작업을 찾을 수 없습니다.", 404);
  const [source] = await db().select().from(schema.files).where(eq(schema.files.id, job.sourceFileId));
  const [output] = job.outputFileId
    ? await db().select().from(schema.files).where(eq(schema.files.id, job.outputFileId))
    : [];
  return NextResponse.json({ job, source, output: output ?? null });
});
