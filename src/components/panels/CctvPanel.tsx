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
      <p className="mb-2 -mt-1.5 text-[12px] text-[var(--text-muted)]">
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
                aria-pressed={active}
                onClick={() => setFilter(f.id)}
                className={`press rounded-[var(--radius-full)] px-2.5 py-1 text-[11.5px] font-bold ${
                  active ? "seg-pill-active" : "seg-pill"
                }`}
              >
                {f.label} <span className="tnum opacity-80">{count}</span>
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
              <p className="mb-1.5 text-[11.5px] font-bold text-[var(--text-faint)]">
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
                      className={`press inline-flex min-h-[36px] items-center gap-1.5 rounded-[var(--radius)] px-2.5 text-[12.5px] font-semibold ${
                        on ? "seg-pill-active" : "seg-pill text-[var(--text)]"
                      }`}
                    >
                      <Icon
                        name="cctv"
                        size={13.5}
                        className={on ? "shrink-0" : "shrink-0 text-[var(--brand)]"}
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
