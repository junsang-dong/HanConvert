/**
 * HWPX 양식 처리 유틸리티 — hwpxskills(Python) 규칙을 TypeScript로 옮긴 것.
 *
 * 1. 양식 우선: 사용자 업로드 양식 > 기본 제공 양식 > 빈 문서
 * 2. 양식 텍스트 전수 조사(listTemplateTexts) → 플레이스홀더 매핑
 * 3. ZIP 레벨 치환(표 내부 포함), 반복 플레이스홀더는 순차 치환
 * 4. 네임스페이스 후처리(fixNamespaces) — 빠지면 한글 뷰어에서 빈 페이지로 보일 수 있다
 */
import JSZip from "jszip";

const NS_MAP: Record<string, string> = {
  "http://www.hancom.co.kr/hwpml/2011/head": "hh",
  "http://www.hancom.co.kr/hwpml/2011/core": "hc",
  "http://www.hancom.co.kr/hwpml/2011/paragraph": "hp",
  "http://www.hancom.co.kr/hwpml/2011/section": "hs",
};

function escapeXml(text: string) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function isContentXml(name: string) {
  return name.startsWith("Contents/") && name.endsWith(".xml");
}

/** HWPX는 mimetype 항목이 맨 앞, 무압축이어야 한다. */
async function repack(zip: JSZip): Promise<Uint8Array> {
  const out = new JSZip();
  const mimetype = await zip.file("mimetype")?.async("uint8array");
  if (mimetype) out.file("mimetype", mimetype, { compression: "STORE" });
  for (const [name, entry] of Object.entries(zip.files)) {
    if (name === "mimetype") continue;
    if (entry.dir) {
      out.folder(name);
      continue;
    }
    out.file(name, await entry.async("uint8array"), { compression: "DEFLATE" });
  }
  return out.generateAsync({ type: "uint8array" });
}

async function transformXml(data: Uint8Array, fn: (xml: string, name: string) => string, filter = isContentXml) {
  const zip = await JSZip.loadAsync(data);
  for (const name of Object.keys(zip.files)) {
    if (!filter(name) || zip.files[name].dir) continue;
    const xml = await zip.file(name)!.async("string");
    zip.file(name, fn(xml, name));
  }
  return repack(zip);
}

export function fixNamespacesInXml(xml: string) {
  const aliases: Record<string, string> = {};
  for (const m of xml.matchAll(/xmlns:(ns\d+)="([^"]+)"/g)) {
    if (NS_MAP[m[2]]) aliases[m[1]] = NS_MAP[m[2]];
  }
  let text = xml;
  for (const [oldP, newP] of Object.entries(aliases)) {
    text = text
      .replaceAll(`xmlns:${oldP}=`, `xmlns:${newP}=`)
      .replaceAll(`<${oldP}:`, `<${newP}:`)
      .replaceAll(`</${oldP}:`, `</${newP}:`);
  }
  return text;
}

export function fixNamespaces(hwpx: Uint8Array) {
  return transformXml(hwpx, fixNamespacesInXml);
}

/** 일괄 치환: 같은 텍스트를 모두 같은 값으로 (표 내부 포함) */
export async function zipReplace(hwpx: Uint8Array, replacements: Record<string, string>) {
  const replaced = await transformXml(hwpx, (xml) => {
    let text = xml;
    for (const [oldText, newText] of Object.entries(replacements)) {
      text = text.replaceAll(escapeXml(oldText), escapeXml(newText));
    }
    return text;
  });
  return fixNamespaces(replaced);
}

/** 순차 치환: 반복되는 플레이스홀더를 등장 순서대로 다른 값으로 */
export async function zipReplaceSequential(hwpx: Uint8Array, placeholder: string, values: string[]) {
  const target = escapeXml(placeholder);
  let index = 0;
  const replaced = await transformXml(
    hwpx,
    (xml) =>
      xml.replace(new RegExp(target.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g"), (match) =>
        index < values.length ? escapeXml(values[index++]) : match,
      ),
    (name) => name.startsWith("Contents/section") && name.endsWith(".xml"),
  );
  return fixNamespaces(replaced);
}

/** 양식 텍스트 전수 조사 — <hp:t> 텍스트를 등장 순서와 횟수로 반환 */
export async function listTemplateTexts(hwpx: Uint8Array) {
  const zip = await JSZip.loadAsync(hwpx);
  const counts = new Map<string, number>();
  const sections = Object.keys(zip.files)
    .filter((n) => /^Contents\/section\d+\.xml$/.test(n))
    .sort();
  for (const name of sections) {
    const xml = await zip.file(name)!.async("string");
    for (const m of xml.matchAll(/<hp:t(?:\s[^>]*)?>([^<]*)<\/hp:t>/g)) {
      const t = m[1].replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
      if (t.trim()) counts.set(t, (counts.get(t) ?? 0) + 1);
    }
  }
  return [...counts.entries()].map(([text, count]) => ({ text, count }));
}
