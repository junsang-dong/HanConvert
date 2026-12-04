import JSZip from "jszip";
import type { DetectedFormat } from "./types";

const ZIP_SIG = [0x50, 0x4b, 0x03, 0x04];
const OLE2_SIG = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];

function startsWith(buf: Uint8Array, sig: number[]) {
  return sig.every((b, i) => buf[i] === b);
}

/** UTF-16LE로 인코딩된 OLE2 디렉터리 엔트리 이름을 바이트 패턴으로 찾는다. */
function hasUtf16Name(buf: Uint8Array, name: string) {
  const pattern = new Uint8Array(name.length * 2);
  for (let i = 0; i < name.length; i++) {
    pattern[i * 2] = name.charCodeAt(i);
    pattern[i * 2 + 1] = 0;
  }
  outer: for (let i = 0; i <= buf.length - pattern.length; i++) {
    for (let j = 0; j < pattern.length; j++) {
      if (buf[i + j] !== pattern[j]) continue outer;
    }
    return true;
  }
  return false;
}

function extOf(filename?: string) {
  return filename?.split(".").pop()?.toLowerCase() ?? "";
}

/**
 * 포맷 감지 — 매직바이트 → 컨테이너 내부 확인 → 확장자 순.
 * kordoc은 레거시 .doc(OLE2)을 HWP로 오인하므로, OLE2는 스트림 이름으로 먼저 구분한다.
 */
export async function detectFormat(data: Uint8Array, filename?: string): Promise<DetectedFormat> {
  if (data.length < 4) return "unknown";

  if (startsWith(data, ZIP_SIG)) {
    try {
      const zip = await JSZip.loadAsync(data);
      const mimetype = await zip.file("mimetype")?.async("string");
      if (mimetype?.trim() === "application/hwp+zip") return "hwpx";
      if (zip.file("Contents/section0.xml")) return "hwpx";
      if (zip.file("word/document.xml")) return "docx";
    } catch {
      return "unknown";
    }
    return "unknown";
  }

  if (data.length >= 8 && startsWith(data, OLE2_SIG)) {
    if (hasUtf16Name(data, "WordDocument")) return "doc";
    if (hasUtf16Name(data, "FileHeader")) return "hwp";
    return "unknown";
  }

  // %PDF-
  if (data[0] === 0x25 && data[1] === 0x50 && data[2] === 0x44 && data[3] === 0x46) return "pdf";

  const ext = extOf(filename);
  if (ext === "md" || ext === "markdown" || ext === "txt") return "md";
  return "unknown";
}

export function outputExtension(format: string) {
  return format === "html" ? "html" : format;
}
