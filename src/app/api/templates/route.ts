import { desc, eq, isNull, or } from "drizzle-orm";
import { extractFormFields, parse } from "kordoc";
import { NextResponse } from "next/server";
import { apiError, handle } from "@/lib/api";
import { detectFormat } from "@/lib/convert/detect";
import { listTemplateTexts } from "@/lib/convert/hwpx-template";
import { db, schema } from "@/lib/db";
import { saveFile } from "@/lib/storage";
import { requireUser } from "@/lib/users";

export const GET = handle(async () => {
  const user = await requireUser();
  const rows = await db()
    .select()
    .from(schema.templates)
    .where(or(eq(schema.templates.userId, user.id), isNull(schema.templates.userId)))
    .orderBy(desc(schema.templates.createdAt));
  return NextResponse.json({ templates: rows });
});

/** HWPX 양식 등록 — 양식 텍스트 전수 조사(hwpxskills 규칙)와 표 양식 필드 인식 결과를 함께 저장 */
export const POST = handle(async (req: Request) => {
  const user = await requireUser();
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return apiError("BAD_REQUEST", "file 필드가 필요합니다.", 400);
  if (file.size > 4 * 1024 * 1024) return apiError("FILE_TOO_LARGE", "양식 파일은 4MB까지입니다.", 413);
  const data = new Uint8Array(await file.arrayBuffer());
  if ((await detectFormat(data, file.name)) !== "hwpx") {
    return apiError("UNSUPPORTED_FORMAT", "양식은 .hwpx 파일만 등록할 수 있습니다. HWP는 먼저 HWPX로 변환하세요.", 422);
  }

  const placeholders = await listTemplateTexts(data);
  const parsed = await parse(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer);
  const formFields = parsed.success ? extractFormFields(parsed.blocks).fields.map((f) => ({ label: f.label, value: f.value })) : [];

  const blobPath = await saveFile(`templates/${user.id}/${crypto.randomUUID()}/${file.name}`, data, "application/hwp+zip");
  const [row] = await db()
    .insert(schema.templates)
    .values({
      userId: user.id,
      name: String(form.get("name") || file.name.replace(/\.hwpx$/i, "")),
      blobPath,
      placeholders,
      formFields,
    })
    .returning();
  return NextResponse.json({ template: row });
});
