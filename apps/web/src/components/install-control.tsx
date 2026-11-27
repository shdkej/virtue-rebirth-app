"use client";

import { useSyncExternalStore } from "react";
import { showToast } from "./toast";

interface InstallPrompt extends Event {
  prompt: () => Promise<void>;
}

declare global {
  interface Window { virtueInstallPrompt?: InstallPrompt }
}

function subscribe(update: () => void) {
  const display = window.matchMedia("(display-mode: standalone)");
  window.addEventListener("virtue:install-prompt", update);
  display.addEventListener("change", update);
  return () => {
    window.removeEventListener("virtue:install-prompt", update);
    display.removeEventListener("change", update);
  };
}

function installMode() {
  const ios = navigator as Navigator & { standalone?: boolean };
  if (window.matchMedia("(display-mode: standalone)").matches || ios.standalone) return "hidden";
  if (window.virtueInstallPrompt) return "prompt";
  if (/iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) return "ios";
  return "hidden";
}

export function InstallControl() {
  const mode = useSyncExternalStore(subscribe, installMode, () => "hidden");
  if (mode === "ios") return (
    <details className="mt-3 text-sm">
      <summary className="cursor-pointer font-medium">홈 화면에 추가</summary>
      <p className="mt-2 text-muted-foreground">Safari에서 공유 버튼을 누르고 ‘홈 화면에 추가’를 선택하세요. ‘웹 앱으로 열기’가 보이면 켠 뒤 ‘추가’를 누르세요.</p>
    </details>
  );
  if (mode !== "prompt") return null;
  const install = async () => {
    const event = window.virtueInstallPrompt;
    if (!event) return;
    window.virtueInstallPrompt = undefined;
    window.dispatchEvent(new Event("virtue:install-prompt"));
    try {
      await event.prompt();
    } catch {
      showToast("설치 창을 열 수 없어요. 브라우저 메뉴에서 앱 설치를 선택해 주세요.");
    }
  };
  return <button type="button" className="mt-3 block text-sm font-medium underline" onClick={install}>앱 설치</button>;
}
