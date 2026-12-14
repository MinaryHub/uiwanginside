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
 * 상단 검색창 아래 10개 카테고리 다중 선택 필터 바.
 *
 * 음식점 · 카페 · 병원 · 관공서 · 학교 · 마트 · 도서관 · 대중교통 · 교통상황 · CCTV
 * 원하는 필터를 여러 개 동시에 켜고 끄며 지도 위에서 함께 확인할 수 있다.
 */
export default function QuickLayerBar({
  activeFilters,
  onToggleFilter,
  onClearFilters,
  counts,
  loadingMap,
  dong3dOn,
  dongMetric,
  onChangeDongMetric,
  sheetOpen,
}: {
  activeFilters: MapFilterId[];
  onToggleFilter: (id: MapFilterId) => void;
  onClearFilters?: () => void;
  counts?: Partial<Record<MapFilterId, number>>;
  loadingMap?: Partial<Record<MapFilterId, boolean>>;
  dong3dOn: boolean;
  dongMetric: Dong3DMetric;
  onChangeDongMetric: (m: Dong3DMetric) => void;
  sheetOpen: boolean;
}) {
  const pillRefs = useRef<Partial<Record<MapFilterId, HTMLButtonElement | null>>>({});
  const didInitScroll = useRef(false);

  // 최초 로드 시 기본 활성 필터('대중교통')가 모바일 화면 중앙에 보이도록 1회 정렬한다
  useEffect(() => {
    if (didInitScroll.current || activeFilters.length === 0) return;
    const first = activeFilters[0];
    const el = pillRefs.current[first];
    if (el) {
      didInitScroll.current = true;
      el.scrollIntoView({ inline: "center", block: "nearest", behavior: "instant" });
    }
  }, [activeFilters]);

  const activeSet = new Set(activeFilters);

  return (
    <div
      className={`pointer-events-none absolute inset-x-0 top-[calc(58px+env(safe-area-inset-top,0px))] z-20 px-2.5 sm:top-[64px] sm:px-3 ${
        sheetOpen ? "sm:left-[412px]" : ""
      }`}
    >
      <div className="flex flex-col gap-1.5">
        <div
          role="group"
          aria-label="지도 정보 필터"
          className="scroll-fade-r no-scrollbar pointer-events-auto flex items-center gap-1.5 overflow-x-auto pb-1 pr-6 sm:pr-0"
        >
          {MAP_FILTERS.map((f) => {
            const active = activeSet.has(f.id);
            const cnt = counts?.[f.id];
            const isLoading = Boolean(loadingMap?.[f.id]);
            const showCount = active && cnt != null && cnt > 0;
            return (
              <button
                key={f.id}
                ref={(el) => {
                  pillRefs.current[f.id] = el;
                }}
                type="button"
                aria-pressed={active}
                onClick={() => onToggleFilter(f.id)}
                title={
                  active
                    ? `${f.label} 표시 끄기`
                    : `${f.label} 지도에 함께 표시`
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
                {active && isLoading && !showCount && (
                  <span
                    aria-hidden
                    className="h-1.5 w-1.5 animate-pulse rounded-full bg-current opacity-80"
                  />
                )}
                {showCount && (
                  <span className="tnum rounded-full bg-white/20 px-1.5 py-0.5 text-[10px] font-extrabold leading-none dark:bg-slate-950/25">
                    {cnt}
                  </span>
                )}
              </button>
            );
          })}

          {activeFilters.length >= 2 && onClearFilters && (
            <button
              type="button"
              onClick={onClearFilters}
              title="켜진 필터 모두 끄기"
              className="glass press flex h-8 shrink-0 items-center gap-1 rounded-[var(--radius-full)] px-2.5 text-[11.5px] font-bold text-[var(--text-muted)] hover:text-[var(--text)]"
            >
              <Icon name="close" size={12} />
              <span>해제</span>
            </button>
          )}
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
