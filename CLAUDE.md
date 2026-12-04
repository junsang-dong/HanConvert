@AGENTS.md

# HanConvert — 작업 메모 (Claude Code용)

- 명세: `docs/HWP-Converter-MVP-Tech-Spec.md`. 기능을 바꾸면 명세와 README의 해당 절도 함께 고친다.
- 변환은 모두 `src/lib/convert/pipeline.ts`의 `convertDocument()`를 거친다. 새 형식은 `detect.ts`(감지) → `pipeline.ts`(경로) → `writers/`(생성) 순으로 추가하고 `tests/convert.test.ts`에 fixture 테스트를 붙인다.
- kordoc IR의 표는 병합 영역 아래 자리에도 빈 1x1 셀이 채워진 완전 격자다. 병합 시작 셀만 쓰고 덮인 자리는 건너뛴다(`writers/docx.ts` 참고).
- kordoc은 레거시 .doc(OLE2)을 HWP로 오인한다. OLE2는 반드시 `detectFormat()`으로 먼저 거른다.
- HWPX를 직접 고칠 때는 `hwpx-template.ts`의 `zipReplace`/`fixNamespaces`를 쓴다. mimetype은 ZIP 맨 앞·무압축이어야 한다.
- PDF는 서버리스 Chromium에 한글 글꼴이 없으므로 `assets/fonts/noto-sans-kr`를 data URI로 넣는다. 외부 웹폰트에 의존하지 않는다.
- 작업 처리(`lib/jobs.ts`)는 at-least-once 전제다. status 조건부 UPDATE로 선점하고, 재시도 가능한 오류만 다시 던진다.
- 드라이브 결과물에는 `appProperties.hanconvert=output`을 남겨 재변환 루프를 막는다.
- Next.js 16: 페이지에서 세션·DB를 읽으면 `connection()`으로 요청 시점 렌더링을 강제한다(`lib/page-auth.ts`). Tailwind v4 컴포넌트 클래스는 `@utility`로 정의한다.
- 검증: `npm run typecheck && npm run lint && npm test && npm run build`.
- 사용자 산출물 문서는 .md, 대화는 경어체, 문서 초안은 평서체.
