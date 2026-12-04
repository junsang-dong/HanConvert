export const INPUT_FORMATS = ["hwp", "hwpx", "docx", "md", "pdf"] as const;
export const OUTPUT_FORMATS = ["hwpx", "hwp", "docx", "pdf", "md", "html"] as const;

export type InputFormat = (typeof INPUT_FORMATS)[number];
export type OutputFormat = (typeof OUTPUT_FORMATS)[number];
export type DetectedFormat = InputFormat | "doc" | "unknown";

/** 변환 충실도: A 서식 보존 / B 구조 보존 / C 텍스트 중심 */
export type Fidelity = "A" | "B" | "C";

export interface GongmunSettings {
  preset?: "official" | "report" | "plan" | "notice" | "minutes" | "gaejosik" | "press";
  numbering?: "standard" | "report" | "gaejosik";
  bodyFont?: "myeongjo" | "gothic";
}

export interface ConvertOptions {
  /** 공문서 모드 — MD/DOCX → HWPX 생성 시 한국 행정 공문서 서식 적용 */
  gongmun?: GongmunSettings | null;
  /** AI 품질 점검 수행 여부 */
  aiReview?: boolean;
  /** AI 요약 생성 여부 */
  aiSummary?: boolean;
  /** AI 파일명 제안 사용 여부 */
  aiFilename?: boolean;
}

export interface DocStats {
  format: string;
  blocks: number;
  tables: number;
  mergedCells: number;
  images: number;
}

export interface ConversionReport {
  fidelity: Fidelity;
  route: string;
  source: DocStats;
  target?: DocStats;
  warnings: string[];
  durationMs: number;
  validation?: { ok: boolean; issues: string[] };
  ai?: {
    score?: number;
    issues?: string[];
    summary?: string;
    suggestedName?: string;
  };
}

export interface ConvertResult {
  data: Uint8Array;
  format: OutputFormat;
  mimeType: string;
  extension: string;
  report: ConversionReport;
  /** AI 기능에 넘길 결과 문서의 마크다운(가능한 경우) */
  markdown?: string;
}

export class ConvertError extends Error {
  constructor(
    public code: string,
    message: string,
    public retryable = false,
  ) {
    super(message);
    this.name = "ConvertError";
  }
}

export const MIME: Record<OutputFormat | InputFormat, string> = {
  hwpx: "application/hwp+zip",
  hwp: "application/x-hwp",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pdf: "application/pdf",
  md: "text/markdown; charset=utf-8",
  html: "text/html; charset=utf-8",
};
