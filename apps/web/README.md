# virtue-rebirth-app

> 덕 쌓기 · 환생 — 모바일 웹앱 MVP

평범한 일상 선행을 사진으로 기록하면 AI가 `덕력`을 채점하고, 누적된 덕력에 따라 다음 생의 **환생종**이 진화하는 가벼운 라이프 게임. 드라마 *Brush Up Life* 컨셉에서 영감.

## 빠른 시작

```bash
pnpm install
pnpm dev      # http://localhost:8030
```

요구사항: Node 22+, pnpm.

다른 명령:

```bash
pnpm typecheck   # tsc --noEmit
pnpm lint        # eslint .
pnpm build       # 정적 prerender
pnpm start       # 프로덕션 서버 (build 후)
```

## 스택

- Next.js 16 (App Router, Turbopack) + React 19.2 + TypeScript
- Tailwind CSS v4 + OKLCH 토큰 + Pretendard Variable
- lucide-react 아이콘
- 기본 운영은 mock 채점. `NEXT_PUBLIC_SCORING_MODE=ai` 설정 시 `/api/score` 또는 `NEXT_PUBLIC_SCORE_API_URL`의 Lambda 채점 API를 호출합니다. 일반 호출 오류에는 mock 폴백을 제공하고 일일 제출 한도 도달 시 채점을 차단합니다.
- 데이터는 로컬 localStorage (외부 DB/사진 저장소 없음 — 추후 변경 예정)

## 메뉴 (5개, 하단 탭)

1. **덕력** (`/`) — 누적 덕력 + 환생종 + 최근 덕행 미리보기
2. **덕 쌓기** (`/add`) — 사진 또는 메모 + AI/mock 채점 → 저장
3. **덕행록** (`/deeds`) — 일자별 타임라인 (오늘/어제/N일 전)
4. **환생도감** (`/dex`) — 종 단계별 컬렉션, 잠긴 단계 티저
5. **나** (`/me`) — 말투(soft/casual) / 일일 30덕 상한 / 테마 / 데이터 내보내기

## 데이터 & 상태

- `src/lib/store.ts` — `useSyncExternalStore` 기반 localStorage 영속 상태.
  - 키: `virtue.rebirth.v1`, `virtue.tone.v1`, `virtue.dailycap.v1`, `virtue.theme.v1`
  - 운영 기본값은 빈 기록이며 데모 시드는 명시적으로 켠 환경에서만 사용합니다.
- `src/lib/judge.ts` — mock 채점 풀 (메모 키워드 라우팅 + soft/casual 50+ 코멘트). AI 키가 없거나 호출 실패 시 폴백 경로.
- `src/lib/score-client.ts` / `src/app/api/score/route.ts` — Lambda 채점 API 호출. `IJudgeOutcome.source = "ai" | "mock"`.
- `src/lib/species.ts` — 11단계 (돌→천계의 무언가). 단계마다 `trait`/`evolutionLine`/`nextHint`.
- 저장 시 직전 누적 → 새 누적 사이에 종 임계치 통과하면 LevelUpSheet 모달이 표시됨.

## AI 채점 (Lambda/Gemini)

로컬 기본값은 `NEXT_PUBLIC_SCORING_MODE=mock` 입니다. 이 경우 사진이나 메모를 입력해도 외부 AI를 호출하지 않고 mock 채점만 사용합니다.

`NEXT_PUBLIC_SCORING_MODE=ai` 로 바꾸면 `/api/score` 또는 `NEXT_PUBLIC_SCORE_API_URL` (POST)를 호출합니다. 정적 배포(`https://virtue.minimalcollector.com`)는 `NEXT_PUBLIC_SCORE_API_URL=https://score.virtue.aws.shdkej.com/score`로 Lambda를 직접 호출합니다.

`/add`에서는 사진 또는 메모 중 하나가 있어야 채점 버튼이 활성화됩니다. 모바일 사진첩 선택을 막지 않도록 file input은 `capture`를 강제하지 않습니다. 같은 탭에서 앱 화면을 이동하면 사진·메모·진행 중인 채점과 결과가 메모리에 유지됩니다. 새로고침하거나 탭을 닫으면 작성 중인 내용은 지워집니다. AI 모드의 웹에서 `LIVE_BASE=http://localhost:8030 node scripts/verify-add-draft.cjs`로 응답을 가로채 화면 이동과 단일 제출·저장을 검증합니다(Playwright Core·Chrome 필요).

요청:

