import * as kordoc from "kordoc";
import type { IRBlock, ParseSuccess } from "kordoc";
import { detectFormat } from "./detect";
import { blocksToDocx } from "./writers/docx";
import { htmlToPdf, markdownToHtml } from "./writers/pdf";
import {
  ConvertError,
  MIME,
  type ConversionReport,
  type ConvertOptions,
  type ConvertResult,
  type DetectedFormat,
  type DocStats,
  type Fidelity,
  type InputFormat,
  type OutputFormat,
} from "./types";

const ab = (u: Uint8Array): ArrayBuffer => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

interface Parsed {
  markdown: string;
  blocks: IRBlock[];
  images: Record<string, Uint8Array>;
  title?: string;
  warnings: string[];
}

export function statsOf(format: string, blocks: IRBlock[]): DocStats {
  let tables = 0;
  let mergedCells = 0;
  let images = 0;
  const walk = (bs: IRBlock[]) => {
    for (const b of bs) {
      if (b.type === "image") images++;
      if (b.type === "table" && b.table) {
        // 1x1 표(라벨 박스)는 마크다운 경로에서 문단으로 평탄화되므로 표 개수에서 뺀다.
        if (b.table.rows * b.table.cols > 1) tables++;
        for (const row of b.table.cells) {
          for (const c of row) {
            if ((c.colSpan ?? 1) > 1 || (c.rowSpan ?? 1) > 1) mergedCells++;
            if (c.blocks) walk(c.blocks);
          }
        }
      }
      if (b.children) walk(b.children);
    }
  };
  walk(blocks);
  return { format, blocks: blocks.length, tables, mergedCells, images };
}

function fail(r: kordoc.ParseResult): never {
  if (r.success) throw new Error("unreachable");
  const fatal = ["ENCRYPTED", "DRM_PROTECTED", "UNSUPPORTED_FORMAT", "EMPTY_INPUT", "ZIP_BOMB", "DECOMPRESSION_BOMB", "CORRUPTED"];
  throw new ConvertError(r.code ?? "PARSE_ERROR", r.error, !fatal.includes(r.code ?? ""));
}

async function parseInput(data: Uint8Array, format: InputFormat): Promise<Parsed> {
  if (format === "md") {
    const markdown = decoder.decode(data);
    // MD는 kordoc 파서가 없으므로 HWPX로 만든 뒤 다시 파싱해 IR을 얻는다.
    const hwpx = new Uint8Array(await kordoc.markdownToHwpx(markdown));
    const r = await kordoc.parse(ab(hwpx));
    if (!r.success) fail(r);
    return { markdown, blocks: r.blocks, images: {}, title: firstHeading(r.blocks), warnings: [] };
  }
  const r = format === "docx" ? await kordoc.parseDocx(ab(data)) : await kordoc.parse(ab(data));
  if (!r.success) fail(r);
  const s = r as ParseSuccess;
  return {
    markdown: s.markdown,
    blocks: s.blocks,
    images: Object.fromEntries((s.images ?? []).map((i) => [i.filename, i.data])),
    title: s.metadata?.title || firstHeading(s.blocks),
    warnings: (s.warnings ?? []).map((w) => `${w.code}: ${w.message}`),
  };
}

function firstHeading(blocks: IRBlock[]) {
  return blocks.find((b) => b.type === "heading")?.text?.trim();
}

/** 마크다운의 이미지 파일명 참조를 data URI로 바꿔 HTML/PDF에서 보이게 한다. */
function inlineImages(markdown: string, images: Record<string, Uint8Array>) {
  return markdown.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (m, alt, src) => {
    const bytes = images[src];
    if (!bytes) return m;
    const mime = src.endsWith(".png") ? "image/png" : src.endsWith(".gif") ? "image/gif" : "image/jpeg";
    return `![${alt}](data:${mime};base64,${Buffer.from(bytes).toString("base64")})`;
  });
}

function gongmunOption(options: ConvertOptions) {
  if (!options.gongmun) return undefined;
  return {
    preset: options.gongmun.preset ?? "official",
    numbering: options.gongmun.numbering,
    bodyFont: options.gongmun.bodyFont,
  } as kordoc.MarkdownToHwpxOptions["gongmun"];
}

async function toHwpx(parsed: Parsed, options: ConvertOptions) {
  return new Uint8Array(
    await kordoc.markdownToHwpx(parsed.markdown, {
      gongmun: gongmunOption(options),
      images: Object.keys(parsed.images).length ? parsed.images : undefined,
    }),
  );
}

async function reparse(data: Uint8Array, format: OutputFormat): Promise<IRBlock[] | undefined> {
  try {
    const r = format === "docx" ? await kordoc.parseDocx(ab(data)) : await kordoc.parse(ab(data));
    return r.success ? r.blocks : undefined;
  } catch {
    return undefined;
  }
}

export interface ConvertInput {
  data: Uint8Array;
  filename?: string;
  target: OutputFormat;
  options?: ConvertOptions;
}

