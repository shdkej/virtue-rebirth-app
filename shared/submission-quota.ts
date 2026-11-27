export const DAILY_SUBMISSIONS = 3;
const DAY = 86_400_000;
const KST_OFFSET = 9 * 3_600_000;

export function submissionDay(now = Date.now()) {
  return Math.floor((now + KST_OFFSET) / DAY);
}

export function nextReset(day: number) {
  return (day + 1) * DAY - KST_OFFSET;
}

export type SubmissionUsage = { day: number; used: number };
