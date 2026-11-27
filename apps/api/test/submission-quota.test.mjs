import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { CreateTableCommand, DynamoDBClient } from "@aws-sdk/client-dynamodb";
import dynalite from "dynalite";

test("one browser has three atomic submissions per Korean calendar day", async (t) => {
  const dynamo = dynalite({ createTableMs: 0 });
  await new Promise(resolve => dynamo.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise(resolve => dynamo.close(resolve)));

  process.env.AWS_ENDPOINT_URL_DYNAMODB = `http://127.0.0.1:${dynamo.address().port}`;
  process.env.AWS_REGION = "ap-northeast-2";
  process.env.AWS_ACCESS_KEY_ID = "test";
  process.env.AWS_SECRET_ACCESS_KEY = "test";
  process.env.SUBMISSION_TABLE = "test-submissions";
  const client = new DynamoDBClient({});
  await client.send(new CreateTableCommand({
    TableName: process.env.SUBMISSION_TABLE,
    AttributeDefinitions: [{ AttributeName: "id", AttributeType: "S" }],
    KeySchema: [{ AttributeName: "id", KeyType: "HASH" }],
    ProvisionedThroughput: { ReadCapacityUnits: 5, WriteCapacityUnits: 5 },
  }));
  const { reserveSubmission } = await import("../src/submissionQuota.ts");
  const { handler } = await import("../src/handler.ts");
  const browserId = randomUUID();
  const beforeMidnight = Date.parse("2026-11-27T14:59:59.999Z");
  const attempts = await Promise.all(Array.from({ length: 8 }, () => reserveSubmission(browserId, beforeMidnight)));
  assert.deepEqual(attempts.filter(q => q.accepted).map(q => q.used).sort(), [1, 2, 3]);
  assert.equal(attempts.filter(q => !q.accepted).length, 5);
  assert.equal((await reserveSubmission(randomUUID(), beforeMidnight)).used, 1);
  assert.equal((await reserveSubmission(browserId, beforeMidnight + 1)).used, 1);

  const currentBrowser = randomUUID();
  for (let n = 0; n < 3; n++) await reserveSubmission(currentBrowser);
  const send = body => handler({ headers: { origin: "https://virtue.minimalcollector.com" }, body: JSON.stringify(body) });
  const denied = await send({ browserId: currentBrowser, memo: "테스트" });
  assert.equal(denied.statusCode, 429);
  assert.equal(JSON.parse(denied.body).error, "daily_submission_limit");
  assert.equal((await send({ memo: "테스트" })).statusCode, 400);
  assert.equal((await send({ browserId: "invalid", memo: "테스트" })).statusCode, 400);

  process.env.SUBMISSION_TABLE = "missing-table";
  assert.equal((await send({ browserId: randomUUID(), memo: "테스트" })).statusCode, 503);
});
