import { NextResponse } from "next/server";
import { apiError, handle } from "@/lib/api";
import { saveFile, usingBlob } from "@/lib/storage";
import { requireUser } from "@/lib/users";

/** 로컬 개발용 업로드(Blob 토큰이 없을 때). 함수 본문 제한 때문에 파일당 4MB까지. */
export const POST = handle(async (req: Request) => {
  if (usingBlob() && process.env.NODE_ENV === "production") {
    return apiError("NOT_ALLOWED", "운영 환경에서는 Blob 클라이언트 업로드를 사용합니다.", 400);
  }
  const user = await requireUser();
  const form = await req.formData();
  const out: { pathname: string; filename: string; size: number }[] = [];
  for (const f of form.getAll("files")) {
    if (!(f instanceof File)) continue;
    if (f.size > 4 * 1024 * 1024) return apiError("FILE_TOO_LARGE", `${f.name}: 로컬 업로드는 4MB까지입니다.`, 413);
    const pathname = await saveFile(
      `sources/${user.id}/${crypto.randomUUID()}/${f.name}`,
      new Uint8Array(await f.arrayBuffer()),
      f.type || "application/octet-stream",
    );
    out.push({ pathname, filename: f.name, size: f.size });
  }
  return NextResponse.json({ files: out });
});
