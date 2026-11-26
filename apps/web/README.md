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
pnpm lint        # next lint
pnpm build       # 정적 prerender
pnpm start       # 프로덕션 서버 (build 후)
```

## 스택

- Next.js 16 (App Router, Turbopack) + React 19.2 + TypeScript
- Tailwind CSS v4 + OKLCH 토큰 + Pretendard Variable
- lucide-react 아이콘
- 기본 운영은 mock 채점. `NEXT_PUBLIC_SCORING_MODE=ai` 설정 시 `/api/score` 또는 `NEXT_PUBLIC_SCORE_API_URL`의 Lambda 채점 API를 호출하고 실패하면 mock 폴백.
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
  - 첫 로드 시 `MOCK_DEEDS` 14건이 시드됨.
- `src/lib/judge.ts` — mock 채점 풀 (메모 키워드 라우팅 + soft/casual 50+ 코멘트). AI 키가 없거나 호출 실패 시 폴백 경로.
- `src/lib/score-client.ts` / `src/app/api/score/route.ts` — Lambda 채점 API 호출. `IJudgeOutcome.source = "ai" | "mock"`.
- `src/lib/species.ts` — 11단계 (돌→천계의 무언가). 단계마다 `trait`/`evolutionLine`/`nextHint`.
- 저장 시 직전 누적 → 새 누적 사이에 종 임계치 통과하면 LevelUpSheet 모달이 표시됨.

## AI 채점 (Lambda/Gemini)

로컬 기본값은 `NEXT_PUBLIC_SCORING_MODE=mock` 입니다. 이 경우 사진이나 메모를 입력해도 외부 AI를 호출하지 않고 mock 채점만 사용합니다.

`NEXT_PUBLIC_SCORING_MODE=ai` 로 바꾸면 `/api/score` 또는 `NEXT_PUBLIC_SCORE_API_URL` (POST)를 호출합니다. 정적 배포(`https://virtue.aws.shdkej.com`)는 `NEXT_PUBLIC_SCORE_API_URL=https://score.virtue.aws.shdkej.com/score`로 Lambda를 직접 호출합니다.

`/add`에서는 사진 또는 메모 중 하나가 있어야 채점 버튼이 활성화됩니다. 모바일 사진첩 선택을 막지 않도록 file input은 `capture`를 강제하지 않습니다.

요청:

```json
{
  "imageBase64": "<base64, optional>",
  "mimeType": "image/jpeg|image/png|image/webp|image/heic|image/heif",
  "memo": "선택, 500자 이내",
  "toneMode": "soft|casual"
}
```

사진 없이 메모만 보낼 수도 있습니다.

응답 (200):

```json
{ "source": "ai", "model": "gemini-3-pro-preview", "score": 3, "comment": "...", "tags": ["배려","일상"] }
```

상태 코드:

- `200` — AI 채점 성공.
- `400` — 요청 스키마 불일치.
- `502` — AI 호출 실패 또는 응답 파싱 실패. 클라이언트는 자동 mock 폴백.
- API 호출 실패나 non-200 응답은 클라이언트에서 자동 mock 폴백.

### 환경 변수

`.env.local` (Git에 커밋 X) 또는 운영 환경에 설정:

| 키 | 기본값 | 설명 |
|---|---|---|
| `NEXT_PUBLIC_SCORING_MODE` | `mock` | `mock`이면 외부 AI 호출 없이 mock 채점. `ai`이면 채점 API 호출 후 실패 시 mock 폴백. |
| `NEXT_PUBLIC_SCORE_API_URL` | `/api/score` | 정적 export에서 Lambda 채점 API를 직접 호출할 때 사용. 예: `https://score.virtue.aws.shdkej.com/score`. |
| `SCORE_LAMBDA_URL` | `https://score.virtue.aws.shdkej.com/score` | 동적 Next API route가 프록시할 Lambda URL. |

`.env.example` 참조.

## 인터랙션 디테일

- 덕력 숫자는 `AnimatedNumber`로 카운트업.
- AI 채점 카드는 `animate-virtue-pop` (420ms ease-out-back).
- 환생 진화 시 바텀 시트 + sparkle-rise 키프레임 ✨.
- 토스트는 페이지 어디서나 `showToast(msg)`로 호출 (no external lib).
- 일일 30덕 상한 도달 시 저장 차단 + "오늘은 충분히 쌓았어요. 내일 또 봐요." 토스트.
- 재채점은 한 사이클에 3회까지.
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

## 현재 배포 결정

- 일단 배포: `https://virtue.oracle.shdkej.com`
- 사진/외부 저장소: 사용하지 않음. 현재는 localStorage 중심으로 테스트하고 추후 변경.
- 채점: 일단 mock으로 테스트. Claude Vision은 나중에 켜기.

## 다음 단계

- 사진 영속화 (Supabase Storage / Cloudflare R2) — 현재 사진은 blob URL preview만.
- 서버 측 일일 30덕 캡 검증 (현재는 클라이언트 가드만).
- shadcn/ui base-nova 컴포넌트 도입 (Drawer로 업로드 모달 교체)
- 친구 공유 / 도전 과제 / 푸시 (MVP 이후)

첫 방문 분석은 앱 화면의 별도 동의를 받은 브라우저에서만 `first_session_started`와 최초 저장 성공 시점의 `first_session_activated`를 PostHog에 보냅니다. 가입 정보·메모·사진·점수는 이 두 이벤트에 포함되지 않습니다. ‘나’에서 분석 선택을 바꾸거나 `https://virtue.aws.shdkej.com/?ref=share`를 공유할 수 있습니다. 첫 관측에서 유입 경로를 고정하고, 30분 비활성·24시간 최대 길이로 첫 세션을 닫습니다. 이미 덕행 기록이 있는 브라우저는 새 방문에서 제외합니다.
