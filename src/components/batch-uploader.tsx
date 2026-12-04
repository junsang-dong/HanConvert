"use client";

import { upload } from "@vercel/blob/client";
import { useState } from "react";
import { JobsTable } from "@/components/jobs-table";
import { ACCEPT, FORMAT_LABEL, GONGMUN_PRESETS } from "@/lib/labels";

const TARGETS = ["hwpx", "hwp", "docx", "pdf", "md", "html"] as const;
const MAX_FILES = 20;

interface Props {
  userId: string;
  blobEnabled: boolean;
  aiEnabled: boolean;
  maxMb: number;
}

export function BatchUploader({ userId, blobEnabled, aiEnabled, maxMb }: Props) {
  const [files, setFiles] = useState<File[]>([]);
  const [useRules, setUseRules] = useState(true);
  const [targets, setTargets] = useState<string[]>(["hwpx"]);
  const [gongmun, setGongmun] = useState<string>("");
  const [aiReview, setAiReview] = useState(false);
  const [aiFilename, setAiFilename] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [batchId, setBatchId] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  function addFiles(list: FileList | null) {
    if (!list) return;
    const next = [...files, ...Array.from(list)].slice(0, MAX_FILES);
    setFiles(next);
  }

  function toggleTarget(t: string) {
    setTargets((cur) => (cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t]));
  }

  async function uploadAll() {
    const tooBig = files.find((f) => f.size > (blobEnabled ? maxMb : 4) * 1024 * 1024);
    if (tooBig) throw new Error(`${tooBig.name}: ${blobEnabled ? maxMb : 4}MB를 넘습니다.`);

    if (!blobEnabled) {
      const fd = new FormData();
      files.forEach((f) => fd.append("files", f));
      setProgress("업로드 중…");
      const res = await fetch("/api/upload/local", { method: "POST", body: fd });
      const j = await res.json();
      if (!res.ok) throw new Error(j?.error?.message ?? "업로드 실패");
      return j.files as { pathname: string; filename: string; size: number }[];
    }

    const out: { pathname: string; filename: string; size: number }[] = [];
    for (const [i, f] of files.entries()) {
      setProgress(`업로드 중… (${i + 1}/${files.length}) ${f.name}`);
      const blob = await upload(`sources/${userId}/${crypto.randomUUID()}/${f.name}`, f, {
        access: "private",
        handleUploadUrl: "/api/upload",
        multipart: f.size > 20 * 1024 * 1024,
      });
      out.push({ pathname: blob.pathname, filename: f.name, size: f.size });
    }
    return out;
  }

  async function submit() {
    setError(null);
    setBatchId(null);
    try {
      if (!useRules && targets.length === 0) throw new Error("출력 형식을 하나 이상 고르세요.");
      const uploaded = await uploadAll();
      setProgress("작업을 만드는 중…");
      const res = await fetch("/api/jobs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          files: uploaded,
          targetFormats: useRules ? undefined : targets,
          options: {
            gongmun: gongmun ? { preset: gongmun } : null,
            aiReview: aiReview || undefined,
            aiSummary: aiReview || aiFilename || undefined,
            aiFilename: aiFilename || undefined,
          },
        }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j?.error?.message ?? "작업 생성 실패");
      setBatchId(j.batchId);
      setFiles([]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setProgress(null);
    }
  }

  return (
    <div className="grid gap-6">
      <div className="card">
        <label
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            addFiles(e.dataTransfer.files);
          }}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-10 text-center ${dragging ? "border-brand bg-brand-soft" : "border-gray-300 bg-gray-50"}`}
        >
          <input type="file" multiple accept={ACCEPT} className="hidden" onChange={(e) => addFiles(e.target.files)} />
          <span className="font-semibold text-gray-800">파일을 끌어다 놓거나 클릭해서 고르세요</span>
          <span className="mt-1 text-xs text-gray-500">
            최대 {MAX_FILES}개 · 파일당 {blobEnabled ? maxMb : 4}MB · HWP, HWPX, DOCX, MD, PDF
          </span>
        </label>

        {files.length > 0 && (
          <ul className="mt-4 divide-y divide-gray-100 rounded-xl border border-gray-200">
            {files.map((f, i) => (
              <li key={`${f.name}-${i}`} className="flex items-center justify-between px-4 py-2 text-sm">
                <span className="truncate">{f.name}</span>
                <span className="flex items-center gap-3 text-gray-400">
                  {(f.size / 1024).toFixed(0)}KB
                  <button className="text-gray-400 hover:text-red-600" onClick={() => setFiles(files.filter((_, k) => k !== i))}>
                    삭제
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}

        <div className="mt-6 grid gap-5 md:grid-cols-2">
          <div>
            <span className="label">출력 형식</span>
            <label className="flex items-center gap-2 text-sm">
              <input type="radio" checked={useRules} onChange={() => setUseRules(true)} />
              자동 규칙 따르기 <a href="/rules" className="text-xs text-brand underline">규칙 보기</a>
            </label>
            <label className="mt-1 flex items-center gap-2 text-sm">
              <input type="radio" checked={!useRules} onChange={() => setUseRules(false)} />
              직접 고르기
            </label>
            {!useRules && (
              <div className="mt-2 flex flex-wrap gap-2">
                {TARGETS.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => toggleTarget(t)}
                    className={`chip border px-3 py-1 ${targets.includes(t) ? "border-brand bg-brand-soft text-brand" : "border-gray-200 bg-white text-gray-600"}`}
                  >
                    {FORMAT_LABEL[t]}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div>
            <span className="label">HWPX 공문서 서식 (MD·Word → 한글)</span>
            <select className="input" value={gongmun} onChange={(e) => setGongmun(e.target.value)}>
              <option value="">사용 안 함 (일반 문서)</option>
              {GONGMUN_PRESETS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
            <span className="label mt-4">AI 기능 {aiEnabled ? "" : "(AI Gateway 미설정)"}</span>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" disabled={!aiEnabled} checked={aiReview} onChange={(e) => setAiReview(e.target.checked)} />
              변환 품질 점검 + 요약
            </label>
            <label className="mt-1 flex items-center gap-2 text-sm">
              <input type="checkbox" disabled={!aiEnabled} checked={aiFilename} onChange={(e) => setAiFilename(e.target.checked)} />
              결과 파일명 AI 제안 적용
            </label>
            <p className="mt-1 text-xs text-gray-400">AI 호출 전 주민등록번호·전화번호 등은 가려서 보냅니다.</p>
          </div>
        </div>

        <button className="btn-primary mt-6 w-full" disabled={!files.length || !!progress} onClick={submit}>
          {progress ?? `${files.length}개 파일 변환 시작`}
        </button>
        {error && <p className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      </div>

      {batchId && <JobsTable batchId={batchId} title="이번 변환" />}
    </div>
  );
}
