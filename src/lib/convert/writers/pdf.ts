import { readFileSync } from "node:fs";
import path from "node:path";
import { renderHtml } from "kordoc";

/**
 * 서버리스 Chromium에는 한글 글꼴이 없다. 외부 웹폰트에 의존하지 않도록
 * 앱에 포함한 Noto Sans KR(OFL)을 data URI @font-face로 HTML에 넣는다.
 * 로컬 개발에서는 CHROME_PATH(설치된 Chrome/Chromium 경로)를 쓴다.
 */
const FONT_DIR = path.join(process.cwd(), "assets", "fonts", "noto-sans-kr");
const FAMILY = "HC Noto Sans KR";

let fontCss: string | null = null;
/** fontsource 조각(unicode-range) 전체를 data URI로 — 한글·한자·공문서 기호(Ⅰ「」※□○① 등) 포함 */
function embeddedFontCss() {
  if (fontCss !== null) return fontCss;
  try {
    const manifest = JSON.parse(readFileSync(path.join(FONT_DIR, "manifest.json"), "utf8")) as {
      file: string;
      weight: number;
      range: string;
    }[];
    fontCss = manifest
      .map(({ file, weight, range }) => {
        const b64 = readFileSync(path.join(FONT_DIR, file)).toString("base64");
        return `@font-face{font-family:'${FAMILY}';font-weight:${weight};font-style:normal;font-display:block;src:url(data:font/woff2;base64,${b64}) format('woff2');unicode-range:${range};}`;
      })
      .join("\n");
  } catch (e) {
    console.warn("[pdf] 내장 글꼴을 읽지 못했습니다:", (e as Error).message);
    fontCss = "";
  }
  return fontCss;
}

function printCss(embedFonts: boolean) {
  return `${embedFonts ? embeddedFontCss() : ""}
body, td, th, p, li, h1, h2, h3, h4, h5, h6 { font-family: '${FAMILY}', 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif; }
code, pre { font-family: ui-monospace, Consolas, '${FAMILY}', monospace; }
table { border-collapse: collapse; }
td, th { border: 1px solid #888; padding: 4px 6px; vertical-align: top; }
`;
}

/**
 * @param embedFonts PDF 인쇄용이면 true(서버 Chromium에 한글 글꼴이 없으므로 내장).
 *   사용자에게 주는 HTML 파일은 열람 환경 글꼴을 쓰므로 false.
 */
/** Noto Sans KR에 없는 드문 기호를 같은 모양의 글자로 바꾼다(PDF에서 빈 네모 방지). */
const GLYPH_FALLBACK: Record<string, string> = { "\u2027": "\u00b7", "\uff62": "\u300c", "\uff63": "\u300d", "\uff65": "\u00b7" };

export function markdownToHtml(markdown: string, title?: string, embedFonts = false) {
  if (embedFonts) markdown = markdown.replace(/[\u2027\uff62\uff63\uff65]/g, (c) => GLYPH_FALLBACK[c]);
  const html = renderHtml(markdown, { preset: "default", pageSize: "A4", extraCss: printCss(embedFonts) });
  return title ? html.replace(/<title>[^<]*<\/title>/, `<title>${escapeHtml(title)}</title>`) : html;
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
}

async function launchBrowser() {
  const puppeteer = (await import("puppeteer-core")).default;
  const localPath = process.env.CHROME_PATH;
  if (localPath) {
    return puppeteer.launch({ executablePath: localPath, headless: true, args: ["--no-sandbox"] });
  }
  const chromium = (await import("@sparticuz/chromium")).default;
  return puppeteer.launch({
    args: await puppeteer.defaultArgs({ args: chromium.args, headless: "shell" }),
    executablePath: await chromium.executablePath(),
    headless: "shell",
  });
}

export async function htmlToPdf(html: string): Promise<Uint8Array> {
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: "load", timeout: 60_000 });
    await page.waitForNetworkIdle({ idleTime: 300, timeout: 20_000 }).catch(() => undefined);
    await page.evaluate(() => document.fonts.ready);
    const pdf = await page.pdf({
      format: "A4",
      printBackground: true,
      margin: { top: "20mm", bottom: "15mm", left: "20mm", right: "20mm" },
    });
    return new Uint8Array(pdf);
  } finally {
    await browser.close();
  }
}
