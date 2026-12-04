![HanConvert 첫 화면 — 즉시 변환과 일괄 변환](docs/images/hanconvert-home.png)

# HanConvert — 한글 문서 변환기 MVP

HWP·HWPX ↔ Word(DOCX)·PDF·Markdown 변환 웹앱. 여러 파일을 한 번에 올리거나, 구글 드라이브 입력 폴더에 파일을 넣으면 정해 둔 규칙대로 변환한다.

- 기술명세서: [`docs/HWP-Converter-MVP-Tech-Spec.md`](docs/HWP-Converter-MVP-Tech-Spec.md)
- 스택: Next.js 16 (App Router) · Neon Postgres (Drizzle) · Vercel Blob · Vercel Queues · Vercel Cron · Vercel AI Gateway · Auth.js(Google)
- 변환 엔진: [kordoc](https://github.com/chrisryugj/kordoc) v4 (MIT) + [@rhwp/core](https://www.npmjs.com/package/@rhwp/core) (MIT, HWP 저장) + headless Chromium(PDF)
- HWPX 양식 규칙: [hwpxskills](https://github.com/junsang-dong/hwpxskills)의 양식 우선·ZIP 레벨 치환·네임스페이스 후처리를 TypeScript로 이식

## 구현 내용

| 영역 | 구현 | 주요 파일 |
|---|---|---|
| 변환 엔진 | 포맷 감지(매직바이트·OLE2 스트림명), 직접 경로(HWP↔HWPX)와 IR 경로 분리, 변환 손실 리포트(블록·표·병합 셀 수, 경고, HWPX 검증) | `src/lib/convert/` |
| DOCX 생성기 | kordoc IR → Word. 병합 셀(rowSpan/colSpan) 보존, 제목·목록·각주 매핑 | `src/lib/convert/writers/docx.ts` |
| PDF 생성기 | HTML 렌더링 → headless Chromium. 한글 글꼴(Noto Sans KR 전체 조각)을 앱에 내장해 서버리스에서도 한글·한자·공문서 기호가 깨지지 않음 | `src/lib/convert/writers/pdf.ts`, `assets/fonts/` |
| HWPX 양식 | hwpxskills 규칙 이식: 양식 텍스트 전수 조사, ZIP 레벨 일괄·순차 치환, 네임스페이스 후처리. 표 양식 라벨 채우기(kordoc `fillHwpx`) | `src/lib/convert/hwpx-template.ts`, `src/app/api/templates/` |
| 즉시 변환 | 로그인·DB 없이 4MB 이하 단일 파일 변환 | `src/app/api/convert/` |
| 일괄 변환 | Blob 클라이언트 업로드(최대 20개, 파일당 50MB) → 파일·출력 형식별 작업 생성 → 상태 폴링 → 단건·ZIP 내려받기 | `src/app/api/upload/`, `src/app/api/jobs/`, `src/app/api/batches/` |
| 작업 처리 | Vercel Queues(일반·PDF 토픽 분리) 또는 `after()` 인라인 처리. 조건부 UPDATE로 중복 처리 방지, 재시도 가능한 오류만 재전달 | `src/lib/jobs.ts`, `src/app/api/queues/` |
| 자동 규칙 | 입력 형식별 출력 형식·공문서 서식·AI 옵션. 업로드와 드라이브에 공통 적용 | `src/lib/rules.ts`, `src/app/rules/` |
| 구글 드라이브 | 증분 OAuth(드라이브 권한은 연결 시에만), 폴더 탐색, `changes.watch` 웹훅 + 15분 폴링 백업, 채널 자동 갱신, 결과 폴더 업로드, 결과물 표시로 재변환 루프 방지, (파일ID·md5) 중복 방지, Google 문서는 DOCX로 내보내 변환 | `src/lib/drive.ts`, `src/lib/drive-sync.ts`, `src/app/api/drive/`, `src/app/api/cron/` |
| AI | Vercel AI Gateway로 품질 점검·요약·파일명 제안을 한 번의 구조화 출력 호출로 처리. 개인정보 가림, 프롬프트 인젝션 방지 문구, 사용자별 일일 한도 | `src/lib/ai.ts` |
| 보안 | 비공개 Blob + 본인 확인 후 스트리밍, refresh token AES-256-GCM 암호화, 웹훅 채널 토큰 검증, 미리보기 HTML 샌드박스 CSP, 7일 후 파일 자동 삭제 | `src/lib/crypto.ts`, `src/app/api/files/` |
| 화면 | 랜딩(즉시 변환), 일괄 변환, 작업 목록·상세(리포트·AI 점검), 드라이브, 자동 규칙, 양식 | `src/app/` |

### 검증 결과

- 타입 검사·린트·프로덕션 빌드 통과, 테스트 15개 통과(변환 엔진 12, PDF 글꼴 1, 드라이브 동기화 통합 2).
- 참고 문서 실측: 신청서 DOCX → HWPX에서 표 4개·병합 셀 79개 유지 및 HWPX 검증 통과, 공고문 HWPX → HWP → HWPX 서식 보존 왕복, 구형 `.doc`은 `LEGACY_DOC` 안내.
- 로컬 Postgres로 업로드 → 일괄 변환 → 내려받기 → ZIP, 규칙·양식 API를 끝까지 실행해 확인.
- 실제 Google 계정 연동과 AI Gateway 호출은 자격 증명이 필요해 배포 후 확인이 필요하다.

## 변환 매트릭스

| 입력 \ 출력 | HWPX | HWP | DOCX | PDF | MD | HTML |
|---|---|---|---|---|---|---|
| HWP | A | — | B | B | B | B |
| HWPX | — | A | B | B | B | B |
| DOCX | B | B | — | B | B | B |
| MD | B (공문서 서식) | B | B | B | — | B |
| PDF | C | C | C | — | C | C |

충실도: **A** 서식 보존(직접 변환) · **B** 구조 보존(제목·표·병합 셀) · **C** 텍스트 중심.
구형 `.doc`(Word 97-2003)은 미지원 — 명확한 오류(`LEGACY_DOC`)로 안내한다.

## 빠른 시작 (로컬)

```bash
npm install
cp .env.example .env.local      # 값 채우기
npm run db:push                 # 테이블 생성 (DATABASE_URL 필요)
npm run dev                     # http://localhost:3000
```

- **DB 없이도** 첫 화면의 *즉시 변환*(4MB 이하 단일 파일)은 동작한다.
- 로그인 없이 일괄 변환을 시험하려면 `.env.local`에 `DEV_USER_EMAIL=you@example.com` (production에서는 무시).
- `BLOB_READ_WRITE_TOKEN`이 없으면 파일을 `.data/`에 저장한다(파일당 4MB).
- PDF 변환을 로컬에서 하려면 `CHROME_PATH`에 설치된 Chrome 경로를 넣는다.
  macOS: `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`
- 로컬 Postgres(`postgres://...@localhost/...`)를 쓰면 자동으로 node-postgres 드라이버를 쓴다. 그 밖의 주소는 Neon HTTP 드라이버.

## 테스트

```bash
npm test                                   # 변환 엔진 단위 테스트
CHROME_PATH=... npm test                   # + PDF 변환
TEST_DATABASE_URL=postgres://... npm test  # + 드라이브 동기화 통합 테스트(Google API 모킹)
npm run typecheck && npm run lint
```

`fixtures/`의 참고 문서(공고문.hwpx, 신청서.docx, 보고서.md, 신청서-legacy.doc)로 회귀를 확인한다.

## 배포 (GitHub → Vercel)

1. GitHub 저장소에 푸시하고 Vercel에서 Import.
2. Vercel Marketplace에서 **Neon**(DATABASE_URL), **Blob**(BLOB_READ_WRITE_TOKEN) 연결.
3. 환경변수: `AUTH_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `TOKEN_ENC_KEY`, `APP_BASE_URL`(프로덕션 도메인), `CRON_SECRET`, `QUEUE_MODE=vercel`, `AI_MODEL_REVIEW`.
4. `npm run db:push` (로컬에서 프로덕션 DATABASE_URL로 1회) 또는 `drizzle/` 마이그레이션 적용.
5. Google Cloud Console
   - OAuth 클라이언트 리디렉션 URI: `https://<도메인>/api/auth/callback/google`, `https://<도메인>/api/drive/oauth/callback`
   - Drive API 사용 설정. `drive` 범위는 제한 범위라 공개 출시 전 보안 심사가 필요하다(MVP는 테스트 사용자 등록으로 운영).
6. `vercel.json`의 Cron 3개(채널 갱신·드라이브 폴링·파일 정리)는 Hobby 플랜에서도 배포되도록 하루 1회로 잡아 두었다. Pro 플랜이면 드라이브 폴링을 `*/15 * * * *`, 채널 갱신을 `0 */6 * * *`로 바꾸면 명세서의 주기가 된다(채널 수명이 6일이라 하루 1회 갱신으로도 끊기지 않는다).
7. 기본은 `QUEUE_MODE` 미설정(응답 후 `after()`로 같은 함수에서 처리)이다. Vercel Queues를 쓰려면 `QUEUE_MODE=vercel`로 두고 `vercel.json`의 두 소비자 함수에 트리거를 추가한다:
   ```json
   "src/app/api/queues/convert-standard/route.ts": { "experimentalTriggers": [{ "type": "queue/v2beta", "topic": "convert-standard" }] },
   "src/app/api/queues/convert-pdf/route.ts": { "memory": 2048, "experimentalTriggers": [{ "type": "queue/v2beta", "topic": "convert-pdf" }] }
   ```

드라이브 웹훅은 `APP_BASE_URL`이 `https://`일 때만 채널을 만든다. 로컬·프리뷰에서는 15분 폴링 또는 *지금 확인* 버튼으로 동작한다.

## 구조

```
src/
├── app/
│   ├── page.tsx                 # 랜딩 + 즉시 변환
│   ├── convert/ jobs/ drive/ rules/ templates/ login/ setup/
│   └── api/
│       ├── convert/             # 무상태 즉시 변환 (DB 불필요)
│       ├── upload/              # Blob 클라이언트 업로드 토큰 (+ local/ 개발용)
│       ├── jobs/                # 배치 작업 생성·조회·재시도
│       ├── files/[id]/download  # 비공개 파일 스트리밍
│       ├── batches/[id]/zip     # 결과 ZIP 스트리밍
│       ├── rules/ templates/    # 자동 규칙, HWPX 양식 등록·채우기
│       ├── drive/               # OAuth, 폴더, 웹훅(notify), 동기화
│       ├── cron/                # 채널 갱신, 폴링 백업, 정리
│       └── queues/              # Vercel Queues 소비자
├── lib/
│   ├── convert/                 # 변환 엔진 (detect, pipeline, writers/, hwpx-template)
│   ├── db/                      # Drizzle 스키마
│   ├── jobs.ts                  # 작업 처리·큐
│   ├── drive.ts, drive-sync.ts  # Google Drive REST, 변경 동기화
│   ├── ai.ts                    # AI Gateway (점검·요약·파일명)
│   └── storage.ts               # Blob / 로컬 저장소
assets/fonts/noto-sans-kr/       # PDF용 한글 글꼴(OFL) — 서버리스 Chromium에 한글 글꼴이 없음
fixtures/                        # 회귀 테스트 문서
```

## 알려진 한계 (MVP)

- DOCX 출력에서 이미지는 자리표시로 대체된다.
- PDF는 원본 쪽 배치를 재현하지 않는다(HTML 렌더링 기반, 충실도 B).
- 1×1 라벨 상자 표(예: "서식1")는 마크다운 경로에서 문단으로 풀린다.
- 레거시 `.doc`, HWP 3.x 서식 보존은 2단계(외부 LibreOffice 워커)로 미룸.
