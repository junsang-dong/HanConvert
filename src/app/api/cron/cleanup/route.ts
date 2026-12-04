import { and, inArray, lt } from "drizzle-orm";
import { NextResponse } from "next/server";
import { verifyCron } from "@/lib/api";
import { db, schema } from "@/lib/db";
import { deleteFile } from "@/lib/storage";

export const maxDuration = 300;

/** 보관 기한이 지난 원본·결과 파일 삭제, 오래 멈춘 작업 실패 처리 */
export async function GET(req: Request) {
  if (!verifyCron(req)) return new Response("unauthorized", { status: 401 });

  const expired = await db().select().from(schema.files).where(lt(schema.files.expiresAt, new Date())).limit(500);
  let deleted = 0;
  for (const f of expired) {
    try {
      await deleteFile(f.blobPath);
      deleted++;
    } catch (e) {
      console.warn("[cleanup] blob delete failed", f.blobPath, (e as Error).message);
    }
  }
  if (expired.length) {
    await db().delete(schema.files).where(inArray(schema.files.id, expired.map((f) => f.id)));
  }

  const stale = new Date(Date.now() - 30 * 60 * 1000);
  const stuck = await db()
    .update(schema.conversionJobs)
    .set({ status: "failed", errorCode: "TIMEOUT", errorMessage: "처리 시간이 초과되었습니다. 다시 시도해 주세요.", finishedAt: new Date() })
    .where(
      and(
        inArray(schema.conversionJobs.status, ["downloading", "converting", "validating", "uploading"]),
        lt(schema.conversionJobs.startedAt, stale),
      ),
    )
    .returning({ id: schema.conversionJobs.id });

  return NextResponse.json({ deletedFiles: deleted, timedOutJobs: stuck.length });
}
