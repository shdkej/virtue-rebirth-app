// eslint-disable-next-line @typescript-eslint/triple-slash-reference
/// <reference path="./.sst/platform/config.d.ts" />

export default $config({
  app(input) {
    return {
      name: "virtue-rebirth",
      removal: input?.stage === "production" ? "retain" : "remove",
      protect: ["production"].includes(input?.stage ?? ""),
      home: "aws",
      providers: { aws: { region: "ap-northeast-2" } },
    };
  },
  async run() {
    const geminiKey = new sst.Secret("GEMINI_API_KEY");

    const submissionQuota = new sst.aws.Dynamo("BrowserSubmissionQuota", {
      fields: { id: "string" },
      primaryIndex: { hashKey: "id" },
      ttl: "expiresAt",
      transform: { table: { pointInTimeRecovery: { enabled: false } } },
    });

    const domainName =
      $app.stage === "production"
        ? "score.virtue.aws.shdkej.com"
        : `score-${$app.stage}.virtue.aws.shdkej.com`;
    const allowedOrigins =
      $app.stage === "production"
        ? ["https://virtue.minimalcollector.com", "https://virtue.aws.shdkej.com", "https://virtue.oracle.shdkej.com"]
        : ["https://virtue.aws.shdkej.com", "http://localhost:3000", "http://localhost:3001"];

    const api = new sst.aws.ApiGatewayV2("ScoreApi", {
      transform: {
        route: {
          // Resolve table outputs after SST builds the route function during previews.
          handler(args) {
            if (args.handler !== "src/handler.handler") return;
            args.permissions = [{ actions: ["dynamodb:UpdateItem"], resources: [submissionQuota.arn] }];
            args.environment = {
              SUBMISSION_TABLE: submissionQuota.name,
              SCORING_MODEL: "gemini-2.5-flash",
              SCORING_MODEL_FALLBACK: "gemini-2.5-flash-lite",
            };
          },
        },
      },
      domain: {
        name: domainName,
        dns: sst.aws.dns({ zone: "Z07242312C5BE3VLQW344" }),
      },
      cors: {
        allowOrigins: allowedOrigins,
        allowMethods: ["POST", "OPTIONS"],
        allowHeaders: ["content-type"],
      },
    });

    // 동시 Gemini 호출 상한 (= AI 호출량 1차 제어).
    // API Gateway stage throttling은 배포 후 CLI로 2 rps / burst 10을 적용한다.
    // RPM/TPM 정밀 제어가 필요해지면 핸들러에 Redis 토큰버킷 게이트를 추가한다.
    const SCORE_MAX_CONCURRENCY = 5;

    api.route("POST /score", {
      handler: "src/handler.handler",
      runtime: "nodejs20.x",
      timeout: "30 seconds",
      memory: "512 MB",
      concurrency: { reserved: SCORE_MAX_CONCURRENCY },
      link: [geminiKey],
    });

    return {
      scoreUrl: $interpolate`https://${domainName}/score`,
    };
  },
});
