import { and, eq, isNull, or } from "drizzle-orm";
import { fillHwpx } from "kordoc";
import { apiError, contentDisposition, handle } from "@/lib/api";
import { fixNamespaces, zipReplace } from "@/lib/convert/hwpx-template";
import { db, schema } from "@/lib/db";
import { readFileBytes } from "@/lib/storage";
import { requireUser } from "@/lib/users";
import { fillTemplateBody } from "@/lib/validators";

/**
 * 양식 채우기
 * - values: 표 양식의 라벨 → 값 (kordoc fillHwpx, 서식 100% 보존)
 * - replacements: 양식 문구 → 새 문구 (hwpxskills식 ZIP 레벨 치환)
 */
export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const body = fillTemplateBody.parse(await req.json());
  const [tpl] = await db()
    .select()
    .from(schema.templates)
    .where(and(eq(schema.templates.id, id), or(eq(schema.templates.userId, user.id), isNull(schema.templates.userId))));
  if (!tpl) return apiError("NOT_FOUND", "양식을 찾을 수 없습니다.", 404);

  let data = await readFileBytes(tpl.blobPath);
  let unmatched: string[] = [];
  if (body.values && Object.keys(body.values).length) {
    const r = await fillHwpx(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer, body.values);
    data = new Uint8Array(r.buffer);
    unmatched = r.unmatched;
  }
  data = body.replacements && Object.keys(body.replacements).length ? await zipReplace(data, body.replacements) : await fixNamespaces(data);

  return new Response(Buffer.from(data), {
    headers: {
      "content-type": "application/hwp+zip",
      "content-disposition": contentDisposition(`${tpl.name}.hwpx`),
      "x-hanconvert-unmatched": encodeURIComponent(JSON.stringify(unmatched)),
    },
  });
});
