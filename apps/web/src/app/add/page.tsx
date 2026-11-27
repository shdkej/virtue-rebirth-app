"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Camera, ImagePlus, Loader2, RotateCw, Sparkles } from "lucide-react";
import { Card } from "@/components/card";
import { ScorePill } from "@/components/score-pill";
import { TagChip } from "@/components/tag-chip";
import { LevelUpSheet } from "@/components/level-up-sheet";
import { showToast } from "@/components/toast";
import posthog from "posthog-js";
import { useAddDraft } from "@/components/add-draft";
import {
  addDeed,
  useTone,
  useDailyCapEnabled,
  useVirtueStats,
} from "@/lib/store";
import { DAILY_CAP } from "@/lib/mock-data";
import { getRecentlyUnlocked, type ISpecies } from "@/lib/species";

import {
  DAILY_SUBMISSIONS, nextReset, QUOTA_CHANNEL, readRemaining, submissionDay,
} from "@/lib/submission-quota";

// AI vs mock label. In mock mode we don't promise "AI 채점" since the runtime
// returns mock judgements. NEXT_PUBLIC_SCORING_MODE is the same env the
// score-client uses to actually decide.
const IS_AI_MODE = process.env.NEXT_PUBLIC_SCORING_MODE === "ai";
const JUDGE_LABEL = IS_AI_MODE ? "AI 채점" : "임시 판정";
const JUDGE_HEADER = IS_AI_MODE ? "AI가 본 오늘" : "임시 판정 결과";
const IMAGE_ACCEPT = "image/jpeg,image/png,image/webp,image/heic,image/heif";

