"use client";

import { useEffect, useState } from "react";
import Icon from "@/components/Icon";
import { copyText, shareLocation, type SharePayload } from "@/lib/share";

/**
 * 상세 카드용 1-탭 주소 복사 · 공유 버튼.
 *
 * - variant="header": 카드 헤더 우측에 들어가 세로 높이를 전혀 늘리지 않는 컴팩트 아이콘 버튼
 * - variant="inline": 본문 하단 인라인 알약 버튼
 */
export default function CardActions({
  copyAddress,
  share,
  variant = "inline",
}: {
  copyAddress?: string;
  share?: SharePayload;
  variant?: "inline" | "header";
}) {
  const [copyState, setCopyState] = useState<"idle" | "done">("idle");
  const [shareState, setShareState] = useState<"idle" | "copied">("idle");

  useEffect(() => {
    if (copyState !== "done") return;
    const t = setTimeout(() => setCopyState("idle"), 1800);
    return () => clearTimeout(t);
  }, [copyState]);

  useEffect(() => {
    if (shareState !== "copied") return;
    const t = setTimeout(() => setShareState("idle"), 1800);
    return () => clearTimeout(t);
  }, [shareState]);

  if (!copyAddress && !share) return null;

  if (variant === "header") {
    return (
      <div className="flex shrink-0 items-center gap-0.5">
        {copyAddress && (
          <button
            type="button"
            onClick={async () => {
              if (await copyText(copyAddress)) setCopyState("done");
            }}
            aria-label={copyState === "done" ? "주소 복사됨" : "주소 복사"}
            title={copyState === "done" ? "주소 복사됨" : "주소 복사"}
            className={`press grid h-9 w-9 place-items-center rounded-[var(--radius-full)] transition ${
              copyState === "done"
                ? "bg-[var(--ok-soft)] text-[var(--ok)]"
                : "text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
            }`}
          >
            <Icon name={copyState === "done" ? "check" : "copy"} size={15.5} strokeWidth={2} />
          </button>
        )}
        {share && (
          <button
            type="button"
            onClick={async () => {
              const res = await shareLocation(share);
              if (res === "copied") setShareState("copied");
            }}
            aria-label={shareState === "copied" ? "링크 복사됨" : "위치 공유"}
            title={shareState === "copied" ? "링크 복사됨" : "위치 공유"}
            className={`press grid h-9 w-9 place-items-center rounded-[var(--radius-full)] transition ${
              shareState === "copied"
                ? "bg-[var(--ok-soft)] text-[var(--ok)]"
                : "text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
            }`}
          >
            <Icon name={shareState === "copied" ? "check" : "share"} size={15.5} strokeWidth={2} />
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="mt-2.5 flex flex-wrap gap-1.5">
      {copyAddress && (
        <button
          type="button"
          onClick={async () => {
            if (await copyText(copyAddress)) setCopyState("done");
          }}
          className="press inline-flex min-h-[36px] items-center gap-1.5 rounded-[var(--radius-full)] border border-[var(--border)] bg-[var(--surface-2)] px-3 text-[12px] font-bold text-[var(--text)] hover:border-[var(--brand)]/45"
        >
          <Icon
            name={copyState === "done" ? "check" : "copy"}
            size={13.5}
            className={copyState === "done" ? "text-[var(--ok)]" : "text-[var(--text-muted)]"}
          />
          <span>{copyState === "done" ? "주소 복사됨" : "주소 복사"}</span>
        </button>
      )}
      {share && (
        <button
          type="button"
          onClick={async () => {
            const res = await shareLocation(share);
            if (res === "copied") setShareState("copied");
          }}
          className="press inline-flex min-h-[36px] items-center gap-1.5 rounded-[var(--radius-full)] border border-[var(--border)] bg-[var(--surface-2)] px-3 text-[12px] font-bold text-[var(--text)] hover:border-[var(--brand)]/45"
        >
          <Icon
            name={shareState === "copied" ? "check" : "share"}
            size={13.5}
            className={shareState === "copied" ? "text-[var(--ok)]" : "text-[var(--text-muted)]"}
          />
          <span>{shareState === "copied" ? "링크 복사됨" : "위치 공유"}</span>
        </button>
      )}
    </div>
  );
}
