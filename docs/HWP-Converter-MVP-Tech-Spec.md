# 한글 문서 변환 웹앱 MVP 기술명세서

> 프로젝트 가칭: **HanConvert** (한글 ↔ 워드·PDF·MD 변환기)
> 문서 버전: v0.1 (초안) · 작성일: 2026-12-04 · 작성: 넥스트플랫폼 / NextAI Studio
> 기술스택: Next.js (App Router) · Neon Postgres · Vercel (Blob·Queues·Cron) · Vercel AI Gateway · GitHub

---

## 0. 요약

- 사용자가 직접 올리거나 구글 드라이브 감시 폴더에 새로 들어온 문서를 **미리 정한 규칙(예: DOCX → HWPX)** 에 따라 자동 변환하는 웹앱을 만든다.
- 변환 엔진은 직접 만들지 않고 **kordoc(MIT, npm `kordoc` v4.x)** 을 중심으로 조립한다. HWP 바이너리 저장은 **@rhwp/core(MIT, Rust WASM)**, PDF 출력은 **headless Chromium** 이 맡는다.
- 양식 문서(공문·보고서) 생성 규칙은 **hwpxskills** 의 "양식 우선 정책 + ZIP 레벨 치환 + 네임스페이스 후처리" 원칙을 TypeScript로 옮겨 적용한다.
- 모든 변환은 **중간 표현(IR: kordoc `IRBlock[]`)** 을 거친다. 입력 파서와 출력 생성기를 분리해 변환 경로를 N×M이 아닌 N+M으로 관리한다.
- MVP 핵심 가치: ① 여러 파일 일괄 변환 ② 드라이브 자동 변환 ③ 병합 셀이 있는 공문서 표의 구조 보존 ④ AI 기반 변환 품질 점검·요약.

---

## 1. 사전 검증(PoC) 결과

참고 파일 2건(`REF_HWPX_2027년_청년어촌정착_지원사업_사업대상자_모집_재_공고.hwpx`, `REF_DOC_지원신청서_및_사업계획서.doc`)으로 로컬 Node 환경에서 변환 경로를 실측했다.

| 경로 | 결과 | 처리 시간 | 비고 |
|---|---|---|---|
| HWPX → Markdown (`parse`) | 성공, 132블록·표 6개 | 약 100–180ms | 굵게·밑줄·제목 계층 보존 |
| HWPX → HWP 5.0 (`hwpxToHwp`) | 성공, 61KB | 약 800ms | `@rhwp/core` 필요, 손실 경고 0건 |
| HWP → HWPX (`convertToHwpx`) | 성공, mode=`preserve` | 약 370ms | 서식 보존 모드 |
| HWP 재파싱 | 성공, 132블록 | — | HWPX 원본과 블록 수 일치 |
| DOCX → Markdown (`parseDocx`) | 성공, 표 10개 | 약 245ms | **rowspan/colspan 병합 셀 보존** |
| DOCX → HWPX (`markdownToHwpx`) | 성공, `validateHwpx` ok | 약 36ms | 병합 셀이 HWPX `rowSpan`으로 들어감 |
| Markdown → HTML (`renderHtml`) | 성공 | 약 2ms | PDF 렌더링의 입력 |
| Markdown → PDF (`markdownToPdf`) | 의존성 필요 | — | `puppeteer-core` + Chromium 필요 |
| **레거시 .doc (Word 97-2003)** | **실패** | — | OLE2 컨테이너라 HWP로 오인식됨(`FileHeader 스트림 없음`). 별도 처리 필요 |

### 검증에서 확인한 사항

1. **사용자 포크(junsang-dong/kordoc)는 v1.6.1**로, 업스트림 npm `kordoc` **v4.25.x** 보다 크게 뒤처져 있다. v1.6.1의 `markdownToHwpx`는 header.xml 스타일·병합 셀을 만들지 못한다. → **포크를 업스트림과 동기화하거나 npm 패키지를 직접 의존**한다.
2. v4에는 `parseDocx`, `hwpToHwpx`, `hwpxToHwp`, `convertToHwpx`, `markdownToPdf`, `validateHwpx`, `fillHwpx`, `patchHwpx`, 공문서 모드(`gongmun`) 등 MVP에 필요한 기능이 대부분 들어 있다.
3. **HWPX → DOCX 직접 변환 함수는 없다.** IR → DOCX 생성기(npm `docx`)를 직접 구현해야 한다.
4. 레거시 `.doc`, `.hwp` 3.x 등은 Vercel 함수 안에서 처리하기 어렵다(LibreOffice 필요). MVP에서는 **.doc을 지원 대상에서 빼고 안내 메시지**를 보여주며, 2단계에서 외부 변환 워커로 보완한다.

---

## 2. 범위

### 2.1 MVP 포함

