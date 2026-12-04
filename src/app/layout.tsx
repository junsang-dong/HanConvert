import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { UserMenu } from "@/components/user-menu";
import "./globals.css";

export const metadata: Metadata = {
  title: "HanConvert · 한글 문서 변환기",
  description: "HWP·HWPX ↔ Word·PDF·Markdown 변환, 구글 드라이브 자동 변환",
};

const NAV = [
  { href: "/convert", label: "변환하기" },
  { href: "/jobs", label: "작업 목록" },
  { href: "/drive", label: "드라이브 자동 변환" },
  { href: "/rules", label: "자동 규칙" },
  { href: "/templates", label: "양식" },
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <head>
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        />
      </head>
      <body className="min-h-screen antialiased">
        <header className="sticky top-0 z-10 border-b border-gray-200 bg-white/90 backdrop-blur">
          <div className="mx-auto flex max-w-6xl items-center gap-6 px-5 py-3">
            <Link href="/" className="flex items-center gap-2 text-lg font-extrabold tracking-tight">
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand text-sm text-white">한</span>
              HanConvert
            </Link>
            <nav className="hidden gap-1 md:flex">
              {NAV.map((n) => (
                <Link key={n.href} href={n.href} className="rounded-lg px-3 py-1.5 text-sm font-medium text-gray-600 hover:bg-gray-100 hover:text-gray-900">
                  {n.label}
                </Link>
              ))}
            </nav>
            <div className="ml-auto">
              <Suspense fallback={null}>
                <UserMenu />
              </Suspense>
            </div>
          </div>
        </header>
        <main className="mx-auto max-w-6xl px-5 py-8">{children}</main>
        <footer className="mx-auto max-w-6xl px-5 pb-10 text-xs text-gray-400">
          HanConvert MVP · NextAI Studio · 변환 엔진 kordoc(MIT), @rhwp/core(MIT)
        </footer>
      </body>
    </html>
  );
}
