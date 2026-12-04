import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { detectFormat } from "@/lib/convert/detect";
import { convertDocument } from "@/lib/convert/pipeline";
import { ConvertError, type OutputFormat } from "@/lib/convert/types";
import { listTemplateTexts, zipReplace } from "@/lib/convert/hwpx-template";

const fx = (name: string) => new Uint8Array(readFileSync(path.join(__dirname, "../fixtures", name)));
const HWPX = "공고문.hwpx";
const DOCX = "신청서.docx";
const MD = "보고서.md";

describe("detectFormat", () => {
  it("구분: hwpx, docx, md, legacy doc", async () => {
    expect(await detectFormat(fx(HWPX), HWPX)).toBe("hwpx");
    expect(await detectFormat(fx(DOCX), DOCX)).toBe("docx");
    expect(await detectFormat(fx(MD), MD)).toBe("md");
    expect(await detectFormat(fx("신청서-legacy.doc"), "x.doc")).toBe("doc");
  });
});

describe("convertDocument", () => {
  it("legacy .doc은 LEGACY_DOC 오류", async () => {
    await expect(convertDocument({ data: fx("신청서-legacy.doc"), filename: "a.doc", target: "hwpx" })).rejects.toMatchObject({ code: "LEGACY_DOC" });
  });

  it("DOCX → HWPX: 표와 병합 셀 보존, validateHwpx 통과", async () => {
    const r = await convertDocument({ data: fx(DOCX), filename: DOCX, target: "hwpx" });
    expect(r.report.validation?.ok).toBe(true);
    expect(r.report.source.tables).toBeGreaterThan(0);
    expect(r.report.target?.tables).toBe(r.report.source.tables);
    expect(r.report.target?.mergedCells).toBeGreaterThan(0);
  });

  it("HWPX → HWP → HWPX 왕복 (A등급)", async () => {
    const hwp = await convertDocument({ data: fx(HWPX), filename: HWPX, target: "hwp" });
    expect(hwp.report.fidelity).toBe("A");
    expect(hwp.report.target?.tables).toBe(hwp.report.source.tables);
    const back = await convertDocument({ data: hwp.data, filename: "a.hwp", target: "hwpx" });
    expect(back.report.validation?.ok).toBe(true);
    expect(back.report.target?.tables).toBe(hwp.report.source.tables);
  });

  it("HWPX → DOCX: 표 개수 유지", async () => {
    const r = await convertDocument({ data: fx(HWPX), filename: HWPX, target: "docx" });
    expect(r.report.target?.tables).toBe(r.report.source.tables);
  });

  it("DOCX → DOCX 재파싱 시 병합 셀 유지 (IR→docx writer)", async () => {
    const hwpx = await convertDocument({ data: fx(DOCX), filename: DOCX, target: "hwpx" });
    const docx = await convertDocument({ data: hwpx.data, filename: "a.hwpx", target: "docx" });
    expect(docx.report.target?.mergedCells).toBeGreaterThan(0);
  });

  it.each<OutputFormat>(["md", "html"])("HWPX → %s", async (target) => {
    const r = await convertDocument({ data: fx(HWPX), filename: HWPX, target });
    expect(new TextDecoder().decode(r.data)).toContain("청년어촌정착");
  });

  it("MD → HWPX (공문서 모드)", async () => {
    const r = await convertDocument({ data: fx(MD), filename: MD, target: "hwpx", options: { gongmun: { preset: "report" } } });
    expect(r.report.validation?.ok).toBe(true);
    expect(r.report.target?.tables).toBe(1);
  });

  it("같은 형식이면 SAME_FORMAT", async () => {
    await expect(convertDocument({ data: fx(HWPX), filename: HWPX, target: "hwpx" })).rejects.toBeInstanceOf(ConvertError);
  });

  it.runIf(!!process.env.CHROME_PATH)("HWPX → PDF", async () => {
    const r = await convertDocument({ data: fx(HWPX), filename: HWPX, target: "pdf" });
    expect(new TextDecoder().decode(r.data.slice(0, 5))).toBe("%PDF-");
  });
});

describe("hwpx-template", () => {
  it("양식 텍스트 조사와 ZIP 레벨 치환", async () => {
    const texts = await listTemplateTexts(fx(HWPX));
    expect(texts.some((t) => t.text.includes("청년어촌정착"))).toBe(true);
    const out = await zipReplace(fx(HWPX), { "경주시 공고": "테스트시 공고" });
    const after = await listTemplateTexts(out);
    expect(after.some((t) => t.text.includes("테스트시 공고"))).toBe(true);
    const r = await convertDocument({ data: out, filename: "x.hwpx", target: "md" });
    expect(new TextDecoder().decode(r.data)).toContain("테스트시 공고");
  });
});
