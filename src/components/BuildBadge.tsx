"use client";

import { useEffect, useState } from "react";

/**
 * 화면 맨 아래 가운데의 아주 작은 표시 — 빌드 버전과 그 오른쪽의 방문자 수.
 *
 * 지도를 가리면 안 되므로 글자만, 흐리게, 누르지 못하게 띄운다.
 * 버전을 누르면(길게 보면) 빌드 시각이 툴팁으로 나온다.
 */
type VisitorCount = { today: number; total: number } | null;

const VERSION = process.env.NEXT_PUBLIC_APP_VERSION ?? "0.0.0";
const SHA = process.env.NEXT_PUBLIC_BUILD_SHA ?? "dev";
const BUILT_AT = process.env.NEXT_PUBLIC_BUILT_AT ?? "";
/** 방문자 수 새로 고침 간격 */
const REFRESH_MS = 5 * 60_000;

/** GitHub 의 pushed_at 은 초 단위 숫자로 올 때가 있다 */
function builtLabel(raw: string): string {
  if (!raw) return "";
  const d = /^\d+$/.test(raw) ? new Date(Number(raw) * 1000) : new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleString("ko-KR", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const fmt = (n: number) => n.toLocaleString("ko-KR");

export default function BuildBadge({ className = "" }: { className?: string }) {
  const [count, setCount] = useState<VisitorCount>(null);

  useEffect(() => {
    let alive = true;
    const applyCount = (v: VisitorCount) => {
      if (!alive || !v || typeof v.total !== "number") return;
      setCount((prev) => {
        // 방금 POST 로 받은 더 최신 값이 초기 GET 의 지연 응답으로 되감기지 않게 보호
        if (prev && v.total < prev.total) return prev;
        return v;
      });
    };

    const cached = (window as unknown as Record<string, unknown>).__uiwangVisitCount as
      | VisitorCount
      | undefined;
    if (cached && typeof cached.total === "number") {
      applyCount(cached);
    }

    const onVisitCount = (e: Event) => {
      const detail = (e as CustomEvent<VisitorCount>).detail;
      if (detail && typeof detail.total === "number") {
        // POST 직후 서버가 방금 재집계한 값이므로 무조건 최신으로 반영
        if (alive) setCount(detail);
      }
    };
    window.addEventListener("uiwang:visit-count", onVisitCount);

    const load = () => {
      fetch("/api/visit", { cache: "no-store" })
        .then((r) => (r.ok ? (r.json() as Promise<VisitorCount>) : null))
        .then(applyCount)
        .catch(() => {
          /* 숫자 하나 못 받았다고 화면이 흔들릴 이유는 없다 */
        });
    };
    load();
    const t = window.setInterval(load, REFRESH_MS);
    return () => {
      alive = false;
      window.removeEventListener("uiwang:visit-count", onVisitCount);
      window.clearInterval(t);
    };
  }, []);

  const built = builtLabel(BUILT_AT);

  return (
    <div
      className={`pointer-events-none select-none whitespace-nowrap rounded-[var(--radius-full)] bg-[color-mix(in_srgb,var(--surface)_62%,transparent)] px-2 py-[3px] text-[10px] font-medium leading-none tracking-tight text-[var(--text-muted)] tabular-nums backdrop-blur-sm ${className}`}
    >
      <span
        className="pointer-events-auto cursor-default"
        title={built ? `빌드 ${built} (KST)` : undefined}
      >
        v{VERSION} · {SHA}
      </span>
      {count && (
        <span aria-label={`오늘 방문자 ${count.today}명, 누적 방문자 ${count.total}명`}>
          <span className="mx-1.5 opacity-50">|</span>
          오늘 {fmt(count.today)} · 누적 {fmt(count.total)}
        </span>
      )}
    </div>
  );
}
