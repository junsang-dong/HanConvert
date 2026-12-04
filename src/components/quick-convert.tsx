"use client";

import { useState } from "react";
import { ACCEPT, FIDELITY_LABEL, FORMAT_LABEL } from "@/lib/labels";
import type { ConversionReport } from "@/lib/convert/types";

const TARGETS = ["hwpx", "hwp", "docx", "pdf", "md", "html"] as const;

function filenameFrom(disposition: string | null, fallback: string) {
  const m = disposition?.match(/filename\*=UTF-8''([^;]+)/);
  return m ? decodeURIComponent(m[1]) : fallback;
}

/** 로그인 없이 쓰는 즉시 변환(4MB 이하 단일 파일) */
export function QuickConvert() {
  const [file, setFile] = useState<File | null>(null);
  const [target, setTarget] = useState<(typeof TARGETS)[number]>("hwpx");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<ConversionReport | null>(null);

  async function run() {
    if (!file) return;
    setBusy(true);
    setError(null);
    setReport(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("target", target);
      const res = await fetch("/api/convert", { method: "POST", body: fd });
      if (!res.ok) {
        const j = await res.json().catch(() => null);
        throw new Error(j?.error?.message ?? `변환 실패 (${res.status})`);
      }
      const header = res.headers.get("x-hanconvert-report");
      if (header) setReport(JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(header), (c) => c.charCodeAt(0)))));
      const blob = await res.blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = filenameFrom(res.headers.get("content-disposition"), `converted.${target}`);
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card">
      <h2 className="text-lg font-bold">즉시 변환</h2>
      <p className="mt-1 text-sm text-gray-500">로그인 없이 4MB 이하 파일 1개를 바로 바꿉니다.</p>
      <label className="mt-4 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-gray-300 bg-gray-50 px-4 py-8 text-center hover:border-brand">
        <input type="file" accept={ACCEPT} className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        <span className="text-sm font-semibold text-gray-700">{file ? file.name : "파일을 선택하세요"}</span>
        <span className="mt-1 text-xs text-gray-400">HWP · HWPX · DOCX · MD · PDF</span>
      </label>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold text-gray-700">출력</span>
        {TARGETS.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTarget(t)}
            className={`chip border px-3 py-1 ${target === t ? "border-brand bg-brand-soft text-brand" : "border-gray-200 bg-white text-gray-600"}`}
          >
            {FORMAT_LABEL[t]}
          </button>
        ))}
      </div>
      <button className="btn-primary mt-5 w-full" disabled={!file || busy} onClick={run}>
        {busy ? "변환 중…" : "변환하고 내려받기"}
      </button>
      {error && <p className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {report && (
        <div className="mt-3 rounded-lg bg-gray-50 p-3 text-xs text-gray-600">
          <div className="font-semibold text-gray-800">
            충실도 {FIDELITY_LABEL[report.fidelity]} · {report.durationMs}ms
          </div>
          <div className="mt-1">
            표 {report.source.tables}개 → {report.target?.tables ?? "-"}개 · 병합 셀 {report.source.mergedCells} → {report.target?.mergedCells ?? "-"}
          </div>
          {report.warnings.length > 0 && <ul className="mt-1 list-disc pl-4">{report.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>}
        </div>
      )}
    </div>
  );
}