| 구분 | 내용 |
|---|---|
| 입력 포맷 | `.hwp`(5.x), `.hwpx`, `.docx`, `.md`, `.pdf`(텍스트 추출용) |
| 출력 포맷 | `.hwpx`, `.hwp`, `.docx`, `.pdf`, `.md`, `.html` |
| 입력 채널 | ① 웹 업로드(단일·다중, 드래그앤드롭) ② 구글 드라이브 감시 폴더 |
| 자동 규칙 | 입력 포맷별 기본 출력 포맷(예: DOCX→HWPX, HWP→PDF), 사용자별 규칙 편집 |
| 결과 전달 | 웹 다운로드(단건·ZIP 일괄), 드라이브 지정 폴더에 결과 업로드 |
| AI 기능 | 변환 품질 점검 리포트, 문서 요약, 결과 파일명 제안 |
| 계정 | Google 로그인(드라이브 연동과 동일 OAuth) |

### 2.2 MVP 제외(2단계 이후)

- 레거시 `.doc`, `.xls`, `.ppt`, HWP 3.x 서식 보존 변환
- 원본 레이아웃 100% 재현(페이지 나눔·글꼴 임베딩)
- 공동 편집, 웹 문서 편집기
- OneDrive·Dropbox 연동, 이메일 수신 변환
- 결제·요금제

---

## 3. 변환 매트릭스

변환 충실도 등급: **A** 서식 보존 / **B** 구조 보존(제목·문단·표·병합 셀·목록) / **C** 텍스트 중심

| 입력 \ 출력 | HWPX | HWP | DOCX | PDF | MD | HTML |
|---|---|---|---|---|---|---|
| **HWP** | A (`convertToHwpx`) | — | B (IR→docx) | B (IR→HTML→PDF) | B | B |
| **HWPX** | — | A (`hwpxToHwp`) | B (IR→docx) | B | B | B |
| **DOCX** | B (IR→`markdownToHwpx`) | B (→HWPX→HWP) | — | B | B | B |
| **MD** | B (`markdownToHwpx`, 공문 모드 옵션) | B | B | B | — | B |
| **PDF** | C | C | C | — | C | C |

> **설계 원칙**: 한글 계열 간 변환(HWP↔HWPX)은 IR을 거치지 않는 **직접 경로(A등급)** 를 우선 사용한다. 그 밖의 경로는 IR을 거친다.

### 3.1 기본 자동 규칙(초기값)

| 입력 | 기본 출력 | 이유 |
|---|---|---|
| `.docx` | `.hwpx` | 공공기관 제출용 |
| `.md` | `.hwpx` (공문서 모드 off) | AI 생성 원고를 한글 문서로 |
| `.hwp` | `.hwpx` + `.pdf` | 최신 포맷 보관 + 공유용 |
| `.hwpx` | `.docx` | 외부 협업용 |
| `.pdf` | `.md` | 텍스트 재활용 |

---

## 4. 시스템 아키텍처

```mermaid
flowchart LR
  subgraph Client[브라우저 Next.js]
    UP[업로드 UI<br/>다중 파일]
    DASH[작업 대시보드]
  end

  subgraph Vercel[Vercel]
    API[Route Handlers<br/>/api/*]
    WH[Drive Webhook<br/>/api/drive/notify]
    CRON[Cron<br/>채널 갱신·정리]
    Q[(Vercel Queues<br/>convert-jobs)]
    W[Convert Worker<br/>Node 함수]
    BLOB[(Vercel Blob<br/>원본·결과)]
    AIG[Vercel AI Gateway]
  end

  NEON[(Neon Postgres)]
  GD[Google Drive API]

  UP -- client upload --> BLOB
  UP -- 작업 생성 --> API
  API --> NEON
  API --> Q
  GD -- push 알림 --> WH
  WH --> NEON
  WH --> Q
  Q --> W
  W --> BLOB
  W --> GD
  W --> NEON
  W --> AIG
  CRON --> GD
  CRON --> NEON
  DASH -- 상태 폴링/SSE --> API
```

### 4.1 구성 요소 책임

| 구성 요소 | 책임 |
|---|---|
| Next.js App (Route Handlers) | 인증, 업로드 토큰 발급, 작업 생성, 상태 조회, 다운로드 URL 발급 |
| Vercel Blob | 원본·결과 파일 저장(비공개 접근, 서명 URL) |
| Vercel Queues | 변환 작업 큐잉, 재시도, at-least-once 전달 |
| Convert Worker | 포맷 감지 → 파싱 → 생성 → 검증 → 저장 → (드라이브 업로드) |
| Drive Webhook | 드라이브 변경 알림 수신 → 변경 목록 조회 → 작업 생성 |
| Cron | 드라이브 감시 채널 갱신, 만료 파일 정리, 실패 작업 재처리 |
| Neon Postgres | 사용자·규칙·작업·파일·드라이브 연결 상태 |
| AI Gateway | 품질 점검·요약·파일명 제안(모델 문자열로 공급자 전환) |

