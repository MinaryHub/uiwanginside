"use client";

import { useEffect, useRef, useState } from "react";
import Icon, { FILTER_ICON, THEME_PRESET_ICON } from "@/components/Icon";
import {
  DONG_METRIC_META,
  MAP_FILTERS,
  MAP_THEME_PRESETS,
  type Dong3DMetric,
  type MapFilterId,
} from "@/lib/map3d";

function isSameFilterSet(a: MapFilterId[], b: MapFilterId[]): boolean {
  if (a.length !== b.length) return false;
  const setA = new Set(a);
  return b.every((x) => setA.has(x));
}

/**
 * 상단 검색창 아래 단일 슬림 필터 독(Single-Row Slim Filter Dock).
 *
 * - 기존 3~4줄로 쌓이던 테마 프리셋·카테고리 필터·내 동네 캡슐을 단 1줄 레일로 통합해
 *   상단 지도 시야를 40% 이상 확보한다.
 * - 원색 무지개 테두리 남발을 제거하고 통일된 공간형 글래스 칩(.glass-chip / .glass-chip-active)과
 *   아이콘 포인트만으로 절제된 시각 위계를 유지한다.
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
}) {
  const [presetOpen, setPresetOpen] = useState(false);
  const menuWrapRef = useRef<HTMLDivElement | null>(null);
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

  useEffect(() => {
    if (!presetOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (menuWrapRef.current && !menuWrapRef.current.contains(e.target as Node)) {
        setPresetOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPresetOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [presetOpen]);

  const activeSet = new Set(activeFilters);
  const matchedPreset = MAP_THEME_PRESETS.find((p) => isSameFilterSet(activeFilters, p.filters));
  const presetTriggerLabel = matchedPreset
    ? matchedPreset.label
    : activeFilters.length === 0
      ? "꺼짐"
      : `맞춤 ${activeFilters.length}`;
  const presetIconName = matchedPreset
    ? (THEME_PRESET_ICON[matchedPreset.id] ?? "layers")
    : "layers";

  return (
    <div className="pointer-events-none absolute inset-x-0 top-[calc(92px+env(safe-area-inset-top,0px))] z-[35] px-2.5 sm:top-[66px] sm:px-3">
      <div className="flex flex-col gap-1.5">
        {/* 단일 슬림 필터 레일: [테마 피커] + [내 정류소] | [카테고리 필터 칩] + [해제] */}
        <div className="flex items-center gap-1.5">
          {onApplyPreset && (
            <div ref={menuWrapRef} className="pointer-events-auto relative shrink-0">
              <button
                type="button"
                aria-haspopup="dialog"
                aria-expanded={presetOpen}
                onClick={() => setPresetOpen((v) => !v)}
                title="상황별 원클릭 지도 테마 선택"
                className={`press flex h-[32px] items-center gap-1.5 rounded-[var(--radius-full)] px-2.5 text-[12px] font-extrabold transition sm:h-[34px] sm:px-3 ${
                  presetOpen || (matchedPreset && matchedPreset.id !== "default")
                    ? "brand-fill border"
                    : "glass-chip-active text-[var(--text)] hover:border-[var(--brand)]/50"
                }`}
              >
                <Icon
                  name={presetIconName}
                  size={13.5}
                  strokeWidth={2}
                  className={
                    presetOpen || (matchedPreset && matchedPreset.id !== "default")
                      ? ""
                      : "text-[var(--brand)]"
                  }
                />
                <span>테마 · {presetTriggerLabel}</span>
                <Icon
                  name={presetOpen ? "chevronUp" : "chevronDown"}
                  size={12.5}
                  strokeWidth={2.2}
                  className="opacity-75"
                />
              </button>

              {presetOpen && (
                <div
                  role="dialog"
                  aria-label="상황별 테마 프리셋"
                  className="glass-elevated pop-in absolute left-0 top-[calc(100%+6px)] z-40 w-[min(288px,calc(100vw-20px))] overflow-hidden rounded-[var(--radius-lg)] p-2"
                >
                  <div className="mb-1 flex items-center justify-between px-2 py-1">
                    <span className="text-[11px] font-extrabold text-[var(--text-muted)]">
                      상황별 지도 테마
                    </span>
                    {activeFilters.length > 0 && onClearFilters && (
                      <button
                        type="button"
                        onClick={() => {
                          onClearFilters();
                          setPresetOpen(false);
                        }}
                        className="press inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
                      >
                        <Icon name="close" size={11} />
                        <span>모두 끄기</span>
                      </button>
                    )}
                  </div>

                  <div className="space-y-0.5">
                    {MAP_THEME_PRESETS.map((preset) => {
                      const matched = matchedPreset?.id === preset.id;
                      const icon = THEME_PRESET_ICON[preset.id] ?? "layers";
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          aria-pressed={matched}
                          onClick={() => {
                            onApplyPreset(preset.filters);
                            setPresetOpen(false);
                          }}
                          className={`press flex w-full items-start gap-2.5 rounded-[var(--radius)] px-2.5 py-2 text-left transition ${
                            matched
                              ? "bg-[var(--brand-soft)]/80 text-[var(--text)]"
                              : "hover:bg-[var(--surface-2)]/80"
                          }`}
                        >
                          <span
                            className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg ${
                              matched
                                ? "brand-fill"
                                : "bg-[var(--surface-2)] text-[var(--brand)]"
                            }`}
                          >
                            <Icon name={icon} size={14} strokeWidth={2} />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center justify-between gap-2">
                              <span className="text-[12.5px] font-extrabold text-[var(--text)]">
                                {preset.label}
                              </span>
                              {matched && (
                                <Icon
                                  name="check"
                                  size={13.5}
                                  strokeWidth={2.4}
                                  className="shrink-0 text-[var(--brand)]"
                                />
                              )}
                            </span>
                            <span className="mt-0.5 block line-clamp-1 text-[11px] text-[var(--text-muted)]">
                              {preset.desc}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 가로 스크롤 개별 카테고리 필터 레일 */}
          <div
            role="group"
            aria-label="지도 정보 필터"
            className="scroll-fade-r no-scrollbar pointer-events-auto flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto py-0.5 pr-6 sm:pr-0"
          >
            {savedStopsCount > 0 && onOpenSavedStops && (
              <button
                type="button"
                onClick={onOpenSavedStops}
                title="즐겨찾기한 내 버스 정류소 도착정보 보기"
                className="glass-chip-active press flex h-[32px] shrink-0 items-center gap-1.5 rounded-[var(--radius-full)] px-2.5 text-[12px] font-extrabold text-[var(--text)] sm:h-[34px]"
              >
                <Icon
                  name="star"
                  size={12.5}
                  filled
                  className="text-amber-500 dark:text-amber-400"
                />
                <span>내 정류소</span>
                <span className="tnum rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-extrabold leading-none text-amber-700 dark:text-amber-300">
                  {savedStopsCount}
                </span>
              </button>
            )}

            <span
              aria-hidden
              className="mx-0.5 h-3.5 w-px shrink-0 bg-[var(--border-strong)]/40"
            />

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
                      : undefined
                  }
                  className={`press flex h-[32px] shrink-0 items-center gap-1.5 rounded-[var(--radius-full)] px-2.5 text-[12px] font-bold transition sm:h-[34px] sm:px-3 ${
                    isSolo
                      ? "border shadow-md"
                      : active
                        ? "glass-chip-active text-[var(--text)]"
                        : "glass-chip text-[var(--text-muted)] hover:border-[var(--brand)]/35 hover:text-[var(--text)]"
                  }`}
                >
                  <span
                    aria-hidden
                    className={`flex shrink-0 items-center transition-opacity ${
                      active ? "opacity-100" : "opacity-60"
                    }`}
                    style={isSolo ? { color: "#ffffff" } : { color: f.color }}
                  >
                    <Icon name={FILTER_ICON[f.id]} size={13.5} strokeWidth={1.9} />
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
                      className="h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--brand)] opacity-80"
                    />
                  )}
                  {showCount && (
                    <span
                      className={`tnum rounded-full px-1.5 py-0.5 text-[10px] font-extrabold leading-none ${
                        isSolo
                          ? "bg-white/22 text-white"
                          : "bg-[var(--surface-2)] text-[var(--text-muted)] dark:bg-white/10 dark:text-slate-300"
                      }`}
                    >
                      {cnt}
                    </span>
                  )}
                </button>
              );
            })}

            {activeFilters.length > 0 && onClearFilters && (
              <button
                type="button"
                onClick={onClearFilters}
                title="켜진 지도 필터 모두 끄기"
                className="glass-chip press flex h-[32px] shrink-0 items-center gap-1 rounded-[var(--radius-full)] px-2.5 text-[11.5px] font-bold text-[var(--text-muted)] hover:text-[var(--text)] sm:h-[34px]"
              >
                <Icon name="close" size={11} />
                <span>해제</span>
              </button>
            )}
          </div>
        </div>

        {/* 행정동 3D 프리즘을 켠 경우에만 지표 전환 바 노출 */}
        {dong3dOn && (
          <div className="glass-chip-active pointer-events-auto flex items-center gap-1 self-start rounded-[var(--radius-full)] px-2 py-1">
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
