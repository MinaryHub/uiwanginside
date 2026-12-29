"use client";

import { useEffect, useRef } from "react";
import Icon, { FILTER_ICON } from "@/components/Icon";
import {
  DONG_METRIC_META,
  MAP_FILTERS,
  MAP_THEME_PRESETS,
  type Dong3DMetric,
  type MapFilterId,
} from "@/lib/map3d";

const QUICK_DONGS: { full: string; short: string }[] = [
  { full: "고천동", short: "고천" },
  { full: "부곡동", short: "부곡" },
  { full: "오전동", short: "오전" },
  { full: "내손1동", short: "내손1" },
  { full: "내손2동", short: "내손2" },
  { full: "청계동", short: "청계" },
];

function isSameFilterSet(a: MapFilterId[], b: MapFilterId[]): boolean {
  if (a.length !== b.length) return false;
  const setA = new Set(a);
  return b.every((x) => setA.has(x));
}

/**
 * 상단 검색창 아래 상황별 테마 프리셋 + 카테고리 컬러 구분 다중 필터 바.
 *
 * - 13개 이상의 활성 필터가 모두 동일한 파란색으로 칠해져 생기던 시각 피로를 없애고,
 *   활성 필터는 선명한 표면 + 카테고리 고유 컬러 테두리·배지로, 비활성 필터는 차분한 반투명으로 구분한다.
 * - 상황별 원클릭 테마(기본 · 출퇴근 · 의료/안전 · 육아/교육 · 주말/여가 · 전입/개발)와
 *   더블클릭 '단독 포커스(이것만 보기)' 및 스크롤 없이 바로 누르는 '해제' 버튼을 제공한다.
 */