### 4.2 업로드 경로 결정

Vercel 함수는 요청 본문이 기본 4.5MB로 제한되므로, 파일은 **브라우저에서 Vercel Blob으로 직접 업로드(client upload)** 하고 함수에는 Blob URL만 넘긴다. 공공 문서는 이미지가 많은 HWP가 흔해 4.5MB를 쉽게 넘는다.

---

## 5. 변환 엔진 설계

### 5.1 패키지 구성(`packages/convert-core`)

```
convert-core/
├── detect.ts          # 포맷 감지 (매직바이트 + OLE2 스트림명 + 확장자)
├── pipeline.ts        # route(input, output) → 단계 실행
├── parsers/           # kordoc 래퍼: hwp, hwpx, docx, pdf, md
├── writers/
│   ├── hwpx.ts        # kordoc markdownToHwpx / fillHwpx (+ 양식 정책)
│   ├── hwp.ts         # kordoc hwpxToHwp (@rhwp/core)
│   ├── docx.ts        # ★ 직접 구현: IRBlock[] → docx (npm docx)
│   ├── pdf.ts         # renderHtml → puppeteer-core + @sparticuz/chromium
│   └── md.ts / html.ts
├── templates/         # 기본 HWPX 양식 (hwpxskills report-template 등)
├── validate.ts        # validateHwpx, 재파싱 블록 수 비교
└── report.ts          # 변환 손실 리포트 생성
```

### 5.2 포맷 감지 규칙

| 순서 | 검사 | 판정 |
|---|---|---|
| 1 | ZIP 시그니처 + `mimetype` = `application/hwp+zip` | HWPX |
| 2 | ZIP + `word/document.xml` 존재 | DOCX |
| 3 | OLE2(CFB) + `FileHeader` 스트림 + 시그니처 "HWP Document File" | HWP 5.x |
| 4 | OLE2 + `WordDocument` 스트림 | **레거시 DOC → 미지원 안내** |
| 5 | `%PDF-` | PDF |
| 6 | UTF-8 텍스트 + `.md` 확장자 | Markdown |

> PoC에서 kordoc이 .doc을 HWP로 잘못 판정했으므로 **OLE2 스트림 이름 검사를 kordoc 호출 전에 반드시 수행**한다.

### 5.3 변환 파이프라인

```
[입력 Blob] → detect → (직접 경로?) ──yes──> 직접 변환(HWP↔HWPX)
                          │no
                          ▼
                    parse → IRBlock[] + metadata + warnings
                          ▼
                    (옵션) AI 전처리: 제목 계층 보정, 표 머리행 추정
                          ▼
                    write(target, options) → bytes
                          ▼
                    validate (HWPX: validateHwpx / 공통: 재파싱 블록 수·표 수 비교)
                          ▼
                    report (손실 경고, 충실도 등급) → Blob 저장
```

### 5.4 HWPX 생성 정책(hwpxskills 원칙 이식)

hwpxskills의 규칙을 서버 로직으로 옮긴다.

1. **양식 우선순위**: 사용자 업로드 양식 > 기본 제공 양식 > 빈 문서.
2. **양식이 있을 때**: 양식 텍스트 전수 조사 → 플레이스홀더 매핑 → ZIP 레벨 치환(표 내부 포함) → 반복 플레이스홀더는 순차 치환 → 결과 재조사로 검증. kordoc v4의 `fillHwpx`/`patchHwpx`를 우선 사용하고, 부족하면 JSZip 기반 치환 함수를 직접 둔다.
3. **네임스페이스 후처리**: 생성 HWPX의 `ns0:`·`ns1:` 같은 자동 프리픽스를 한컴 표준(`hh`/`hc`/`hp`/`hs`)으로 교체한다. 빠지면 한글 뷰어(특히 macOS)에서 빈 페이지로 보일 수 있다. kordoc 출력은 이미 표준 프리픽스를 쓰지만, **직접 치환 경로에서는 반드시 실행**한다.
4. **공문서 모드**: 사용자 규칙에서 `gongmun.preset`(기안문·보고서·개조식), `numbering`(법정 8단계 / □○―※), 본문 글꼴·크기를 고를 수 있게 한다.
5. **날짜 표기**: 공문서 모드에서는 `2026. 12. 4.` 형식(월·일 앞 0 생략)으로 정규화한다.

### 5.5 DOCX 생성기(직접 구현 범위)

| IRBlock | docx 매핑 |
|---|---|
| `heading` (level 1–6) | `HeadingLevel.HEADING_n` |
| `paragraph` + `style` | `TextRun`(bold/italic/size/font) |
| `list` (ordered/unordered, children) | numbering 정의 + 들여쓰기 |
| `table` (cells, colSpan, rowSpan) | `Table` / `TableCell(columnSpan, rowSpan)` — 병합된 자리의 셀은 건너뜀 |
| `image` | `ImageRun` (BinData 추출 시) |
| `separator` | 페이지/구분선 |
| `footnoteText` | 각주 |

