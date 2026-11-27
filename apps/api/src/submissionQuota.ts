import { createHash } from "node:crypto";
import { DynamoDBClient, UpdateItemCommand } from "@aws-sdk/client-dynamodb";
import { DAILY_SUBMISSIONS, nextReset, submissionDay } from "../../../shared/submission-quota.js";

const db = new DynamoDBClient({ maxAttempts: 1 });

export async function reserveSubmission(browserId: string, now = Date.now(), client = db) {
  const day = submissionDay(now);
  // A separate opaque key each day keeps daily counts unlinkable in the table.
  const key = createHash("sha256").update(`${day}:${browserId.toLowerCase()}`).digest("hex");
  try {
    const response = await client.send(new UpdateItemCommand({
      TableName: process.env.SUBMISSION_TABLE,
      Key: { id: { S: key } },
      UpdateExpression: "SET expiresAt = :expires ADD #used :one",
      ConditionExpression: "attribute_not_exists(#used) OR #used < :limit",
      ExpressionAttributeNames: { "#used": "used" },
      ExpressionAttributeValues: {
        ":one": { N: "1" },
        ":limit": { N: String(DAILY_SUBMISSIONS) },
        ":expires": { N: String(nextReset(day) / 1000) },
      },
      ReturnValues: "UPDATED_NEW",
    }));
    return { accepted: true, day, used: Number(response.Attributes!.used.N) };
  } catch (error) {
    if (!(error instanceof Error) || error.name !== "ConditionalCheckFailedException") throw error;
    return { accepted: false, day, used: DAILY_SUBMISSIONS };
  }
}
