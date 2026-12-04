"use client";

import { useEffect, useState } from "react";
import { FORMAT_LABEL, GONGMUN_PRESETS } from "@/lib/labels";

const SOURCES = ["hwp", "hwpx", "docx", "md", "pdf"] as const;
const TARGETS = ["hwpx", "hwp", "docx", "pdf", "md", "html"] as const;

interface Rule {
  sourceFormat: (typeof SOURCES)[number];
  targetFormats: string[];
  options: { gongmun?: { preset?: string } | null; aiReview?: boolean; aiSummary?: boolean; aiFilename?: boolean };
  enabled: boolean;
}

export function RulesEditor() {
  const [rules, setRules] = useState<Rule[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/rules")
      .then((r) => r.json())
      .then((j) => setRules(SOURCES.map((s) => j.upload[s] as Rule)));
  }, []);

  function update(i: number, patch: Partial<Rule>) {
    setRules((cur) => cur!.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  }

  async function save() {
    setMsg(null);
    const res = await fetch("/api/rules", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ rules: rules!.map((r) => ({ ...r, channel: "all" })) }),
    });
    const j = await res.json();
    setMsg(res.ok ? "저장했습니다. 업로드와 드라이브 자동 변환에 함께 적용됩니다." : (j?.error?.message ?? "저장 실패"));
  }

  if (!rules) return <div className="card text-sm text-gray-400">불러오는 중…</div>;

  return (
    <div className="card overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-gray-500">
          <tr>
            <th className="py-2 pr-3 font-semibold">사용</th>
            <th className="py-2 pr-3 font-semibold">입력</th>
            <th className="py-2 pr-3 font-semibold">출력 형식</th>
            <th className="py-2 pr-3 font-semibold">HWPX 공문서 서식</th>
            <th className="py-2 font-semibold">AI</th>
          </tr>
        </thead>
        <tbody>
          {rules.map((r, i) => (
            <tr key={r.sourceFormat} className="border-t border-gray-100">
              <td className="py-3 pr-3">
                <input type="checkbox" checked={r.enabled} onChange={(e) => update(i, { enabled: e.target.checked })} />
              </td>
              <td className="py-3 pr-3 font-semibold">{FORMAT_LABEL[r.sourceFormat]}</td>
              <td className="py-3 pr-3">
                <div className="flex flex-wrap gap-1">
                  {TARGETS.filter((t) => t !== r.sourceFormat).map((t) => {
                    const on = r.targetFormats.includes(t);
                    return (
                      <button
                        key={t}
                        type="button"
                        onClick={() => update(i, { targetFormats: on ? r.targetFormats.filter((x) => x !== t) : [...r.targetFormats, t] })}
                        className={`chip border px-2.5 py-1 ${on ? "border-brand bg-brand-soft text-brand" : "border-gray-200 bg-white text-gray-500"}`}
                      >
                        {FORMAT_LABEL[t]}
                      </button>
                    );
                  })}
                </div>
              </td>
              <td className="py-3 pr-3">
                <select
                  className="input py-1"
                  value={r.options.gongmun?.preset ?? ""}
                  onChange={(e) => update(i, { options: { ...r.options, gongmun: e.target.value ? { preset: e.target.value } : null } })}
                >
                  <option value="">일반</option>
                  {GONGMUN_PRESETS.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </td>
              <td className="py-3">
                <label className="flex items-center gap-1 whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={!!r.options.aiReview}
                    onChange={(e) => update(i, { options: { ...r.options, aiReview: e.target.checked, aiSummary: e.target.checked } })}
                  />
                  점검·요약
                </label>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-4 flex items-center gap-3">
        <button className="btn-primary" onClick={save}>
          규칙 저장
        </button>
        {msg && <span className="text-sm text-gray-600">{msg}</span>}
      </div>
    </div>
  );
}