기본 글꼴은 **맑은 고딕 10pt**, 한글 문서 출신이면 원문 글꼴명을 `eastAsia` 글꼴로 지정한다.

### 5.6 PDF 생성

- `renderHtml(markdown, { preset, pageSize: "A4", margin })` → `puppeteer-core` + `@sparticuz/chromium` 으로 인쇄.
- 한글 웹폰트(Noto Sans KR·Noto Serif KR)를 함수 번들에 포함해 서버마다 글꼴이 달라지지 않게 한다.
- Chromium을 쓰는 PDF 작업은 **별도 함수(메모리 2GB 이상)** 로 분리해 다른 변환의 콜드 스타트를 늘리지 않는다.
- 2단계: kordoc `renderHwpxToSvg`(레이아웃 보존 렌더러)를 거치는 "원본 모양 PDF" 옵션 검토.

### 5.7 변환 손실 리포트

각 결과물과 함께 JSON 리포트를 저장하고 UI에 요약한다.

```json
{
  "fidelity": "B",
  "source": { "format": "hwpx", "blocks": 132, "tables": 6, "images": 0 },
  "target": { "format": "docx", "blocks": 132, "tables": 6 },
  "warnings": ["글꼴 '휴먼명조' 없음 → 바탕체로 대체"],
  "aiReview": { "score": 92, "issues": ["표 3의 머리행 미지정"] }
}
```

---

## 6. 입력 채널 ① 웹 업로드

### 6.1 흐름

1. 사용자가 파일 1개 이상을 선택(최대 20개/회, 파일당 50MB — 설정값).
2. 브라우저가 `/api/upload` 에서 Blob 클라이언트 토큰을 받는다(`handleUpload`, 로그인 확인, 확장자·크기 검증).
3. 파일이 Blob에 직접 올라가면 `/api/jobs` 에 `{ blobUrls[], targetFormat | ruleId }` 로 **배치 작업**을 만든다.
4. 서버는 파일마다 `conversion_job` 행을 만들고 큐에 넣는다.
5. 대시보드는 작업 상태를 폴링(3초) 또는 SSE로 갱신한다.
6. 완료 후 단건 다운로드 또는 배치 ZIP 다운로드(`/api/batches/:id/zip`, 스트리밍 생성).

### 6.2 업로드 화면 옵션

- 출력 포맷 선택(기본: 자동 규칙)
- 공문서 모드 on/off, 프리셋
- 사용자 HWPX 양식 선택(내 양식 목록)
- AI 품질 점검 on/off

---

## 7. 입력 채널 ② 구글 드라이브 자동 변환

### 7.1 연결

| 항목 | 내용 |
|---|---|
| OAuth 범위 | `openid email profile` + `https://www.googleapis.com/auth/drive` |
| 범위 선택 이유 | `drive.file` 범위로는 **사용자가 직접 넣은 새 파일을 볼 수 없다**. 감시 폴더 기능에는 전체 드라이브 범위가 필요하다 |
| 심사 | `drive`는 제한 범위라 공개 출시 전 Google 보안 심사가 필요하다. MVP는 **테스트 모드(테스트 사용자 등록)** 로 운영 |
| 토큰 저장 | refresh token을 AES-256-GCM으로 암호화해 Neon에 저장(키는 Vercel 환경변수) |

### 7.2 감시 방식

- 사용자는 **입력 폴더**와 **결과 폴더**를 하나씩 지정한다(폴더 선택은 Google Picker 사용).
- 서버는 `changes.getStartPageToken` 으로 시작 토큰을 저장하고, `changes.watch` 로 웹훅 채널(`/api/drive/notify`)을 만든다.
- 알림 본문에는 변경 내용이 없으므로, 알림을 받으면 저장된 `pageToken` 으로 `changes.list` 를 호출해 실제 변경을 가져온다.
- 필터 조건: `parents`에 입력 폴더 포함 · `trashed=false` · 지원 MIME/확장자 · 앱이 만든 결과 파일이 아님(`appProperties.hanconvert=output` 표시로 구분해 **무한 변환 루프 방지**).
- 중복 방지: `(drive_file_id, md5Checksum)` 유일 제약. 같은 파일의 같은 내용은 한 번만 변환한다.
- Google Docs 네이티브 문서(`application/vnd.google-apps.document`)는 `files.export` 로 DOCX를 받아 처리한다.

### 7.3 채널 수명 관리

- 감시 채널에는 만료 시각이 있다. **Cron(6시간 주기)** 이 만료 24시간 이내 채널을 새로 만들고 이전 채널은 `channels.stop` 한다.
- 알림 누락 대비: Cron(15분 주기)이 활성 연결마다 `changes.list` 를 한 번 더 돌려 놓친 변경을 줍는다(폴링 백업).
- 웹훅 검증: `X-Goog-Channel-Token` 에 연결별 비밀값을 넣고 일치 여부를 확인한다. 웹훅은 **200을 즉시 반환**하고 실제 처리는 큐로 넘긴다.

