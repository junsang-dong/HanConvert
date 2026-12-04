import { and, eq } from "drizzle-orm";
import { apiError, contentDisposition, handle } from "@/lib/api";
import { MIME } from "@/lib/convert/types";
import { db, schema } from "@/lib/db";
import { readFileStream } from "@/lib/storage";
import { requireUser } from "@/lib/users";

/** 본인 파일만, 비공개 Blob을 스트리밍으로 내려준다. ?inline=1 이면 미리보기(HTML/PDF). */
export const GET = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const [file] = await db()
    .select()
    .from(schema.files)
    .where(and(eq(schema.files.id, id), eq(schema.files.userId, user.id)));
  if (!file) return apiError("NOT_FOUND", "파일을 찾을 수 없습니다.", 404);

  const inline = new URL(req.url).searchParams.get("inline") === "1";
  const type = MIME[(file.format ?? "") as keyof typeof MIME] ?? "application/octet-stream";
  return new Response(await readFileStream(file.blobPath), {
    headers: {
      "content-type": type,
      "content-disposition": inline ? "inline" : contentDisposition(file.filename),
      "cache-control": "private, no-store",
      // 미리보기 HTML이 앱 쿠키에 접근하지 못하도록 격리
      ...(inline ? { "content-security-policy": "sandbox; default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:" } : {}),
    },
  });
});
