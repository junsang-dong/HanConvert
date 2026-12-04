"use client";

import { useCallback, useEffect, useState } from "react";

interface Template {
  id: string;
  name: string;
  placeholders: { text: string; count: number }[] | null;
  formFields: { label: string; value: string }[] | null;
  createdAt: string;
}

function TemplateCard({ t }: { t: Template }) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [repl, setRepl] = useState<{ from: string; to: string }[]>([{ from: "", to: "" }]);
  const [msg, setMsg] = useState<string | null>(null);

  async function fill() {
    setMsg(null);
    const replacements = Object.fromEntries(repl.filter((r) => r.from).map((r) => [r.from, r.to]));
    const vals = Object.fromEntries(Object.entries(values).filter(([, v]) => v));
    const res = await fetch(`/api/templates/${t.id}/fill`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ values: vals, replacements }),
    });
    if (!res.ok) {
      const j = await res.json().catch(() => null);
      setMsg(j?.error?.message ?? "생성 실패");
      return;
    }
    const unmatched = JSON.parse(decodeURIComponent(res.headers.get("x-hanconvert-unmatched") ?? "%5B%5D")) as string[];
    const blob = await res.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${t.name}.hwpx`;
    a.click();
    setMsg(unmatched.length ? `채우지 못한 라벨: ${unmatched.join(", ")}` : "HWPX를 만들었습니다.");
  }

  const fields = (t.formFields ?? []).slice(0, 30);
  return (
    <details className="card">
      <summary className="cursor-pointer font-bold">
        {t.name} <span className="ml-2 text-xs font-normal text-gray-400">표 필드 {t.formFields?.length ?? 0} · 문구 {t.placeholders?.length ?? 0}</span>
      </summary>
      <div className="mt-4 grid gap-6 md:grid-cols-2">
        <div>
          <h3 className="label">표 양식 채우기 (라벨 → 값)</h3>
          {fields.length === 0 ? (
            <p className="text-sm text-gray-400">인식된 표 양식 필드가 없습니다.</p>
          ) : (
            <div className="grid gap-2">
              {fields.map((f, i) => (
                <label key={`${f.label}-${i}`} className="grid grid-cols-[120px_1fr] items-center gap-2 text-sm">
                  <span className="truncate text-gray-600">{f.label}</span>
                  <input className="input py-1" placeholder={f.value} value={values[f.label] ?? ""} onChange={(e) => setValues({ ...values, [f.label]: e.target.value })} />
                </label>
              ))}
            </div>
          )}
        </div>
        <div>
          <h3 className="label">문구 바꾸기 (ZIP 레벨 치환)</h3>
          {repl.map((r, i) => (
            <div key={i} className="mb-2 grid grid-cols-2 gap-2">
              <input
                className="input py-1"
                list={`ph-${t.id}`}
                placeholder="양식의 기존 문구"
                value={r.from}
                onChange={(e) => setRepl(repl.map((x, k) => (k === i ? { ...x, from: e.target.value } : x)))}
              />
              <input className="input py-1" placeholder="새 문구" value={r.to} onChange={(e) => setRepl(repl.map((x, k) => (k === i ? { ...x, to: e.target.value } : x)))} />
            </div>
          ))}
          <datalist id={`ph-${t.id}`}>
            {(t.placeholders ?? []).slice(0, 200).map((p) => (
              <option key={p.text} value={p.text} />
            ))}
          </datalist>
          <button className="text-xs text-brand" onClick={() => setRepl([...repl, { from: "", to: "" }])}>
            + 줄 추가
          </button>
        </div>
      </div>
      <div className="mt-4 flex items-center gap-3">
        <button className="btn-primary" onClick={fill}>
          HWPX 만들기
        </button>
        {msg && <span className="text-sm text-gray-600">{msg}</span>}
      </div>
    </details>
  );
}

export function TemplatesManager() {
  const [list, setList] = useState<Template[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(
    () =>
      fetch("/api/templates", { cache: "no-store" })
        .then((r) => r.json())
        .then((j) => setList(j.templates ?? [])),
    [],
  );
  useEffect(() => {
    fetch("/api/templates", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setList(j.templates ?? []));
  }, []);

  async function uploadTemplate(file: File | undefined) {
    if (!file) return;
    setMsg(null);
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch("/api/templates", { method: "POST", body: fd });
    const j = await res.json();
    if (!res.ok) setMsg(j?.error?.message ?? "등록 실패");
    load();
  }

  return (
    <div className="grid gap-4">
      <div className="card">
        <h2 className="font-bold">HWPX 양식 등록</h2>
        <p className="mt-1 text-sm text-gray-500">
          양식을 올리면 표의 라벨(성명·연락처 등)과 양식 안의 문구를 모두 조사해 둡니다. 서식은 원본 그대로 두고 내용만 바꿉니다.
        </p>
        <input className="mt-3 text-sm" type="file" accept=".hwpx" onChange={(e) => uploadTemplate(e.target.files?.[0])} />
        {msg && <p className="mt-2 text-sm text-red-600">{msg}</p>}
      </div>
      {list === null ? (
        <p className="text-sm text-gray-400">불러오는 중…</p>
      ) : list.length === 0 ? (
        <p className="text-sm text-gray-400">등록된 양식이 없습니다.</p>
      ) : (
        list.map((t) => <TemplateCard key={t.id} t={t} />)
      )}
    </div>
  );
}