### 7.4 결과 업로드

- 결과 파일을 결과 폴더에 `files.create`(resumable upload)로 올린다.
- 파일명: `{원본명}.{확장자}` 기본, AI 파일명 제안 옵션 on이면 `{날짜}_{제안명}.{확장자}`.
- `appProperties` 에 `hanconvert=output`, `sourceFileId`, `jobId` 를 기록한다.

---

## 8. 작업 처리

### 8.1 상태 전이

```
queued → downloading → parsing → converting → validating → uploading → succeeded
                 └────────────── 오류 ──────────────┘→ failed (retryable / fatal)
```

### 8.2 실행 기반

| 선택지 | 판단 |
|---|---|
| **Vercel Queues (채택)** | 이벤트 기반 작업, 자동 재시도, 소비자 그룹으로 PDF 작업 분리 가능 |
| Vercel Workflows | 다단계·대기 작업에 적합. 2단계(AI 다단 검수 등)에서 검토 |
| `waitUntil` | 재시도가 없어 변환 작업에는 부적합 |

- 큐 토픽: `convert.standard`(일반), `convert.pdf`(Chromium 필요)
- 재시도: 최대 3회, 지수 백오프. `ENCRYPTED`, `DRM`, `UNSUPPORTED_FORMAT` 등은 즉시 `fatal`.
- 멱등성: 작업 시작 시 `status` 를 조건부 UPDATE(`WHERE status='queued'`)로 선점. 같은 메시지가 두 번 와도 한 번만 처리된다.
- 함수 제한: 변환 함수 `maxDuration` 300초, 메모리 1GB(PDF 2GB). 100MB 넘는 파일은 MVP에서 거부.

---

## 9. 데이터 모델(Neon Postgres)

ORM: **Drizzle ORM** + `@neondatabase/serverless` (HTTP 드라이버). 마이그레이션은 `drizzle-kit`, 프리뷰 배포마다 Neon 브랜치 사용.

```sql
create table users (
  id uuid primary key default gen_random_uuid(),
  email text unique not null,
  name text,
  created_at timestamptz default now()
);

create table drive_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references users(id) on delete cascade,
  google_sub text not null,
  refresh_token_enc bytea not null,
  input_folder_id text,
  output_folder_id text,
  page_token text,
  channel_id text,
  channel_resource_id text,
  channel_token text,
  channel_expires_at timestamptz,
  status text default 'active',          -- active | paused | revoked
  last_synced_at timestamptz,
  created_at timestamptz default now()
);

create table conversion_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references users(id) on delete cascade,
  source_format text not null,           -- hwp | hwpx | docx | md | pdf
  target_formats text[] not null,        -- {'hwpx','pdf'}
  options jsonb default '{}',            -- gongmun, templateId, aiReview ...
  channel text default 'all',            -- upload | drive | all
  enabled boolean default true,
  unique (user_id, source_format, channel)
);

create table templates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references users(id) on delete cascade,  -- null = 기본 제공
  name text not null,
  blob_url text not null,
  placeholders jsonb,                    -- 전수 조사 결과
  created_at timestamptz default now()
);

create table batches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references users(id) on delete cascade,
  source text not null,                  -- upload | drive
  created_at timestamptz default now()
);

create table files (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references users(id) on delete cascade,
  blob_url text not null,
  filename text not null,
  format text,
  size_bytes bigint,
  sha256 text,
  drive_file_id text,
  drive_md5 text,
  role text not null,                    -- source | output | report
  expires_at timestamptz,                -- 보관 기한
  created_at timestamptz default now(),
  unique (drive_file_id, drive_md5)
);

create table conversion_jobs (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid references batches(id) on delete cascade,
  user_id uuid references users(id) on delete cascade,
  source_file_id uuid references files(id),
  target_format text not null,
  options jsonb default '{}',
  status text not null default 'queued',
  attempts int default 0,
  error_code text,
  error_message text,
  output_file_id uuid references files(id),
  report jsonb,                          -- 손실 리포트 + AI 점검
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz default now()
);
create index on conversion_jobs (user_id, created_at desc);
create index on conversion_jobs (status) where status in ('queued','failed');

create table ai_usage (
  id bigserial primary key,
  user_id uuid references users(id),
  job_id uuid references conversion_jobs(id),
  feature text,                          -- review | summary | filename
  model text,
  input_tokens int,
  output_tokens int,
  cost_usd numeric(10,6),
  created_at timestamptz default now()
);
```

---

## 10. API 명세

