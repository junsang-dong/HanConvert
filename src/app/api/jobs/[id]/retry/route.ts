import { NextResponse } from "next/server";
import { apiError, handle } from "@/lib/api";
import { retryJobs } from "@/lib/jobs";
import { requireUser } from "@/lib/users";

export const maxDuration = 300;

export const POST = handle(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const rows = await retryJobs(user.id, [id]);
  if (!rows.length) return apiError("NOT_RETRYABLE", "실패한 작업만 다시 시도할 수 있습니다.", 409);
  return NextResponse.json({ ok: true });
});