export default function QuickLayerBar({
  activeFilters,
  onToggleFilter,
  onSoloFilter,
  onApplyPreset,
  onClearFilters,
  counts,
  loadingMap,
  dong3dOn,
  dongMetric,
  onChangeDongMetric,
  savedStopsCount = 0,
  onOpenSavedStops,
  showHomeDongPrompt = false,
  onPickHomeDong,
  onDismissHomeDongPrompt,
}: {
  activeFilters: MapFilterId[];
  onToggleFilter: (id: MapFilterId) => void;
  onSoloFilter?: (id: MapFilterId) => void;
  onApplyPreset?: (filters: MapFilterId[]) => void;
  onClearFilters?: () => void;
  counts?: Partial<Record<MapFilterId, number>>;
  loadingMap?: Partial<Record<MapFilterId, boolean>>;
  dong3dOn: boolean;
  dongMetric: Dong3DMetric;
  onChangeDongMetric: (m: Dong3DMetric) => void;
  savedStopsCount?: number;
  onOpenSavedStops?: () => void;
  showHomeDongPrompt?: boolean;
  onPickHomeDong?: (dongName: string) => void;
  onDismissHomeDongPrompt?: () => void;
}) {
  const pillRefs = useRef<Partial<Record<MapFilterId, HTMLButtonElement | null>>>({});
  const didInitScroll = useRef(false);

  useEffect(() => {
    if (didInitScroll.current) return;
    didInitScroll.current = true;
    if (activeFilters.length !== 1) return;
    const first = activeFilters[0];
    const el = pillRefs.current[first];
    if (el) {
      el.scrollIntoView({ inline: "center", block: "nearest", behavior: "instant" });
    }
  }, [activeFilters]);

  const activeSet = new Set(activeFilters);

  return (
    <div className="pointer-events-none absolute inset-x-0 top-[calc(94px+env(safe-area-inset-top,0px))] z-20 px-2.5 sm:top-[64px] sm:px-3">
      <div className="flex flex-col gap-1">
        {/* 1행: 상황별 원클릭 테마 프리셋 + 내 정류소 + 즉시 해제 */}
        {onApplyPreset && (
          <div
            role="group"
            aria-label="상황별 테마 프리셋"
            className="scroll-fade-r no-scrollbar pointer-events-auto flex items-center gap-1 overflow-x-auto pb-0.5 pr-6 sm:pr-0"
          >
            {savedStopsCount > 0 && onOpenSavedStops && (
              <button
                type="button"
                onClick={onOpenSavedStops}
                title="즐겨찾기한 내 버스 정류소 도착정보 보기"
                className="press flex h-7 shrink-0 items-center gap-1 rounded-[var(--radius-full)] border border-amber-400/60 bg-amber-400/18 px-2.5 text-[11.5px] font-extrabold text-[var(--text)] shadow-xs backdrop-blur-md hover:bg-amber-400/28"
              >
                <span aria-hidden className="text-amber-500">★</span>
                <span>내 정류소</span>
                <span className="tnum text-[10.5px] text-amber-700 dark:text-amber-300">
                  {savedStopsCount}
                </span>
              </button>
            )}

            {MAP_THEME_PRESETS.map((preset) => {
              const matched = isSameFilterSet(activeFilters, preset.filters);
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={matched}
                  onClick={() => onApplyPreset(preset.filters)}
                  title={preset.desc}
                  className={`press flex h-7 shrink-0 items-center gap-1 rounded-[var(--radius-full)] px-2.5 text-[11.5px] font-extrabold transition ${
                    matched
                      ? "brand-fill border"
                      : "glass text-[var(--text)] hover:border-[var(--brand)]/45 hover:bg-[var(--surface)]"
                  }`}
                >
                  <span aria-hidden className="text-[12px] leading-none">
                    {preset.emoji}
                  </span>
                  <span>{preset.label}</span>
                </button>
              );
            })}

            {activeFilters.length > 0 && onClearFilters && (
              <button
                type="button"
                onClick={onClearFilters}
                title="켜진 지도 필터 모두 끄기"
                className="glass press flex h-7 shrink-0 items-center gap-1 rounded-[var(--radius-full)] px-2.5 text-[11px] font-bold text-[var(--text-muted)] hover:text-[var(--text)]"
              >
                <Icon name="close" size={11} />
                <span>해제</span>
              </button>
            )}
          </div>
        )}

        {/* 2행: 개별 카테고리 필터 (컬러 포인트 구분 · 더블클릭 단독 보기) */}
        <div
          role="group"
          aria-label="지도 정보 필터"
          className="scroll-fade-r no-scrollbar pointer-events-auto flex items-center gap-1.5 overflow-x-auto pb-0.5 pr-6 sm:pr-0"
        >
          {MAP_FILTERS.map((f) => {
            const active = activeSet.has(f.id);
            const isSolo = active && activeFilters.length === 1;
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
                onDoubleClick={(e) => {
                  e.preventDefault();
                  onSoloFilter?.(f.id);
                }}
                title={
                  isSolo
                    ? `${f.label} 단독 표시 중 (더블클릭하면 기본 필터로 복귀)`
                    : active
                      ? `${f.label} 끄기 (더블클릭: 이것만 단독 보기)`
                      : `${f.label} 켜기 (더블클릭: 이것만 단독 보기)`
                }
                style={
                  isSolo
                    ? {
                        background: f.color,
                        color: "#ffffff",
                        borderColor: f.color,
                      }
                    : active
                      ? {
                          borderColor: f.color,
                        }
                      : undefined
                }
                className={`press flex h-[30px] shrink-0 items-center gap-1.5 rounded-[var(--radius-full)] px-2.5 text-[12px] font-bold transition sm:h-8 sm:px-3 ${
                  isSolo
                    ? "border shadow-md"
                    : active
                      ? "border-[1.5px] bg-[var(--surface)]/95 text-[var(--text)] shadow-sm backdrop-blur-md"
                      : "border border-[var(--border)]/80 bg-[var(--glass)]/72 text-[var(--text-muted)] backdrop-blur-md hover:border-[var(--brand)]/40 hover:bg-[var(--surface)] hover:text-[var(--text)]"
                }`}
              >
                <span
                  aria-hidden
                  className="flex shrink-0 items-center"
                  style={isSolo ? { color: "#ffffff" } : { color: f.color }}
                >
                  <Icon name={FILTER_ICON[f.id]} size={13.5} strokeWidth={2} />
                </span>
                <span>{f.label}</span>
                {isSolo && (
                  <span className="rounded-full bg-white/25 px-1.5 py-0.5 text-[9.5px] font-extrabold leading-none">
                    단독
                  </span>
                )}
                {active && isLoading && !showCount && (
                  <span
                    aria-hidden
                    className="h-1.5 w-1.5 animate-pulse rounded-full bg-current opacity-80"
                  />
                )}
                {showCount && (
                  <span
                    style={
                      isSolo
                        ? undefined
                        : {
                            background: `${f.color}1f`,
                            color: f.color,
                          }
                    }
                    className={`tnum rounded-full px-1.5 py-0.5 text-[10px] font-extrabold leading-none ${
                      isSolo ? "bg-white/22 text-white" : ""
                    }`}
                  >
                    {cnt}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* 3행(선택): 첫 방문자용 1-탭 '내 동네' 설정 바 */}
        {showHomeDongPrompt && onPickHomeDong && (
          <div className="no-scrollbar pointer-events-auto flex max-w-full items-center gap-1 self-start overflow-x-auto rounded-[var(--radius-full)] border border-[var(--brand)]/30 bg-[var(--surface)]/92 px-2.5 py-1 shadow-sm backdrop-blur-md">
            <span className="shrink-0 text-[11px] font-extrabold text-[var(--brand)]">
              📍 내 동네:
            </span>
            {QUICK_DONGS.map((d) => (
              <button
                key={d.full}
                type="button"
                onClick={() => onPickHomeDong(d.full)}
                className="press shrink-0 rounded-full bg-[var(--surface-2)] px-2 py-0.5 text-[11px] font-bold text-[var(--text)] hover:bg-[var(--brand-soft)] hover:text-[var(--brand)]"
              >
                {d.short}
              </button>
            ))}
            {onDismissHomeDongPrompt && (
              <button
                type="button"
                onClick={onDismissHomeDongPrompt}
                aria-label="내 동네 설정 닫기"
                className="ml-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full text-[var(--text-faint)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
              >
                <Icon name="close" size={11} />
              </button>
            )}
          </div>
        )}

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