| 메서드 | 경로 | 설명 |
|---|---|---|
| POST | `/api/upload` | Blob 클라이언트 업로드 토큰 발급(`handleUpload`) |
| POST | `/api/jobs` | 배치 작업 생성 `{ files:[{blobUrl, filename}], targetFormat?, options? }` |
| GET | `/api/jobs?batchId=` | 작업 목록·상태 |
| GET | `/api/jobs/:id` | 작업 상세 + 손실 리포트 |
| POST | `/api/jobs/:id/retry` | 실패 작업 재시도 |
| GET | `/api/files/:id/download` | 단기 서명 URL로 리다이렉트 |
| GET | `/api/batches/:id/zip` | 배치 결과 ZIP 스트리밍 |
| GET/PUT | `/api/rules` | 자동 변환 규칙 조회·수정 |
| POST | `/api/templates` | HWPX 양식 등록 → 플레이스홀더 전수 조사 결과 반환 |
| POST | `/api/drive/connect` | 입력·결과 폴더 지정, 감시 채널 생성 |
| DELETE | `/api/drive/connect` | 감시 중지(`channels.stop`), 토큰 폐기 |
| POST | `/api/drive/notify` | 구글 드라이브 웹훅 수신(공개, 채널 토큰 검증) |
| GET | `/api/cron/renew-channels` | Cron: 채널 갱신(`CRON_SECRET` 검증) |
| GET | `/api/cron/sync-drive` | Cron: 폴링 백업 |
| GET | `/api/cron/cleanup` | Cron: 만료 파일 삭제 |
| POST | `/api/queues/convert` | 큐 소비자(변환 워커) |

오류 응답 형식: `{ "error": { "code": "UNSUPPORTED_FORMAT", "message": "...", "retryable": false } }`
kordoc 오류 코드(`ENCRYPTED`, `ZIP_BOMB`, `IMAGE_BASED_PDF` 등)를 그대로 노출 코드로 사용한다.

---

## 11. 화면 구성

| 화면 | 주요 요소 |
|---|---|
| `/` 랜딩 | 지원 포맷, 드래그앤드롭 업로드 바로가기 |
| `/convert` | 다중 업로드, 출력 포맷·공문서 모드·양식 선택, 진행률 |
| `/jobs` | 작업 목록(상태 배지, 충실도 등급, 다운로드, 재시도) |
| `/jobs/:id` | 원본/결과 미리보기(HTML), 손실 리포트, AI 점검 결과 |
| `/drive` | 연결 상태, 입력·결과 폴더, 최근 자동 변환 기록, 일시정지 |
| `/rules` | 입력 포맷별 출력 포맷·옵션 표 편집 |
| `/templates` | 내 HWPX 양식 등록, 플레이스홀더 목록 |

UI: Tailwind CSS + shadcn/ui, 한글 본문 글꼴 Pretendard.

---

## 12. AI 기능(Vercel AI Gateway)

AI SDK에서 `creator/model` 형식의 모델 문자열을 넘기면 AI Gateway로 라우팅된다. 공급자 SDK를 따로 설치하지 않고 문자열만 바꿔 모델을 교체한다. 인증은 Vercel 배포 시 자동(OIDC), 로컬은 `AI_GATEWAY_API_KEY`.

| 기능 | 입력 | 출력 | 모델 등급(예시) |
|---|---|---|---|
| 변환 품질 점검 | 원본 IR 요약 + 결과 재파싱 IR 요약(표 구조, 블록 수, 경고) | `{ score, issues[] }` (구조화 출력) | 중간급 |
| 문서 요약 | 결과 Markdown(앞 N천 자) | 3–5줄 요약, 핵심 일정·금액 | 경량 |
| 파일명 제안 | 제목·첫 문단·날짜 | `2026-11-30_청년어촌정착지원사업_재공고` | 경량 |
| 제목 계층 보정(옵션) | 굵게·크기 정보가 섞인 블록 | heading level 재지정 | 중간급 |

구현 지침:

```ts
import { generateObject } from "ai";
import { z } from "zod";

const ReviewSchema = z.object({
  score: z.number().min(0).max(100),
  issues: z.array(z.string()).max(10),
});

export async function reviewConversion(input: ReviewInput) {
  const { object } = await generateObject({
    model: process.env.AI_MODEL_REVIEW!,        // 예: "anthropic/claude-sonnet-5"
    schema: ReviewSchema,
    prompt: buildReviewPrompt(input),
    providerOptions: {
      gateway: { user: input.userId, tags: ["review", input.sourceFormat] },
    },
  });
  return object;
}
```

- 모델 ID는 **환경변수로 분리**(`AI_MODEL_REVIEW`, `AI_MODEL_LIGHT`)하고, AI Gateway 대시보드에서 폴백 모델을 지정한다.
- 문서 원문을 프롬프트에 넣을 때 kordoc의 **숨김 텍스트 필터·`redactText`(개인정보 가림)** 를 먼저 적용한다. 주민등록번호·전화번호 패턴은 AI 호출 전에 가린다.
- 문서 안의 문장은 지시가 아닌 데이터로 다룬다(프롬프트 인젝션 방지 문구 + 구조화 출력 강제).
- 사용자별 일일 AI 호출 한도(예: 100회)를 `ai_usage` 로 집계해 제한한다.

