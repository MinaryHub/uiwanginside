"use client";

import { useEffect, useState } from "react";
import Icon from "@/components/Icon";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DISMISS_KEY = "uiwang.pwaDismiss.v1";

/**
 * 안드로이드 Chrome 등에서 PWA 설치가 가능할 때만 노출되는 1-탭 설치 안내.
 */
export default function InstallHint() {
  const [promptEvt, setPromptEvt] = useState<BeforeInstallPromptEvent | null>(null);
  const [dismissed, setDismissed] = useState(() => {
    if (typeof window === "undefined") return true;
    try {
      return localStorage.getItem(DISMISS_KEY) === "1";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (dismissed) return;
    const handler = (e: Event) => {
      e.preventDefault();
      setPromptEvt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, [dismissed]);

  if (!promptEvt || dismissed) return null;

  const install = async () => {
    try {
      await promptEvt.prompt();
      await promptEvt.userChoice;
    } finally {
      setPromptEvt(null);
    }
  };

  const dismiss = () => {
    setDismissed(true);
    setPromptEvt(null);
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="mx-4 mb-3 flex items-center gap-2.5 rounded-[var(--radius-lg)] border border-[var(--brand)]/25 bg-[var(--brand-soft)]/70 px-3 py-2 text-[12.5px]">
      <span
        aria-hidden
        className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-[var(--surface)] text-[var(--brand)]"
      >
        <Icon name="download" size={14.5} strokeWidth={2} />
      </span>
      <span className="min-w-0 flex-1 font-bold leading-snug text-[var(--text)]">
        홈 화면에 앱으로 추가해 바로 열기
      </span>
      <button
        type="button"
        onClick={install}
        className="brand-fill press shrink-0 rounded-full border px-3 py-1 text-[11.5px] font-extrabold"
      >
        설치
      </button>
      <button
        type="button"
        onClick={dismiss}
        aria-label="설치 안내 닫기"
        className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface)]"
      >
        <Icon name="close" size={13} />
      </button>
    </div>
  );
}
