import { and, eq, isNotNull } from "drizzle-orm";
import JSZip from "jszip";
import { Readable } from "node:stream";
import { apiError, contentDisposition, handle } from "@/lib/api";
import { db, schema } from "@/lib/db";
import { readFileBytes } from "@/lib/storage";
import { requireUser } from "@/lib/users";

export const maxDuration = 120;

/** 배치의 성공한 결과물을 ZIP으로 스트리밍한다(응답 본문 크기 제한 회피). */
export const GET = handle(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const rows = await db()
    .select({ blobPath: schema.files.blobPath, filename: schema.files.filename })
    .from(schema.conversionJobs)
    .innerJoin(schema.files, eq(schema.files.id, schema.conversionJobs.outputFileId))
    .where(
      and(
        eq(schema.conversionJobs.batchId, id),
        eq(schema.conversionJobs.userId, user.id),
        isNotNull(schema.conversionJobs.outputFileId),
      ),
    );
  if (!rows.length) return apiError("NOT_FOUND", "내려받을 결과물이 없습니다.", 404);

  const zip = new JSZip();
  const used = new Map<string, number>();
  for (const r of rows) {
    const n = used.get(r.filename) ?? 0;
    used.set(r.filename, n + 1);
    const name = n ? r.filename.replace(/(\.[^.]+)$/, ` (${n})$1`) : r.filename;
    zip.file(name, await readFileBytes(r.blobPath));
  }
  const stream = zip.generateNodeStream({ type: "nodebuffer", streamFiles: true, compression: "DEFLATE" });
  return new Response(Readable.toWeb(stream as Readable) as ReadableStream, {
    headers: {
      "content-type": "application/zip",
      "content-disposition": contentDisposition(`hanconvert-${id.slice(0, 8)}.zip`),
    },
  });
});