```json
{
  "browserId": "83bc57a2-01e2-43cc-85f1-5deaed4ca6bb",
  "imageBase64": "<base64, optional>",
  "mimeType": "image/jpeg|image/png|image/webp|image/heic|image/heif",
  "memo": "선택, 500자 이내",
  "toneMode": "soft|casual"
}
```

사진 없이 메모만 보낼 수도 있습니다.

응답 (200):

```json
{ "source": "ai", "model": "gemini-2.5-flash", "score": 3, "comment": "...", "tags": ["배려","일상"] }
```

상태 코드:

- `200` — AI 채점 성공.
- `400` — 요청 스키마 불일치.
- `502` — AI 호출 실패 또는 응답 파싱 실패. 클라이언트는 자동 mock 폴백.
- `429 daily_submission_limit` — 오늘 제출 횟수를 모두 사용했습니다. 이전 채점 결과를 유지합니다.
- `503 submission_quota_unavailable` — 서버 횟수 저장소 오류. Gemini 호출은 중단하며 브라우저의 남은 횟수 내에서 임시 판정을 제공합니다.

### 환경 변수

`.env.local` (Git에 커밋 X) 또는 운영 환경에 설정:

| 키 | 기본값 | 설명 |
|---|---|---|
| `NEXT_PUBLIC_SCORING_MODE` | `mock` | `mock`이면 외부 AI 호출 없이 mock 채점. `ai`이면 채점 API 호출. 일반 오류에는 mock 폴백, 일일 한도 초과 시 중단. |
| `NEXT_PUBLIC_SCORE_API_URL` | `/api/score` | 정적 export에서 Lambda 채점 API를 직접 호출할 때 사용. 예: `https://score.virtue.aws.shdkej.com/score`. |
| `SCORE_LAMBDA_URL` | `https://score.virtue.aws.shdkej.com/score` | 동적 Next API route가 프록시할 Lambda URL. |

`.env.example` 참조.

## 인터랙션 디테일

- 덕력 숫자는 `AnimatedNumber`로 카운트업.
- AI 채점 카드는 `animate-virtue-pop` (420ms ease-out-back).
- 환생 진화 시 바텀 시트 + sparkle-rise 키프레임 ✨.
- 토스트는 페이지 어디서나 `showToast(msg)`로 호출 (no external lib).
- 일일 30덕 상한 도달 시 저장 차단 + "오늘은 충분히 쌓았어요. 내일 또 봐요." 토스트.
- 채점과 재채점은 같은 브라우저에서 합쳐 하루 3회입니다. 여러 탭과 새로고침에 횟수가 유지되고 한국 시간 자정에 새로 시작합니다. mock 판정도 같은 한도에 포함되며 저장에는 횟수를 사용하지 않습니다.
- 테마는 layout `<head>` 인라인 스크립트로 hydration 전에 적용 → 플래시 없음.

## 디자인 시스템

`/home/ubuntu/dev/pt` (purplemux)의 OKLCH 토큰과 Pretendard 폰트를 차용했어요. 상세는 [`docs/design-system-notes.md`](./docs/design-system-notes.md).

한국어 카피 기준은 [`docs/copy-spec.md`](./docs/copy-spec.md) — 도덕적 칭찬/설교/격언 금지, 사실 묘사 + 가벼운 농담 1줄.

## 폴더 구조

```
src/
├── app/                    # 5 라우트 (App Router)
├── components/             # 카드/시트/토스트/숫자/태그/엠티스테이트/스파클글로우 등
├── lib/                    # store · judge · species · greeting · format · mock-data · cn
└── styles/globals.css      # OKLCH 토큰 + 커스텀 키프레임
```

## 현재 웹 배포

- 운영: `https://virtue.minimalcollector.com`. 소스는 이 저장소 `apps/web`, 정적 산출물·AWS 게시 선언은 Space `infra-aws-static-sites/sites/virtue/dist`가 소유합니다. 과거 Oracle 서버 주소는 현재 정적 웹의 배포 진입점이 아닙니다.
- `NEXT_OUTPUT=export NEXT_PUBLIC_SCORING_MODE=ai NEXT_PUBLIC_SCORE_API_URL=https://score.virtue.aws.shdkej.com/score pnpm build`로 `out/`을 생성합니다. `NEXT_PUBLIC_POSTHOG_KEY`에는 기존 공용 프로젝트의 **공개 수집 키**를 빌드 환경에서 설정합니다. 개인 Query API 키를 넣지 않습니다.
- 사진·메모·기록은 앱의 기존 로컬 저장소 정책을 따르며, 채점 시에만 별도 Lambda를 호출합니다. 정적 export에서는 Next `/api/score` 프록시와 `/ingest` rewrite를 사용하지 않습니다.
- 빌드·아래 계측 테스트 후 `out/`의 객체를 Space의 기존 `sites/virtue/dist/`에 반영하고 기본 브랜치에 push합니다. 기존 AWS 정적 사이트 워크플로우 성공과 라이브 동작을 확인합니다. 다른 사이트나 사용자 데이터는 삭제하지 않습니다.

