"use client";

import { useEffect, useRef } from "react";
import Icon, { FILTER_ICON } from "@/components/Icon";
import {
  DONG_METRIC_META,
  MAP_FILTERS,
  type Dong3DMetric,
  type MapFilterId,
} from "@/lib/map3d";

/**
 * 상단 검색창 아래 10개 카테고리 단일 선택 필터 바.
 *
 * 음식점 · 카페 · 병원 · 관공서 · 학교 · 마트 · 도서관 · 대중교통 · 교통상황 · CCTV
 * 규칙: 필터는 항상 하나씩만 작동한다. 다른 필터를 누르면 즉시 교체되고,
 * 현재 활성 필터를 다시 누르면 필터를 해제해 순수 3D 도시 지도를 본다.
 */
export default function QuickLayerBar({
  activeFilter,
  onSelectFilter,
  activeCount,
  loading,
  dong3dOn,
  dongMetric,
  onChangeDongMetric,
  sheetOpen,
}: {
  activeFilter: MapFilterId | null;
  onSelectFilter: (id: MapFilterId) => void;
  activeCount?: number;
  loading?: boolean;
  dong3dOn: boolean;
  dongMetric: Dong3DMetric;
  onChangeDongMetric: (m: Dong3DMetric) => void;
  sheetOpen: boolean;
}) {
  const pillRefs = useRef<Partial<Record<MapFilterId, HTMLButtonElement | null>>>({});

  // 모바일 가로 스크롤에서도 선택된 필터(기본 '대중교통' 등)가 즉시 눈에 띄게 스크롤 정렬한다
  useEffect(() => {
    if (!activeFilter) return;
    const el = pillRefs.current[activeFilter];
    if (el) {
      el.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
    }
  }, [activeFilter]);

  return (
    <div
      className={`pointer-events-none absolute inset-x-0 top-[calc(58px+env(safe-area-inset-top,0px))] z-20 px-2.5 sm:top-[64px] sm:px-3 ${
        sheetOpen ? "sm:left-[412px]" : ""
      }`}
    >
      <div className="flex flex-col gap-1.5">
        <div
          role="radiogroup"
          aria-label="지도 정보 단일 필터"
          className="scroll-fade-r no-scrollbar pointer-events-auto flex items-center gap-1.5 overflow-x-auto pb-1 pr-6 sm:pr-0"
        >
          {MAP_FILTERS.map((f) => {
            const active = activeFilter === f.id;
            const showCount = active && activeCount != null && activeCount > 0;
            return (
              <button
                key={f.id}
                ref={(el) => {
                  pillRefs.current[f.id] = el;
                }}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onSelectFilter(f.id)}
                title={
                  active
                    ? `${f.label} 필터 해제 (순수 3D 지도 보기)`
                    : `${f.label}만 단독으로 표시`
                }
                className={`press flex h-8 shrink-0 items-center gap-1.5 rounded-[var(--radius-full)] px-3 text-[12px] font-bold transition ${
                  active
                    ? "brand-fill border"
                    : "glass text-[var(--text)] hover:border-[var(--brand)]/45 hover:bg-[var(--surface)]"
                }`}
              >
                <span
                  aria-hidden
                  className="flex shrink-0 items-center"
                  style={active ? undefined : { color: f.color }}
                >
                  <Icon name={FILTER_ICON[f.id]} size={13.5} strokeWidth={1.9} />
                </span>
                <span>{f.label}</span>
                {active && loading && !showCount && (
                  <span
                    aria-hidden
                    className="h-1.5 w-1.5 animate-pulse rounded-full bg-current opacity-80"
                  />
                )}
                {showCount && (
                  <span className="tnum rounded-full bg-white/20 px-1.5 py-0.5 text-[10px] font-extrabold leading-none dark:bg-slate-950/25">
                    {activeCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* 행정동 3D 프리즘을 켠 경우에만 지표 전환 바 노출 */}
        {dong3dOn && (
          <div className="pointer-events-auto flex items-center gap-1 self-start rounded-[var(--radius-full)] bg-[var(--glass)]/90 px-2 py-1 shadow-sm backdrop-blur-md">
            <span className="px-1.5 text-[10.5px] font-bold text-[var(--text-faint)]">
              동 지표
            </span>
            {(Object.keys(DONG_METRIC_META) as Dong3DMetric[]).map((m) => {
              const active = dongMetric === m;
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => onChangeDongMetric(m)}
                  className={`press rounded-[var(--radius-full)] px-2.5 py-1 text-[11px] font-bold transition ${
                    active
                      ? "brand-fill"
                      : "text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
                  }`}
                >
                  {DONG_METRIC_META[m].label}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