export async function convertDocument({ data, filename, target, options = {} }: ConvertInput): Promise<ConvertResult> {
  const started = Date.now();
  const detected: DetectedFormat = await detectFormat(data, filename);

  if (detected === "doc") {
    throw new ConvertError(
      "LEGACY_DOC",
      "구형 Word(.doc, Word 97-2003) 파일은 아직 지원하지 않습니다. Word에서 .docx로 다시 저장한 뒤 올려 주세요.",
    );
  }
  if (detected === "unknown") {
    throw new ConvertError("UNSUPPORTED_FORMAT", "지원하지 않는 파일 형식입니다. (지원: HWP, HWPX, DOCX, MD, PDF)");
  }
  const source = detected as InputFormat;
  if (source === target) {
    throw new ConvertError("SAME_FORMAT", `입력과 출력 형식이 같습니다(${source}).`);
  }

  const warnings: string[] = [];
  let out: Uint8Array;
  let fidelity: Fidelity = "B";
  let route = `${source}→${target}`;
  let markdown: string | undefined;
  let sourceBlocks: IRBlock[] | undefined;
  let title: string | undefined;

  // ── 직접 경로(서식 보존, A등급) ──────────────────────────────
  if (source === "hwp" && target === "hwpx") {
    const r = await kordoc.convertToHwpx(data);
    out = r.data;
    fidelity = r.mode === "preserve" ? "A" : "B";
    route += ` (direct:${r.mode})`;
  } else if (source === "hwpx" && target === "hwp") {
    const w: string[] = [];
    out = await kordoc.hwpxToHwp(data, { warnings: w });
    warnings.push(...w);
    fidelity = "A";
    route += " (direct)";
  } else {
    // ── IR 경로 ────────────────────────────────────────────────
    const parsed = await parseInput(data, source);
    warnings.push(...parsed.warnings);
    sourceBlocks = parsed.blocks;
    markdown = parsed.markdown;
    title = parsed.title;
    if (source === "pdf") fidelity = "C";
    route += " (via IR)";

    switch (target) {
      case "md":
        out = encoder.encode(parsed.markdown);
        break;
      case "html":
        out = encoder.encode(markdownToHtml(inlineImages(parsed.markdown, parsed.images), title));
        break;
      case "pdf":
        out = await htmlToPdf(markdownToHtml(inlineImages(parsed.markdown, parsed.images), title, true));
        break;
      case "docx":
        out = await blocksToDocx(parsed.blocks, title);
        if (statsOf(source, parsed.blocks).images > 0) warnings.push("DOCX 출력에서 이미지는 자리표시로 대체됩니다(MVP).");
        break;
      case "hwpx":
        out = await toHwpx(parsed, options);
        break;
      case "hwp": {
        const hwpx = await toHwpx(parsed, options);
        const w: string[] = [];
        out = await kordoc.hwpxToHwp(hwpx, { warnings: w });
        warnings.push(...w);
        route += " (md→hwpx→hwp)";
        break;
      }
      default:
        throw new ConvertError("UNSUPPORTED_ROUTE", `${source} → ${target} 변환은 지원하지 않습니다.`);
    }
  }

  // ── 검증 ─────────────────────────────────────────────────────
  let validation: ConversionReport["validation"];
  if (target === "hwpx") {
    const v = await kordoc.validateHwpx(out);
    validation = { ok: v.ok, issues: (v.issues ?? []).map((i) => (typeof i === "string" ? i : JSON.stringify(i))) };
  }

  if (!sourceBlocks) {
    const r = await kordoc.parse(ab(data));
    sourceBlocks = r.success ? r.blocks : [];
  }
  const targetBlocks = ["hwpx", "hwp", "docx"].includes(target) ? await reparse(out, target) : undefined;
  if (!markdown && targetBlocks) markdown = kordoc.blocksToMarkdown(targetBlocks);
  if (!markdown && target === "md") markdown = decoder.decode(out);

  const srcStats = statsOf(source, sourceBlocks);
  const tgtStats = targetBlocks ? statsOf(target, targetBlocks) : undefined;
  if (tgtStats && tgtStats.tables < srcStats.tables) {
    warnings.push(`표 개수가 줄었습니다(${srcStats.tables} → ${tgtStats.tables}).`);
  }
  if (tgtStats && tgtStats.mergedCells < srcStats.mergedCells) {
    warnings.push(`병합 셀 일부가 풀렸습니다(${srcStats.mergedCells} → ${tgtStats.mergedCells}).`);
  }

  return {
    data: out,
    format: target,
    mimeType: MIME[target],
    extension: target,
    markdown,
    report: {
      fidelity,
      route,
      source: srcStats,
      target: tgtStats,
      warnings,
      durationMs: Date.now() - started,
      validation,
    },
  };
}

export function outputFilename(original: string, target: OutputFormat) {
  const base = original.replace(/\.[^.]+$/, "");
  return `${base}.${target}`;
}
