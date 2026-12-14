"use client";

import { useEffect, useState } from "react";
import { Section, Skeleton, Empty, LiveDot, Notice, Unavailable } from "@/components/ui";
import { computeLiveArrivalEtaSec, formatKstClock, SUBWAY_APPROACH_SEC, SUBWAY_PLATFORM_DWELL_SEC } from "@/lib/subway";
import type { ApiEnvelope, SubwayArrival, SubwayPayload } from "@/lib/types";

function formatEta(item: SubwayArrival, nowMs: number): { text: string; urgent: boolean } {
  const rem = computeLiveArrivalEtaSec(item, nowMs);
  if (rem != null) {
    if (rem <= 6 && rem >= -SUBWAY_PLATFORM_DWELL_SEC) {
      return { text: "의왕 정차", urgent: true };
    }
    if (rem < -SUBWAY_PLATFORM_DWELL_SEC) {
      return { text: "의왕 출발", urgent: false };
    }
    const clock = formatKstClock(nowMs + rem * 1000);
    if (rem <= SUBWAY_APPROACH_SEC + 5) {
      return { text: `의왕 진입 · ${clock} 도착`, urgent: true };
    }
    if (rem < 55) {
      return { text: `곧 도착 · ${clock} 예정`, urgent: true };
    }
    const min = Math.max(1, Math.round(rem / 60));
    const stHint = item.currentStation ? ` (${item.currentStation})` : "";
    return { text: `${min}분 후 · ${clock} 도착${stHint}`, urgent: min <= 3 };
  }
  if (item.arvlMsg) {
    const urgent = /도착|진입|전역/.test(item.arvlMsg);
    return { text: item.arvlMsg, urgent };
  }
  return { text: "정보 없음", urgent: false };
}

function DirectionCol({
  title,
  sub,
  items,
  nowMs,
}: {
  title: string;
  sub: string;
  items: SubwayArrival[];
  nowMs: number;
}) {
  const visibleItems = items.filter((t) => {
    const rem = computeLiveArrivalEtaSec(t, nowMs);
    return rem == null || rem >= -30;
  });

  return (
    <div className="rounded-[var(--radius)] bg-[var(--surface-2)] p-2.5">
      <div className="mb-1.5 flex items-baseline justify-between gap-1">
        <span className="text-[length:var(--text-xs)] font-extrabold text-[var(--info)]">
          {title}
        </span>
        <span className="truncate text-[length:var(--text-2xs)] text-[var(--text-muted)]">
          {sub}
        </span>
      </div>
      {visibleItems.length === 0 ? (
        <p className="py-1 text-[length:var(--text-2xs)] text-[var(--text-faint)]">
          도착 예정 없음
        </p>
      ) : (
        <ul className="space-y-1.5">
          {visibleItems.slice(0, 3).map((t) => {
            const eta = formatEta(t, nowMs);
            const dest = t.trainLineNm.split("-")[0]?.trim() || t.trainLineNm;
            const isExpress = t.trainType.includes("급행") || t.trainType.includes("특급") || t.trainType.includes("ITX");
            return (
              <li
                key={t.id}
                className="rounded-[8px] bg-[var(--surface)] px-2 py-1.5 text-[length:var(--text-xs)]"
              >
                <div className="flex items-center gap-1">
                  {isExpress && (
                    <span className="shrink-0 rounded bg-[var(--danger-soft)] px-1 text-[11px] font-extrabold text-[var(--danger)]">
                      급행
                    </span>
                  )}
                  <span className="min-w-0 flex-1 truncate font-bold">{dest}</span>
                  {t.isLast && (
                    <span className="shrink-0 rounded bg-[var(--warn-soft)] px-1 text-[11px] font-bold text-[var(--warn)]">
                      막차
                    </span>
                  )}
                </div>
                <p
                  className="tnum mt-0.5 truncate text-[length:var(--text-2xs)] font-bold"
                  style={{ color: eta.urgent ? "var(--danger)" : "var(--text-muted)" }}
                >
                  {eta.text}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export default function SubwayPanel({
  res,
  isLoading,
  error,
  onFocusStation,
}: {
  res?: ApiEnvelope<SubwayPayload>;
  isLoading: boolean;
  error?: unknown;
  onFocusStation: (lat: number, lng: number) => void;
}) {
  const d = res?.data;
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 5_000);
    return () => clearInterval(t);
  }, []);
  const activeCount = d?.trains?.length ?? (d ? d.up.length + d.down.length : 0);

  return (
    <Section
      title="1호선 의왕역"
      right={
        <div className="flex items-center gap-2">
          {d && activeCount > 0 && (
            <span className="tnum text-[length:var(--text-2xs)] font-bold text-[var(--text-muted)]">
              구간 {activeCount}편성
            </span>
          )}
          {d && (
            <button
              type="button"
              onClick={() => onFocusStation(d.lat, d.lng)}
              className="rounded-full bg-[var(--surface-2)] px-2 py-0.5 text-[length:var(--text-2xs)] font-bold text-[var(--info)] hover:bg-[var(--surface-3)]"
            >
              역 위치 ↗
            </button>
          )}
          <LiveDot live={!!res?.ok && activeCount > 0} />
        </div>
      }
    >
      {isLoading && !d ? (
        <Skeleton rows={2} />
      ) : !res?.ok ? (
        <Unavailable reason={res?.notice} error={error} />
      ) : !d || (d.up.length === 0 && d.down.length === 0) ? (
        <Empty>지금 의왕역에 도착 예정인 열차가 없습니다.</Empty>
      ) : (
        <div className="space-y-2">
          {res.notice && <Notice>{res.notice}</Notice>}
          <div className="grid grid-cols-2 gap-2">
            <DirectionCol title="▲ 상행" sub="서울·구로" items={d.up} nowMs={nowMs} />
            <DirectionCol title="▼ 하행" sub="수원·천안" items={d.down} nowMs={nowMs} />
          </div>
        </div>
      )}
    </Section>
  );
}