const AddDeedPage = () => {
  const router = useRouter();
  const [tone] = useTone();
  const [capEnabled] = useDailyCapEnabled();
  const stats = useVirtueStats();

  const { preview, file, memo, judging, result, rerolls, notice, enter, complete, changeMemo, changePhoto, reset, judge } = useAddDraft();
  const [remaining, setRemaining] = useState<number | null>(null);
  const [quotaUnavailable, setQuotaUnavailable] = useState(false);
  const navigationTimer = useRef<number | undefined>(undefined);
  const [saved, setSaved] = useState(false);
  const [unlocked, setUnlocked] = useState<ISpecies | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const savedRef = useRef(false);

  useEffect(enter, [enter]);
  useEffect(() => () => window.clearTimeout(navigationTimer.current), []);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(refresh, nextReset(submissionDay()) - Date.now() + 50);
      void readRemaining().then((value) => {
        if (active) { setRemaining(value); setQuotaUnavailable(false); }
      }).catch(() => {
        if (active) { setRemaining(null); setQuotaUnavailable(true); }
      });
    };
    const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(QUOTA_CHANNEL);
    if (channel) channel.onmessage = refresh;
    refresh();
    window.addEventListener(QUOTA_CHANNEL, refresh);
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      clearTimeout(timer);
      channel?.close();
      window.removeEventListener(QUOTA_CHANNEL, refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  const onPickFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    if (picked) changePhoto(picked);
  };

  const onJudge = () => { if (remaining) judge(tone, false, remaining); };
  const onReroll = () => { if (remaining) judge(tone, true, remaining); };
  const onReset = () => {
    reset();
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const onSave = () => {
    if (!result || judging || savedRef.current) return;

    if (capEnabled && stats.today + result.score > DAILY_CAP) {
      posthog.capture("deed_save_capped", { score: result.score, today_total: stats.today });
      showToast("오늘은 충분히 쌓았어요. 내일 또 봐요.");
      return;
    }

    const prevTotal = stats.total;
    addDeed({
      memo: memo || undefined,
      score: result.score,
      comment: result.comment,
      tags: result.tags,
      photoUrl: preview ?? undefined,
    });
    savedRef.current = true;
    setSaved(true);
    complete();
    const unlock = getRecentlyUnlocked(prevTotal, prevTotal + result.score);

    posthog.capture("deed_saved", {
      score: result.score,
      source: result.source,
      fallback_reason: result.fallbackReason ?? null,
      tags: result.tags,
      tag_count: result.tags.length,
      has_photo: !!preview,
      tone,
      memo_length: memo.trim().length,
      retry_count: rerolls,
      level_up: !!unlock,
      new_species: unlock?.name ?? null,
      total_after: prevTotal + result.score,
    });

    if (unlock) {
      posthog.capture("level_up_viewed", { species: unlock.name, stage: unlock.stage });
      setUnlocked(unlock);
      setSheetOpen(true);
      // We do NOT auto-navigate when sheet is open — user taps 계속.
    } else {
      showToast(`저장됐어요. +${result.score}덕`);
      navigationTimer.current = window.setTimeout(() => {
        router.push("/");
      }, 1400);
    }
  };

  const onSheetClose = () => {
    setSheetOpen(false);
    setUnlocked(null);
    navigationTimer.current = window.setTimeout(() => {
      router.push("/");
    }, 200);
  };

  const rerollsLeft = remaining ?? 0;
  const wouldExceedCap =
    !!result &&
    capEnabled &&
    stats.today + result.score > DAILY_CAP;
  const hasMemo = memo.trim().length > 0;
  const canJudge = !!file || hasMemo;
  const judgeButtonLabel = !canJudge
    ? "사진 또는 메모 필요"
    : file
      ? JUDGE_LABEL
      : IS_AI_MODE
        ? "메모로 AI 채점"
        : JUDGE_LABEL;

  return (
    <div className="flex flex-col gap-4 px-5 pt-6 pb-4">
      <header className="flex items-center gap-2">
        <Link
          href="/"
          aria-label="뒤로"
          className="rounded-full p-1.5 text-muted-foreground hover:bg-muted"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <h1 className="text-base font-semibold">덕 쌓기</h1>
      </header>

      <Card className="overflow-hidden">
        <label
          htmlFor="proof-photo"
          className="relative flex aspect-[4/5] w-full cursor-pointer items-center justify-center bg-muted text-muted-foreground"
        >
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={preview}
              alt="오늘의 한 컷 미리보기"
              className="absolute inset-0 h-full w-full object-cover"
            />
          ) : (
            <div className="flex flex-col items-center gap-2 text-sm">
              <ImagePlus className="h-8 w-8" aria-hidden />
              <span>오늘의 한 컷, 골라주세요</span>
              <span className="text-[11px] text-muted-foreground">카메라 또는 갤러리에서</span>
            </div>
          )}
          <input
            ref={fileInputRef}
            id="proof-photo"
            type="file"
            accept={IMAGE_ACCEPT}
            className="sr-only"
            disabled={judging || saved}
            onChange={onPickFile}
          />
        </label>
      </Card>

      <Card className="px-4 py-3">
        <label htmlFor="memo" className="text-xs text-muted-foreground">
          한 줄 메모 (선택)
        </label>
        <textarea
          id="memo"
          rows={2}
          placeholder="뭐 했어요? 한 줄이면 충분해요."
          value={memo}
          maxLength={120}
          disabled={judging || saved}
          onChange={(e) => changeMemo(e.target.value)}
          className="mt-1 w-full resize-none bg-transparent text-base placeholder:text-muted-foreground focus:outline-none"
        />
        <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
          예: AI가 오늘의 덕행을 정리했어요: 인내 × 3
        </p>
        <div className="mt-1 text-right text-[10px] text-muted-foreground tabular-nums">{memo.length}/120</div>
      </Card>

      {IS_AI_MODE && (
        <p id="score-privacy" className="px-1 text-xs leading-relaxed text-muted-foreground">
          채점하거나 다시 채점하면 입력한 사진·메모와 선택한 말투를 Google Gemini로 보냅니다.
          얼굴·이름·연락처는 빼 주세요.{" "}
          <Link href="/privacy" target="_blank" rel="noopener" className="underline">개인정보 처리방침 (새 창)</Link>
        </p>
      )}
      <p role="status" className="px-1 text-xs leading-relaxed text-muted-foreground">
        {quotaUnavailable
          ? "브라우저에서 제출 횟수를 확인할 수 없어요. 사이트 저장소 사용을 허용해 주세요."
          : `오늘 채점 ${remaining ?? "…"}회 남음 · 채점과 ‘한 번 더’를 합쳐 이 브라우저에서 하루 ${DAILY_SUBMISSIONS}회까지 이용할 수 있어요. 한국 시간 자정에 다시 시작해요.`}
      </p>
      {judging && <p role="status" className="px-1 text-xs text-muted-foreground">채점 중이에요. 다른 화면에 다녀와도 여기서 결과를 확인할 수 있어요.</p>}
      {notice && <p role="status" className="px-1 text-xs text-muted-foreground">{notice}</p>}
      <div className="flex gap-2">
        <button
          type="button"
          disabled={judging || saved || !canJudge || !remaining}
          aria-describedby={IS_AI_MODE ? "score-privacy" : undefined}
          onClick={onJudge}
          className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-[var(--brand)] px-4 py-3.5 text-sm font-semibold text-white shadow-lg shadow-[color-mix(in_oklab,var(--brand),transparent_70%)] transition active:scale-[0.98] disabled:opacity-60"
        >
          {judging ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              보는 중...
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4" aria-hidden />
              {judgeButtonLabel}
            </>
          )}
        </button>
        {(preview || memo) && (
          <button
            type="button"
            onClick={onReset}
            className="flex items-center justify-center rounded-2xl border border-border bg-card px-4 text-muted-foreground"
            disabled={judging}
            aria-label="초기화"
          >
            <RotateCw className="h-4 w-4" />
          </button>
        )}
      </div>

      {result && (
        <Card className="animate-virtue-pop px-5 py-5">
          <div className="flex items-center justify-between">
            <p className="text-xs text-muted-foreground">{JUDGE_HEADER}</p>
            <span
              className="rounded-full px-2 py-0.5 text-[10px]"
              style={
                result.source === "ai"
                  ? {
                      background:
                        "color-mix(in oklab, var(--positive), transparent 80%)",
                      color: "var(--positive)",
                    }
                  : {
                      background: "var(--muted)",
                      color: "var(--muted-foreground)",
                    }
              }
            >
              {result.source === "ai" ? "AI" : "mock"}
            </span>
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span
              className="text-4xl font-bold tabular-nums"
              style={{ color: result.score === 0 ? "var(--negative)" : "var(--ui-amber)" }}
            >
              {result.score >= 0 ? "+" : ""}
              {result.score}
            </span>
            <span className="text-base text-muted-foreground">덕</span>
            <span className="ml-auto">
              <ScorePill score={result.score} size="sm" />
            </span>
          </div>
          <p className="mt-2 text-sm leading-relaxed">{result.comment}</p>
          {result.tags.length > 0 && (
            <ul className="mt-3 flex flex-wrap gap-1.5">
              {result.tags.map((t) => (
                <li key={t}>
                  <TagChip>#{t}</TagChip>
                </li>
              ))}
            </ul>
          )}
          {result.source === "ai" && result.model && (
            <p className="mt-2 text-[10px] text-muted-foreground tabular-nums">
              모델 · {result.model}
            </p>
          )}
          <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
            AI의 관점이에요. 결정은 당신이 해요.
          </p>
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              onClick={onReset}
              className="flex flex-1 items-center justify-center rounded-xl border border-border px-3 py-2 text-xs text-muted-foreground"
            >
              취소
            </button>
            <button
              type="button"
              aria-describedby={IS_AI_MODE ? "score-privacy" : undefined}
              onClick={onReroll}
              disabled={rerollsLeft <= 0 || judging}
              className="flex flex-1 items-center justify-center gap-1 rounded-xl border border-border px-3 py-2 text-xs text-muted-foreground disabled:opacity-40"
              aria-label={
                rerollsLeft > 0
                  ? `한 번 더 · ${rerollsLeft}회 남음`
                  : "한 번 더 (소진)"
              }
            >
              <RotateCw className="h-3.5 w-3.5" aria-hidden />
              <span>한 번 더</span>
              <span className="tabular-nums">· {rerollsLeft}회 남음</span>
            </button>
            <button
              type="button"
              onClick={onSave}
              disabled={wouldExceedCap || judging}
              className="flex flex-1 items-center justify-center rounded-xl bg-[var(--positive)] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
            >
              저장
            </button>
          </div>
          {wouldExceedCap && (
            <p className="mt-2 text-[11px] text-muted-foreground">
              오늘은 충분히 쌓았어요. 내일 또 봐요. (오늘 {stats.today}/{DAILY_CAP}덕)
            </p>
          )}
        </Card>
      )}

      {!result && !preview && (
        <p className="px-1 text-[11px] leading-relaxed text-muted-foreground">
          <Camera className="-mt-0.5 mr-1 inline h-3 w-3" aria-hidden /> 갤러리 사진이나 카메라 촬영본을 고를 수 있어요. 사진 없이 메모만 있어도 AI가 보수적으로 채점합니다.
        </p>
      )}

      <LevelUpSheet open={sheetOpen} onClose={onSheetClose} species={unlocked} />
    </div>
  );
};

export default AddDeedPage;