## 다음 단계

- 사진 영속화 (Supabase Storage / Cloudflare R2) — 현재 사진은 blob URL preview만.
- 서버 측 일일 30덕 캡 검증 (현재는 클라이언트 가드만).
- shadcn/ui base-nova 컴포넌트 도입 (Drawer로 업로드 모달 교체)
- 친구 공유 / 도전 과제 / 푸시 (MVP 이후)

## 동의 기반 PMF 계측

`public/first-visit.js`는 Policycock의 같은 프로토콜과 함께 관리합니다. 화면의 새 동의
`virtue.pmfConsent.v2`를 받은 브라우저에서만 첫 진입·첫 세션 덕행 저장·이후 덕행 저장을
PostHog로 전송합니다. 기존 `virtue.firstVisitConsent.v1` 동의를 자동 승계하지 않습니다.
메모·사진·점수·덕행 ID·이메일은 이 이벤트에 포함하지 않습니다. 기존 SDK 자동 수집은
기본 거부·메모리 모드로 닫아 별도 동의 경로를 우회하지 못하게 합니다.

- `first_session_started` / `first_session_activated`: 첫 세션(30분 비활성·최대 24시간).
- `pmf_core_completed`: 실제 로컬 저장 성공 때 전송. 같은 익명 ID로 이후 핵심 행동을 연결합니다.
- `virtue.pmf.v1.user|qa`: 고정 30일 유효기간의 익명 ID와 미전송 이벤트 최대 50개. 재전송은 같은 UUID·시각을 쓰며, 만료 후 다음 이용에서 ID를 교체하고 과거 ID와 연결하지 않습니다.
- `pmf_identity_version=1`이 있는 신규 진입만 재사용 코호트로 측정합니다. 이미 기록이 있거나 첫 방문 완료 표시가 있는 브라우저를 신규 유입으로 다시 등록하지 않습니다.
- ‘나’ → 이용 분석 설정에서 철회하면 로컬 ID·미전송 큐를 지우고 이후 수집을 중단합니다. GPC/DNT·저장소/Web Locks 불가 환경은 수집하지 않습니다. 삭제·기기 변경으로 연결이 끊기므로 실사용자 수가 아닌 관측 브라우저 수입니다.
- `?qa=1&ref=share`는 별도 합성 식별자를 쓰며 운영 집계에서 제외합니다. PostHog 공용 이벤트 보관 설정은 1년입니다. 서버 원천을 조회하는 Grafana의 PMF 집계는 `monitoring_personal/posthog-exporter/pmf.js`가 소유합니다.

검증: `node --test scripts/first-visit.test.cjs`, `pnpm build`(TypeScript 포함).
`node scripts/verify-pmf.cjs`는 Playwright Core와 Chrome 환경에서 정적 export를 띄워 실제
덕행 저장, 새 동의, 2일 뒤 재이용, 철회, 개인정보 미전송을 검사합니다. 모든 외부 수집은
가로채므로 시험 데이터는 운영에 보내지 않습니다. `LIVE_BASE=https://virtue.minimalcollector.com`
으로 게시 후 동일 검사를 수행할 수 있습니다. 2026-11-27 기존 `pnpm lint`는 변경 전부터
ESLint 설정의 `react-hooks` 플러그인 누락으로 실행되지 않아 별도 한계로 기록합니다.

### 홈 화면에 설치

설치 가능한 Chromium 브라우저에서는 ‘나 → 앱 설치’로 독립 창에 추가할 수 있습니다. iPhone·iPad는 Safari 공유 메뉴의 ‘홈 화면에 추가’를 사용합니다. 아이콘은 iOS 앱의 첫 환생 단계인 돌 캐릭터를 사용합니다.

서비스 워커는 연결이 끊긴 상태에서 화면을 새로 열면 다시 시도할 수 있는 안내를 표시합니다. 앱 화면은 온라인에서 다시 가져오며 채점·피드백 요청, 사진·메모, 개인 기록은 서비스 워커에 캐시하거나 대기열에 저장하지 않습니다.
