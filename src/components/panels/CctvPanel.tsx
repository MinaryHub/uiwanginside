"use client";

import { useMemo, useState } from "react";
import Icon from "@/components/Icon";
import { Section, Skeleton, Empty, Unavailable } from "@/components/ui";
import type { ApiEnvelope } from "@/lib/types";
import type { Cctv, CctvPayload } from "@/lib/cctvTypes";

type CctvFilter = "all" | "city" | "expressway" | "highway";

const FILTERS: { id: CctvFilter; label: string }[] = [
  { id: "all", label: "전체" },
  { id: "city", label: "시내 교차로" },
  { id: "expressway", label: "봉담과천로" },
  { id: "highway", label: "고속도로" },
];

/**
 * 의왕시 실시간 도로 CCTV 목록 (경기도교통정보센터 기본 연동).
 */
export default function CctvPanel({
  res,
  isLoading,
  error,
  activeCctvId,
  onSelect,
}: {
  res?: ApiEnvelope<CctvPayload>;
  isLoading: boolean;
  error?: unknown;
  activeCctvId?: string | null;
  onSelect: (c: Cctv) => void;
}) {
  const [filter, setFilter] = useState<CctvFilter>("city");
  const allCams = useMemo(() => res?.data.cameras ?? [], [res]);

  const byRoad = useMemo(() => {
    const filtered =
      filter === "all" ? allCams : allCams.filter((c) => (c.category ?? "highway") === filter);
    const m = new Map<string, Cctv[]>();
    for (const c of filtered) {
      const k = c.road || "기타";
      const list = m.get(k);
      if (list) list.push(c);
      else m.set(k, [c]);
    }
    return [...m.entries()];
  }, [allCams, filter]);

  return (
    <Section title={`경기 실시간 CCTV ${allCams.length > 0 ? `${allCams.length}대` : ""}`}>
      <p className="mb-2 -mt-1.5 text-[length:var(--text-2xs)] text-[var(--text-muted)]">
        경기도교통정보센터 기본 연동 · 누르면 실시간 도로 영상이 바로 재생됩니다
      </p>

      {allCams.length > 0 && (
        <div className="mb-2.5 flex flex-wrap gap-1">
          {FILTERS.map((f) => {
            const active = filter === f.id;
            const count =
              f.id === "all"
                ? allCams.length
                : allCams.filter((c) => (c.category ?? "highway") === f.id).length;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`press rounded-[var(--radius-full)] border px-2.5 py-1 text-[11px] font-bold transition ${
                  active
                    ? "border-[var(--ink)] bg-[var(--ink)] text-[var(--surface)]"
                    : "border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-muted)] hover:border-[var(--brand)] hover:text-[var(--text)]"
                }`}
              >
                {f.label} {count}
              </button>
            );
          })}
        </div>
      )}

      {isLoading && !res ? (
        <Skeleton rows={3} />
      ) : !res?.ok ? (
        <Unavailable reason={res?.notice} error={error} />
      ) : byRoad.length === 0 ? (
        <Empty>표시할 카메라가 없습니다.</Empty>
      ) : (
        <div className="space-y-3">
          {byRoad.map(([road, cams]) => (
            <div key={road}>
              <p className="mb-1 text-[length:var(--text-2xs)] font-bold text-[var(--text-faint)]">
                {road} ({cams.length})
              </p>
              <div className="flex flex-wrap gap-1.5">
                {cams.map((c) => {
                  const on = activeCctvId === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => onSelect(c)}
                      className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-[var(--radius)] border-2 px-2.5 text-[length:var(--text-xs)] font-semibold transition ${
                        on
                          ? "border-[var(--ink)] shadow-[var(--shadow-sm)]"
                          : "border-[var(--border)] hover:border-[var(--brand)] hover:text-[var(--brand)]"
                      }`}
                      style={on ? { background: "var(--brand-2)", color: "var(--ink)" } : undefined}
                    >
                      <Icon
                        name="cctv"
                        size={14}
                        className="shrink-0 text-sky-600 dark:text-sky-400"
                      />
                      <span>{c.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </Section>
  );
}
