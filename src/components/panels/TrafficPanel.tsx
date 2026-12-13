"use client";

import { Section, Skeleton, Badge, Empty, LiveDot, Notice, Unavailable, timeAgo } from "@/components/ui";
import { LEVEL_COLOR, LEVEL_LABEL } from "@/lib/traffic";
import type { TrafficPayload, ApiEnvelope, Incident } from "@/lib/types";

type Tone = "danger" | "warn" | "info" | "neutral";

const KIND_META: Record<Incident["kind"], { label: string; tone: Tone }> = {
  accident: { label: "사고", tone: "danger" },
  construction: { label: "공사", tone: "warn" },
  closure: { label: "통제", tone: "danger" },
  weather: { label: "기상", tone: "info" },
  etc: { label: "돌발", tone: "neutral" },
};

const LEVEL_META = {
  congested: { label: LEVEL_LABEL.congested, color: LEVEL_COLOR.congested, soft: "var(--danger-soft)" },
  slow: { label: LEVEL_LABEL.slow, color: LEVEL_COLOR.slow, soft: "var(--warn-soft)" },
  smooth: { label: LEVEL_LABEL.smooth, color: LEVEL_COLOR.smooth, soft: "var(--ok-soft)" },
} as const;

const UIWANG_CORRIDORS = [
  { name: "경수대로 · 고천", lat: 37.3448, lng: 126.9685, spanM: 1200 },
  { name: "봉담과천로 (309)", lat: 37.3622, lng: 126.9825, spanM: 1600 },
  { name: "수도권제1순환 · 학의JC", lat: 37.3818, lng: 127.0012, spanM: 1500 },
  { name: "영동선 · 부곡IC", lat: 37.3238, lng: 126.9575, spanM: 1500 },
] as const;

