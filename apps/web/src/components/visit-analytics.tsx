"use client";

import { useEffect, useState } from "react";

const choiceKey = "virtue.pmfConsent.v2";
type Tracker = { enter: () => Promise<void>; complete: () => Promise<void>; clear: () => void };
declare global {
  interface Window {
    createFirstVisitTracker?: (config: {
      app: string; key?: string; allowed: () => boolean; knownReturning: () => boolean;
    }) => Tracker;
    virtueFirstVisit?: Tracker;
  }
}
function blocked() {
  return navigator.doNotTrack === "1" || (navigator as Navigator & {globalPrivacyControl?: boolean}).globalPrivacyControl === true;
}
function consent() {
  try { return localStorage.getItem(choiceKey); } catch { return null; }
}
function enabled() { return !blocked() && consent() === "yes"; }

export function VisitAnalytics() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!process.env.NEXT_PUBLIC_POSTHOG_KEY) return;
    const init = () => {
      if (window.virtueFirstVisit || !window.createFirstVisitTracker) return;
      // Exclude known returning users at rollout. Never transmit a deed or account identifier.
      let returning = false;
      try { returning = (JSON.parse(localStorage.getItem("virtue.rebirth.v1") || "null")?.deeds?.length || 0) > 0; } catch {}
      window.virtueFirstVisit = window.createFirstVisitTracker({app: "virtue",
        key: process.env.NEXT_PUBLIC_POSTHOG_KEY, allowed: enabled, knownReturning: () => returning});
      if (enabled()) void window.virtueFirstVisit.enter();
    };
    init();
    window.addEventListener("first-visit-ready", init);
    const settings = () => setOpen(true);
    const sync = (event: StorageEvent) => {
      if (event.key !== choiceKey && event.key !== null) return;
      setOpen(!blocked() && consent() === null);
      if (!enabled()) window.virtueFirstVisit?.clear();
    };
    const initialDisplay = requestAnimationFrame(() => setOpen(!blocked() && consent() === null));
    window.addEventListener("virtue:visit-settings", settings);
    window.addEventListener("storage", sync);
    return () => {
      cancelAnimationFrame(initialDisplay);
      window.removeEventListener("first-visit-ready", init);
      window.removeEventListener("virtue:visit-settings", settings);
      window.removeEventListener("storage", sync);
    };
  }, []);

  function save(yes: boolean) {
    try { localStorage.setItem(choiceKey, yes && !blocked() ? "yes" : "no"); } catch { setOpen(false); return; }
    if (enabled()) void window.virtueFirstVisit?.enter();
    else {
      window.virtueFirstVisit?.clear();
      try { localStorage.setItem("virtue.firstVisitConsent.v1", "no"); } catch {}
    }
    setOpen(false);
  }
  if (!open) return null;
  return <section aria-label="이용 분석 설정" className="mx-5 mt-4 rounded-xl border border-border bg-background p-4 text-sm">
    <strong>이용 분석을 허용할까요?</strong>
    <p className="mt-1 text-xs text-muted-foreground">첫 이용과 재이용을 알아보기 위해 익명 브라우저 ID를 30일간 저장하고, 공유 링크 유입과 덕행 저장 시각을 PostHog(미국)로 전송합니다. 메모·사진·점수는 보내지 않아요. 전송된 이벤트는 최대 1년간 보관됩니다. 거부해도 이용할 수 있고, ‘나’에서 철회하면 로컬 ID를 지우고 이후 전송을 중단합니다.</p>
    <div className="mt-3 flex gap-2">
      <button type="button" onClick={() => save(false)} className="rounded-lg border border-border px-3 py-2">허용하지 않기</button>
      <button type="button" disabled={blocked()} onClick={() => save(true)} className="rounded-lg bg-[var(--brand)] px-3 py-2 text-white">분석 허용</button>
    </div>
  </section>;
}
