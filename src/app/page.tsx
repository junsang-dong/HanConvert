import Link from "next/link";
import { QuickConvert } from "@/components/quick-convert";

const MATRIX = [
  ["HWP", "HWPX(서식 보존) · Word · PDF · MD"],
  ["HWPX", "HWP(서식 보존) · Word · PDF · MD"],
  ["Word(.docx)", "HWPX · HWP · PDF · MD (병합 셀 유지)"],
  ["Markdown", "HWPX(공문서 서식 선택) · HWP · Word · PDF"],
  ["PDF", "Markdown · HWPX · Word (텍스트 중심)"],
];

const FEATURES = [
  { title: "여러 파일 한 번에", body: "최대 20개 파일을 올려 규칙대로 변환하고 ZIP으로 받습니다." },
  { title: "구글 드라이브 자동 변환", body: "입력 폴더에 파일을 넣으면 결과 폴더에 변환본이 생깁니다." },
  { title: "공문서 표 보존", body: "신청서·공고문의 병합 셀 구조를 유지하고 손실 리포트로 확인합니다." },
  { title: "AI 점검", body: "Vercel AI Gateway로 변환 품질 점검, 요약, 파일명 제안을 받습니다." },
];

export default function Home() {
  return (
    <div className="grid gap-8 lg:grid-cols-[1.1fr_1fr]">
      <section>
        <span className="chip bg-brand-soft text-brand">HWP · HWPX ↔ Word · PDF · Markdown</span>
        <h1 className="mt-4 text-4xl font-extrabold leading-tight tracking-tight">
          한글 문서 변환,
          <br />
          올리면 끝.
        </h1>
        <p className="mt-4 max-w-xl text-gray-600">
          공공기관 양식부터 AI가 쓴 마크다운 원고까지. HanConvert가 정해 둔 규칙대로 한글·워드·PDF를 서로 바꿔 드립니다.
        </p>
        <div className="mt-6 flex gap-3">
          <Link href="/convert" className="btn-primary">
            일괄 변환 시작
          </Link>
          <Link href="/drive" className="btn-ghost">
            드라이브 연결
          </Link>
        </div>

        <div className="mt-10 grid gap-3 sm:grid-cols-2">
          {FEATURES.map((f) => (
            <div key={f.title} className="rounded-xl border border-gray-200 bg-white p-4">
              <div className="font-bold">{f.title}</div>
              <p className="mt-1 text-sm text-gray-600">{f.body}</p>
            </div>
          ))}
        </div>

        <div className="mt-8 overflow-hidden rounded-xl border border-gray-200 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-left text-gray-500">
              <tr>
                <th className="px-4 py-2 font-semibold">입력</th>
                <th className="px-4 py-2 font-semibold">출력</th>
              </tr>
            </thead>
            <tbody>
              {MATRIX.map(([a, b]) => (
                <tr key={a} className="border-t border-gray-100">
                  <td className="px-4 py-2 font-semibold">{a}</td>
                  <td className="px-4 py-2 text-gray-600">{b}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="border-t border-gray-100 px-4 py-2 text-xs text-gray-400">
            구형 Word(.doc)는 아직 지원하지 않습니다. Word에서 .docx로 다시 저장해 올려 주세요.
          </p>
        </div>
      </section>
      <section>
        <QuickConvert />
      </section>
    </div>
  );
}