---

## 13. 보안·개인정보

| 항목 | 대책 |
|---|---|
| 악성 파일 | kordoc의 ZIP bomb·XXE·경로 순회 방어 사용 + 서버 측 크기·확장자·매직바이트 재검증 |
| 저장소 접근 | Blob 비공개, 다운로드는 5분 유효 서명 URL |
| 보관 기한 | 원본·결과 기본 7일 후 자동 삭제(Cron), 사용자 즉시 삭제 버튼 |
| 토큰 | 드라이브 refresh token 암호화 저장, 연결 해제 시 Google 측 토큰 폐기 |
| 웹훅 | 채널 토큰 검증, 알 수 없는 채널은 `channels.stop` |
| 로그 | 문서 본문을 로그에 남기지 않음(파일 ID·크기·오류 코드만) |
| 공공문서 | 개인정보가 들어간 공고·신청서가 많으므로 개인정보 처리방침에 처리 목적·보관 기간·AI 처리 여부를 명시하고, AI 기능은 기본 off |

---

## 14. 배포·개발 환경

### 14.1 저장소 구조(pnpm monorepo)

```
hanconvert/
├── apps/web/                 # Next.js App Router
│   ├── app/(routes)…
│   ├── app/api/…
│   └── vercel.ts / vercel.json   # cron, functions 설정
├── packages/convert-core/    # 변환 엔진 (Node 전용)
├── packages/db/              # Drizzle 스키마·마이그레이션
└── fixtures/                 # 회귀 테스트용 샘플 문서 (REF_* 포함)
```

### 14.2 함수 설정

| 함수 | 런타임 | 메모리 | maxDuration | 비고 |
|---|---|---|---|---|
| `/api/queues/convert` (standard) | Node.js | 1GB | 300s | kordoc, @rhwp/core(WASM) |
| `/api/queues/convert` (pdf) | Node.js | 2GB | 300s | `@sparticuz/chromium`, 한글 폰트 번들 |
| `/api/drive/notify` | Node.js | 기본 | 10s | 즉시 200 응답 |

- `next.config.ts`: `serverExternalPackages: ["kordoc", "@rhwp/core", "@sparticuz/chromium"]`, WASM 파일이 번들에 들어가도록 `outputFileTracingIncludes` 지정.
- PoC 기준 `kordoc`·`@rhwp/core` 패키지가 각각 약 33MB이므로 함수 크기 한도 안에 들어가는지 빌드 시 확인한다.

### 14.3 환경변수

```
DATABASE_URL=                   # Neon (Vercel 통합으로 자동 주입)
BLOB_READ_WRITE_TOKEN=
AI_GATEWAY_API_KEY=             # 로컬 전용, 배포는 OIDC
AI_MODEL_REVIEW=anthropic/claude-sonnet-5
AI_MODEL_LIGHT=                 # 경량 모델 ID
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_PICKER_API_KEY=
TOKEN_ENC_KEY=                  # 32바이트 base64
CRON_SECRET=
AUTH_SECRET=                    # Auth.js
APP_BASE_URL=https://hanconvert.vercel.app
```

### 14.4 CI/CD

- GitHub(`junsang-dong/hanconvert`) → Vercel Git 연동. PR마다 프리뷰 배포 + Neon 브랜치 DB.
- GitHub Actions: `typecheck` · `lint` · `vitest`(convert-core 회귀) · `drizzle-kit check`.
- **회귀 테스트**: `fixtures/` 문서마다 변환 후 블록 수·표 수·병합 셀 수가 기준값과 같은지 확인. HWPX 결과는 `validateHwpx` 통과 필수.
- 드라이브 웹훅은 프리뷰 URL이 바뀌므로 **프로덕션 도메인에서만 채널 생성**(프리뷰는 폴링 모드).

---

## 15. 비기능 요구사항

| 항목 | 목표 |
|---|---|
| 변환 시간 | 5MB 이하 HWP/HWPX/DOCX: p95 10초 이내(PDF 제외), PDF: p95 30초 이내 |
| 드라이브 반영 | 파일 추가 후 결과 업로드까지 p95 2분 이내(폴링 백업 포함 최대 15분) |
| 동시 처리 | 배치 20파일 병렬 처리(큐 동시성 10) |
| 가용성 | Vercel·Neon 관리형 서비스 기준 |
| 관측 | Vercel Observability + 작업별 구조화 로그, AI Gateway 사용량 대시보드 |

---

## 16. 리스크와 대응

