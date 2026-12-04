import { describe, expect, it } from "vitest";
import { markdownToHtml } from "@/lib/convert/writers/pdf";

describe("PDF/HTML 한글 글꼴", () => {
  it("외부 웹폰트 없이 내장 글꼴(data URI)을 넣는다", () => {
    const html = markdownToHtml("# 제목\n\n본문", undefined, true);
    expect(html).toContain("HC Noto Sans KR");
    expect(html).toContain("data:font/woff2;base64,");
    expect(html).not.toContain("fonts.googleapis.com");
    expect(markdownToHtml("본문")).not.toContain("data:font/woff2");
  });
});
