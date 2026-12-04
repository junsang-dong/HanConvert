import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { NextResponse } from "next/server";
import { apiError, handle } from "@/lib/api";
import { MAX_UPLOAD_BYTES, usingBlob } from "@/lib/storage";
import { requireUser } from "@/lib/users";

/**
 * Vercel Blob 클라이언트 업로드 토큰 발급.
 * 파일은 브라우저 → Blob으로 직접 올라가므로 함수 본문 4.5MB 제한을 받지 않는다.
 */
export const POST = handle(async (req: Request) => {
  if (!usingBlob()) return apiError("BLOB_DISABLED", "BLOB_READ_WRITE_TOKEN이 없어 로컬 업로드(/api/upload/local)를 사용하세요.", 400);
  const body = (await req.json()) as HandleUploadBody;

  const json = await handleUpload({
    body,
    request: req,
    onBeforeGenerateToken: async (pathname) => {
      // 토큰 발급 요청은 브라우저에서 오므로 로그인 세션으로 확인한다.
      const user = await requireUser();
      if (!pathname.startsWith(`sources/${user.id}/`)) throw new Error("허용되지 않은 업로드 경로입니다.");
      if (!/\.(hwp|hwpx|docx|md|markdown|pdf|doc)$/i.test(pathname)) throw new Error("지원하지 않는 확장자입니다.");
      return {
        maximumSizeInBytes: MAX_UPLOAD_BYTES,
        addRandomSuffix: true,
        tokenPayload: JSON.stringify({ userId: user.id }),
      };
    },
  });
  return NextResponse.json(json);
});
