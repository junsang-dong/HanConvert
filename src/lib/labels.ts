export const FORMAT_LABEL: Record<string, string> = {
  hwp: "HWP",
  hwpx: "HWPX",
  docx: "Word",
  pdf: "PDF",
  md: "Markdown",
  html: "HTML",
};

export const STATUS_LABEL: Record<string, { text: string; className: string }> = {
  queued: { text: "대기", className: "bg-gray-100 text-gray-700" },
  downloading: { text: "준비 중", className: "bg-blue-50 text-blue-700" },
  converting: { text: "변환 중", className: "bg-blue-50 text-blue-700" },
  validating: { text: "검증 중", className: "bg-blue-50 text-blue-700" },
  uploading: { text: "드라이브 업로드", className: "bg-indigo-50 text-indigo-700" },
  succeeded: { text: "완료", className: "bg-emerald-50 text-emerald-700" },
  failed: { text: "실패", className: "bg-red-50 text-red-700" },
};

export const FIDELITY_LABEL: Record<string, string> = {
  A: "A · 서식 보존",
  B: "B · 구조 보존",
  C: "C · 텍스트 중심",
};

export const GONGMUN_PRESETS = [
  { value: "official", label: "기안문" },
  { value: "report", label: "보고서" },
  { value: "plan", label: "계획서" },
  { value: "notice", label: "통지·안내" },
  { value: "minutes", label: "회의록" },
  { value: "gaejosik", label: "개조식 보고서" },
  { value: "press", label: "보도자료" },
] as const;

export const ACCEPT = ".hwp,.hwpx,.docx,.md,.markdown,.pdf,.doc";