export default function TrafficPanel({
  res,
  isLoading,
  error,
  onSelectIncident,
  onFocusCorridor,
}: {
  res?: ApiEnvelope<TrafficPayload>;
  isLoading: boolean;
  error?: unknown;
  onSelectIncident: (inc: Incident) => void;
  onFocusCorridor?: (lat: number, lng: number, spanM?: number) => void;
}) {
  const d = res?.data;
  const incidents = d?.incidents ?? [];
  const links = d?.links ?? [];

  const counts = links.reduce(
    (acc, l) => ({ ...acc, [l.level]: (acc[l.level] ?? 0) + 1 }),
    {} as Record<string, number>,
  );
  const hasSlow = (counts.congested ?? 0) + (counts.slow ?? 0) > 0;
  const isLive = (d?.source === "its" || d?.source === "gits") && !!res?.ok;

  return (
    <Section
      title="교통 정체 · 돌발"
      right={<LiveDot live={isLive} stale={!!res?.notice} />}
    >
      {isLoading && !d ? (
        <Skeleton rows={3} />
      ) : !res?.ok ? (
        <Unavailable reason={res?.notice} error={error} />
      ) : (
        <>
          {res.notice && <Notice>{res.notice}</Notice>}

          {/* 실시간 지도 도로 정체 범례 */}
          <div className="mb-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[length:var(--text-xs)] font-extrabold text-[var(--text)]">
                경기도교통정보센터 실시간 소통 지도
              </span>
              <span className="text-[10.5px] font-bold text-[var(--text-muted)]">방향별 표시</span>
            </div>
            <div className="mt-1.5 flex items-center gap-3">
              {(["smooth", "slow", "congested"] as const).map((lv) => (
                <span key={lv} className="inline-flex items-center gap-1.5">
                  <span
                    aria-hidden
                    className="inline-block h-[5px] w-5 rounded-full"
                    style={{ background: LEVEL_META[lv].color }}
                  />
                  <span className="text-[length:var(--text-2xs)] font-bold text-[var(--text)]">
                    {LEVEL_META[lv].label}
                  </span>
                </span>
              ))}
            </div>
          </div>

          {links.length > 0 && (
            <div className="mb-3 flex gap-1.5">
              {(["congested", "slow", "smooth"] as const).map((lv) => (
                <div
                  key={lv}
                  className="flex flex-1 flex-col items-center rounded-[var(--radius)] py-1.5"
                  style={{ background: LEVEL_META[lv].soft }}
                >
                  <span
                    className="tnum text-base font-bold leading-none"
                    style={{ color: LEVEL_META[lv].color }}
                  >
                    {counts[lv] ?? 0}
                  </span>
                  <span className="mt-0.5 text-[length:var(--text-2xs)] font-semibold text-[var(--text-muted)]">
                    {LEVEL_META[lv].label}
                  </span>
                </div>
              ))}
            </div>
          )}

          <h3 className="mb-1.5 text-[length:var(--text-xs)] font-bold text-[var(--text-muted)]">
            실시간 돌발상황
          </h3>
          {incidents.length === 0 ? (
            <Empty>현재 의왕시 범위에 보고된 사고·통제가 없습니다</Empty>
          ) : (
            <ul className="space-y-1.5">
              {incidents.slice(0, 8).map((inc) => {
                const m = KIND_META[inc.kind];
                return (
                  <li key={inc.id}>
                    <button
                      type="button"
                      onClick={() => onSelectIncident(inc)}
                      className="w-full rounded-[var(--radius)] bg-[var(--surface-2)] px-2.5 py-2 text-left transition hover:brightness-95"
                    >
                      <div className="mb-0.5 flex items-center gap-1.5">
                        <Badge tone={m.tone} filled>
                          {m.label}
                        </Badge>
                        <span className="truncate text-[length:var(--text-xs)] font-semibold text-[var(--text-muted)]">
                          {inc.road}
                        </span>
                        <span className="ml-auto shrink-0 text-[length:var(--text-2xs)] text-[var(--text-muted)]">
                          {timeAgo(inc.startedAt)}
                        </span>
                      </div>
                      <p className="line-clamp-2 text-[length:var(--text-xs)] leading-snug">
                        {inc.message}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {onFocusCorridor && (
            <div className="mt-3">
              <h3 className="mb-1.5 text-[length:var(--text-xs)] font-bold text-[var(--text-muted)]">
                주요 정체 구간 바로 보기
              </h3>
              <div className="grid grid-cols-2 gap-1.5">
                {UIWANG_CORRIDORS.map((c) => (
                  <button
                    key={c.name}
                    type="button"
                    onClick={() => onFocusCorridor(c.lat, c.lng, c.spanM)}
                    className="press rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-2 text-left text-[length:var(--text-xs)] font-bold text-[var(--text)] transition hover:border-[var(--ink)]"
                  >
                    {c.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {links.length > 0 && (
            <>
              <h3 className="mb-1.5 mt-3 text-[length:var(--text-xs)] font-bold text-[var(--text-muted)]">
                {hasSlow ? `느린 도로 ${Math.min(6, links.length)}곳` : `주요 도로 소통 ${Math.min(6, links.length)}곳`}
              </h3>
              <ul className="space-y-1">
                {links.slice(0, 6).map((l) => (
                  <li
                    key={l.id}
                    className="flex items-center gap-2 rounded-[var(--radius)] bg-[var(--surface-2)] px-2.5 py-1.5"
                  >
                    <span
                      className="h-1.5 w-1.5 shrink-0 rounded-full"
                      style={{ background: LEVEL_META[l.level].color }}
                    />
                    <span className="flex-1 truncate text-[length:var(--text-xs)]">{l.name}</span>
                    <span
                      className="tnum shrink-0 text-[length:var(--text-xs)] font-bold"
                      style={{ color: LEVEL_META[l.level].color }}
                    >
                      {l.speed}
                      <span className="text-[length:var(--text-2xs)] font-medium">km/h</span>
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </Section>
  );
}
