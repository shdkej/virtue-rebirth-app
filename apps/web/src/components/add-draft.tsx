"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import posthog from "posthog-js";
import { judgeWithFallback, type IJudgeOutcome } from "@/lib/score-client";
import type { ITone } from "@/lib/judge";
import { SubmissionLimitError } from "@/lib/submission-quota";

type Draft = {
  file: File | null;
  preview: string | null;
  memo: string;
  judging: boolean;
  result: IJudgeOutcome | null;
  rerolls: number;
  notice: string | null;
};

const emptyDraft: Draft = {
  file: null, preview: null, memo: "", judging: false, result: null, rerolls: 0, notice: null,
};

type DraftActions = {
  enter: () => void;
  complete: () => void;
  changeMemo: (memo: string) => void;
  changePhoto: (file: File) => void;
  reset: () => void;
  judge: (tone: ITone, reroll: boolean, remaining: number) => void;
};

const DraftContext = createContext<(Draft & DraftActions) | null>(null);

// The root layout stays mounted during navigation. The draft and its file live
// only in this tab's memory and the promise has one owner even if /add unmounts.
export function AddDraftProvider({ children }: { children: ReactNode }) {
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const currentRequest = useRef<symbol | null>(null);

  useEffect(() => () => {
    if (draft.preview) URL.revokeObjectURL(draft.preview);
  }, [draft.preview]);

  useEffect(() => () => { currentRequest.current = null; }, []);

  const flowActive = useRef(false);
  const enter = useCallback(() => {
    if (flowActive.current) return;
    flowActive.current = true;
    posthog.capture("add_flow_started", {
      scoring_mode: process.env.NEXT_PUBLIC_SCORING_MODE === "ai" ? "ai" : "mock",
    });
  }, []);

  const abandon = useCallback(() => {
    if (!flowActive.current) return;
    flowActive.current = false;
    posthog.capture("add_flow_abandoned", {
      had_photo: !!draft.file, had_memo: !!draft.memo.trim(), had_judgment: !!draft.result,
    });
  }, [draft.file, draft.memo, draft.result]);

  useEffect(() => {
    const leavingDocument = (event: PageTransitionEvent) => {
      if (!event.persisted) abandon();
    };
    window.addEventListener("pagehide", leavingDocument);
    return () => window.removeEventListener("pagehide", leavingDocument);
  }, [abandon]);

  function changeMemo(memo: string) {
    if (currentRequest.current) return;
    enter();
    setDraft(previous => ({ ...previous, memo, result: null, rerolls: 0, notice: null }));
  }

  function changePhoto(file: File) {
    if (currentRequest.current) return;
    enter();
    const preview = URL.createObjectURL(file);
    setDraft(previous => ({ ...previous, file, preview, result: null, rerolls: 0, notice: null }));
  }

  function complete() {
    flowActive.current = false;
    currentRequest.current = null;
    setDraft(emptyDraft);
  }

  function reset() {
    abandon();
    complete();
  }

  async function judge(tone: ITone, reroll: boolean, remaining: number) {
    if (!remaining || currentRequest.current || (!draft.file && !draft.memo.trim())) return;
    enter();
    const request = Symbol();
    currentRequest.current = request;
    const { file, memo } = draft;
    const retryCount = reroll ? draft.rerolls + 1 : 0;
    const startedAt = Date.now();
    setDraft(previous => ({ ...previous, judging: true, rerolls: retryCount, notice: null }));
    if (reroll) {
      posthog.capture("deed_rerolled", { reroll_number: retryCount, rerolls_left: remaining - 1 });
    } else {
      posthog.capture("deed_judge_attempted", {
        has_photo: !!file, has_memo: !!memo.trim(), memo_length: memo.trim().length, tone,
        scoring_mode: process.env.NEXT_PUBLIC_SCORING_MODE === "ai" ? "ai" : "mock",
      });
    }
    try {
      const result = await judgeWithFallback({ file, memo, tone });
      if (currentRequest.current !== request) return;
      const notice = result.fallbackReason ? "AI가 잠깐 졸고 있어요. 임시 판정으로 보여드릴게요." : null;
      setDraft(previous => ({ ...previous, judging: false, result, notice }));
      posthog.capture("deed_judged", {
        score: result.score, source: result.source, fallback_reason: result.fallbackReason ?? null,
        model: result.model ?? null, has_photo: !!file, tone, memo_length: memo.trim().length,
        retry_count: retryCount, duration_ms: Date.now() - startedAt,
      });
    } catch (error) {
      if (currentRequest.current !== request) return;
      const notice = error instanceof SubmissionLimitError
        ? "오늘 채점 3회를 모두 사용했어요. 한국 시간 자정에 다시 채점할 수 있어요."
        : "브라우저에서 제출 횟수를 확인할 수 없어요. 사이트 저장소 설정을 확인해 주세요.";
      setDraft(previous => ({ ...previous, judging: false, notice }));
    } finally {
      if (currentRequest.current === request) currentRequest.current = null;
    }
  }

  return <DraftContext.Provider value={{ ...draft, enter, complete, changeMemo, changePhoto, reset, judge }}>{children}</DraftContext.Provider>;
}

export function useAddDraft() {
  const draft = useContext(DraftContext);
  if (!draft) throw new Error("Missing AddDraftProvider");
  return draft;
}
