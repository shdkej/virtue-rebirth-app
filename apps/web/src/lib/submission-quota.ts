import { DAILY_SUBMISSIONS, submissionDay, type SubmissionUsage } from "../../../../shared/submission-quota";
export { DAILY_SUBMISSIONS, nextReset, submissionDay } from "../../../../shared/submission-quota";

const STORE = "quota";
export const QUOTA_CHANNEL = "virtue-submission-quota";
export class SubmissionLimitError extends Error {}
type BrowserQuota = SubmissionUsage & { browserId: string };

let database: Promise<IDBDatabase> | undefined;
function openDatabase() {
  if (!database) {
    database = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("virtue-submissions", 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    }).catch((error) => {
      database = undefined;
      throw error;
    });
  }
  return database;
}

export async function readRemaining() {
  const db = await openDatabase();
  return new Promise<number>((resolve, reject) => {
    const request = db.transaction(STORE).objectStore(STORE).get("browser");
    request.onsuccess = () => {
      const state: BrowserQuota | undefined = request.result;
      resolve(DAILY_SUBMISSIONS - (state?.day === submissionDay() ? state.used : 0));
    };
    request.onerror = () => reject(request.error);
  });
}

// IndexedDB serializes read/write transactions across tabs, including first use.
async function updateQuota(observed?: SubmissionUsage): Promise<BrowserQuota> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    const store = tx.objectStore(STORE);
    const request = store.get("browser");
    let state: BrowserQuota;
    let blocked = false;
    request.onsuccess = () => {
      const current: BrowserQuota | undefined = request.result;
      const day = submissionDay();
      const used = current?.day === day ? current.used : 0;
      state = { browserId: current?.browserId ?? crypto.randomUUID(), day, used };
      if (observed) {
        if (observed.day !== day || observed.used <= used) return;
        state.used = Math.min(DAILY_SUBMISSIONS, observed.used);
      } else {
        if (used >= DAILY_SUBMISSIONS) { blocked = true; return; }
        state.used += 1;
      }
      store.put(state, "browser");
    };
    tx.onabort = () => reject(tx.error ?? new Error("quota_storage_unavailable"));
    tx.oncomplete = () => {
      if (blocked) { reject(new SubmissionLimitError()); return; }
      window.dispatchEvent(new Event(QUOTA_CHANNEL));
      if (typeof BroadcastChannel !== "undefined") {
        const channel = new BroadcastChannel(QUOTA_CHANNEL);
        channel.postMessage(null);
        channel.close();
      }
      resolve(state);
    };
  });
}

export const reserveLocalSubmission = () => updateQuota();
export const syncServerUsage = (usage: SubmissionUsage) => updateQuota(usage);
