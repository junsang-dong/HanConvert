import { contentDisposition, handle, apiError } from "@/lib/api";
import { convertDocument, outputFilename } from "@/lib/convert/pipeline";
import { convertOptions, outputFormat } from "@/lib/validators";

export const maxDuration = 300;

/**
 * 즉시 변환(동기, 무상태) — DB·로그인 없이 동작한다. 4MB 이하 단일 파일용.
 * 결과 파일을 바로 내려주고, 손실 리포트는 X-HanConvert-Report 헤더(base64 JSON)에 담는다.
 * 큰 파일·여러 파일·드라이브 자동 변환은 /api/jobs 를 사용한다.
 */
export const POST = handle(async (req: Request) => {
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return apiError("BAD_REQUEST", "file 필드가 필요합니다.", 400);
  if (file.size > 4 * 1024 * 1024) {
    return apiError("FILE_TOO_LARGE", "즉시 변환은 4MB까지입니다. 로그인 후 일괄 변환을 이용해 주세요.", 413);
  }
  const target = outputFormat.parse(form.get("target"));
  const options = convertOptions.parse(form.get("options") ? JSON.parse(String(form.get("options"))) : {});

  const result = await convertDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    filename: file.name,
    target,
    options,
  });

  return new Response(Buffer.from(result.data), {
    headers: {
      "content-type": result.mimeType,
      "content-disposition": contentDisposition(outputFilename(file.name, target)),
      "x-hanconvert-report": Buffer.from(JSON.stringify(result.report)).toString("base64"),
      "access-control-expose-headers": "x-hanconvert-report, content-disposition",
    },
  });
});