| 리스크 | 영향 | 대응 |
|---|---|---|
| 레이아웃 차이(쪽 나눔, 글꼴) | 사용자 불만 | 충실도 등급과 손실 리포트로 기대치 관리, 한글 앱에서 최종 확인 안내 |
| 업스트림 kordoc의 빠른 버전 변경 | 회귀 발생 | 버전 고정(`~4.25`), 회귀 fixture로 업그레이드 검증 |
| 사용자 포크와 업스트림 차이 | 기능 누락 | 포크를 업스트림과 동기화한 뒤 수정은 PR로 업스트림에 기여 |
| `drive` 제한 범위 심사 | 공개 출시 지연 | MVP는 테스트 사용자 100명 이내, 출시 전 심사 준비 |
| 레거시 .doc 수요 | 기능 공백 | 2단계: LibreOffice 컨테이너(Gotenberg 등)를 외부 워커로 두고 큐 토픽 `convert.legacy` 추가 |
| Chromium 콜드 스타트 | PDF 지연 | PDF 전용 함수 분리, 필요 시 Fluid compute 인스턴스 재사용 |
| 암호화·DRM 문서 | 변환 불가 | `ENCRYPTED`/DRM 감지 시 즉시 실패 + 안내 |

---

## 17. 개발 일정(6주 MVP)

| 주차 | 산출물 |
|---|---|
| 1주 | 모노레포 세팅, Auth.js(Google), Neon·Drizzle 스키마, Blob 업로드 |
| 2주 | convert-core: 감지·HWP↔HWPX·DOCX/MD→HWPX·→MD/HTML, 회귀 fixture |
| 3주 | DOCX 생성기(IR→docx, 병합 셀), PDF 함수(Chromium), 손실 리포트 |
| 4주 | Queues 워커, 작업 대시보드, 배치 ZIP, 규칙 편집 화면 |
| 5주 | 드라이브 연동(Picker, changes.watch, 웹훅, Cron 갱신·폴링 백업, 결과 업로드) |
| 6주 | AI Gateway 기능(점검·요약·파일명), 양식(템플릿) 관리, 보안 점검, 베타 배포 |

---

## 18. 결정이 필요한 사항

1. **kordoc 사용 방식**: npm 패키지 직접 의존 vs 사용자 포크(junsang-dong/kordoc)를 업스트림 v4로 동기화 후 사용
2. **HWP 바이너리 출력**을 MVP에 넣을지(공공기관 제출용 수요 vs `@rhwp/core` 0.x 안정성)
3. **드라이브 범위**: 전체 `drive` 범위로 자동 감시 vs `drive.file` + 사용자가 Picker로 파일을 고르는 반자동 방식(심사 부담 없음)
4. 파일 보관 기한(기본 7일)과 AI 기능 기본값(off 권장)
5. 서비스 이름·도메인

---

## 부록 A. 참고 소스

| 자료 | 활용 |
|---|---|
| [junsang-dong/hwpxskills](https://github.com/junsang-dong/hwpxskills) | 양식 우선 정책, ZIP 레벨 치환, 순차 치환, 네임스페이스 후처리, 공문서·보고서 스타일 규칙 |
| [junsang-dong/kordoc](https://github.com/junsang-dong/kordoc) (v1.6.1 포크) | IR 구조(`IRBlock`, `IRTable`), 보안 방어 설계 |
| npm `kordoc` v4.25.x (업스트림 chrisryugj/kordoc, MIT) | 실제 변환 엔진 |
| npm `@rhwp/core` v0.9.x (MIT) | HWPX → HWP 5.0 저장(WASM) |
| [Vercel AI Gateway + AI SDK](https://vercel.com/docs/ai-gateway/sdks-and-apis/ai-sdk) | 모델 문자열 기반 AI 호출 |
| [Vercel Blob client upload](https://vercel.com/kb/guide/how-to-bypass-vercel-body-size-limit-serverless-functions) | 4.5MB 본문 제한 우회 |
| [Vercel Queues](https://vercel.com/docs/queues) | 변환 작업 큐 |
| [Google Drive push notifications](https://developers.google.com/workspace/drive/api/guides/push) | `changes.watch` 웹훅 |

## 부록 B. PoC 재현 코드

```ts
import * as k from "kordoc";
import { readFileSync, writeFileSync } from "fs";

const ab = (p: string) => { const b = readFileSync(p); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };

// DOCX → HWPX (병합 셀 보존)
const d = await k.parseDocx(ab("in.docx"));
if (d.success) {
  const hwpx = await k.markdownToHwpx(d.markdown);
  console.log(await k.validateHwpx(new Uint8Array(hwpx)));   // { ok: true, issues: [] }
  writeFileSync("out.hwpx", Buffer.from(hwpx));
}

// HWPX → HWP 5.0 (@rhwp/core 필요)
const warnings: string[] = [];
writeFileSync("out.hwp", await k.hwpxToHwp(readFileSync("in.hwpx"), { warnings }));

// HWP → HWPX (서식 보존)
const { data, mode } = await k.convertToHwpx(readFileSync("out.hwp"));   // mode: "preserve"
```
