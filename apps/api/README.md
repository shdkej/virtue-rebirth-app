# virtue-rebirth-lambda

Virtue 웹과 iOS 앱이 호출하는 채점 API. SST v3 + AWS API Gateway v2 + Lambda (`ap-northeast-2`).
**LLM은 Google Gemini** (`gemini-2.5-flash`). API 키는 SST Secret에만 저장.

## 엔드포인트

| 스테이지 | URL |
|----------|-----|
| production | `https://score.virtue.aws.shdkej.com/score` |
| dev        | `https://score-dev.virtue.aws.shdkej.com/score` |

DNS zone: `Z07242312C5BE3VLQW344` (`aws.shdkej.com`).

## 구조

```
sst.config.ts       ApiGatewayV2 + 커스텀 도메인 + Function + Secret
src/handler.ts      Gemini 호출 (이미지+메모 또는 메모-only)
src/scorePrompt.ts  채점 시스템 프롬프트 (API SoT)
```

## 첫 배포

```bash
cd ~/workspace/virtue-rebirth-lambda
pnpm install
pnpm secret:set         # Google AI Studio 키 입력 (https://aistudio.google.com/apikey)

npx sst deploy --stage dev          # → score-dev.virtue.aws.shdkej.com 발급
npx sst deploy --stage production   # → score.virtue.aws.shdkej.com (production)

# 참고: pnpm 10의 [ERR_PNPM_IGNORED_BUILDS] 워닝 때문에
# `pnpm deploy:dev`는 exit 1로 실패할 수 있음. npx 직접 호출 권장.
```

## 개발 (Live Lambda)

```bash
pnpm dev   # 로컬 핸들러 변경이 즉시 클라우드 Lambda에 반영
```

## 호출 예시

```bash
curl -X POST https://score-dev.virtue.aws.shdkej.com/score \
  -H 'content-type: application/json' \
  -d '{
    "browserId": "83bc57a2-01e2-43cc-85f1-5deaed4ca6bb",
    "imageBase64": "<base64>",
    "mimeType": "image/jpeg",
    "memo": "할머니 짐 들어드렸어요",
    "toneMode": "soft"
  }'

# → { "source":"ai", "model":"gemini-2.5-flash", "score":4, "comment":"...", "tags":["배려","일상"] }
```

사진 없이 메모만 보내는 것도 허용한다. 이때는 보수적으로 낮거나 중간 점수를 매긴다.

```bash
curl -X POST https://score.virtue.aws.shdkej.com/score \
  -H 'content-type: application/json' \
  -d '{"browserId":"83bc57a2-01e2-43cc-85f1-5deaed4ca6bb","memo":"아침에 엘리베이터 문을 잡아줬어요","toneMode":"soft"}'
```

## 브라우저 제출 한도

웹은 브라우저에서 생성한 UUID v4를 `browserId`로 전송한다. 채점과 재채점은 합쳐 하루 3회이며 한국 시간 자정에 횟수가 갱신된다. 본문 검증 뒤 DynamoDB 조건부 쓰기로 1회를 예약하고 Gemini를 호출한다. 모델 자체 재시도는 이 1회에 포함된다. 한도에 도달하면 `429 daily_submission_limit`을 반환하고 저장소 오류는 `503 submission_quota_unavailable`로 반환한다. 기존 네이티브 앱은 제출 ID 없이 계속 호출할 수 있다.

`apps/api`에서 `npm test`를 실행하면 로컬 DynamoDB 에뮬레이터로 동시 제출, 브라우저 간 분리, 한국 자정, 초과·오류 응답을 검증한다. 실서비스 자격 증명은 필요하지 않다.

## 보안 노트

- API Gateway 현재 인증 없음. 베타까진 OK. 출시 전 택1:
  - Apple App Attest 토큰 검증 (권장 — iOS 네이티브)
  - API Gateway + API Key + Usage Plan
  - Cloudflare Workers 앞단 + Turnstile
- 운영 CORS에는 공개 웹 `https://virtue.minimalcollector.com`과 기존 AWS·Oracle 웹 주소를 허용한다.
- 기본 남용 방지는 2겹이다: Lambda reserved concurrency 5, API Gateway `$default` stage throttling `rate=2 rps`, `burst=10`.

## 동기화 정책

`src/scorePrompt.ts`가 API 채점 프롬프트의 단일 출처(SoT).

## 모델 변경

`sst.config.ts` 의 `SCORING_MODEL` / `SCORING_MODEL_FALLBACK` 을 바꾸고 재배포. 현재 production 기본값은 `gemini-2.5-flash`, fallback은 `gemini-2.5-flash-lite`.

## 참고

afzma(`~/workspace/afzma`)와 동일 SST/도메인/Gemini 패턴.
