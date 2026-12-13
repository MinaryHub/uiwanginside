"use client";

import Icon, { LAYER_ICON } from "@/components/Icon";
import {
  DONG_METRIC_META,
  type Dong3DMetric,
  type PublicLayerId,
  type PublicLayerState,
} from "@/lib/map3d";
import type { LayerCounts } from "@/components/LayerControl3D";

export const CORE_FILTER_LAYERS: {
  id: PublicLayerId;
  label: string;
  dot: string;
  hint: string;
}[] = [
  { id: "transit", label: "버스", dot: "#1d4ed8", hint: "실시간 시내·마을·광역 버스 · 정류소 · 1호선" },
  { id: "traffic", label: "교통·CCTV", dot: "#dc2626", hint: "실시간 도로 정체 · 돌발사고 · 경기 CCTV 57대" },
  { id: "medical", label: "의료", dot: "#e11d48", hint: "진료중 병원·약국 · 응급실 병상" },
  { id: "ev", label: "충전", dot: "#16a34a", hint: "전기차 충전소 실시간 가능 기수" },
  { id: "civic", label: "공공", dot: "#7c3aed", hint: "도서관 · 쉼터 · 지역화폐 가맹점" },
];

/**
 * 지도 정보 1-탭 필터 바.
 *
 * - '전체' 상태에서는 모든 핵심 정보가 표시되며, 원하는 항목(예: 버스, 교통·CCTV, 의료)을
 *   한 번 누르면 해당 정보만 즉시 단독 필터링된다.
 * - 필터링된 상태에서 다른 항목을 추가로 눌러 조합할 수 있고, '전체'를 누르거나
 *   마지막 활성 항목을 다시 누르면 전체 보기로 돌아간다.
 */
export default function QuickLayerBar({
  layers,
  onSelectFilter,
  onResetAll,
  dongMetric,
  onChangeDongMetric,
  counts,
  sheetOpen,
}: {
  layers: PublicLayerState;
  onSelectFilter: (id: PublicLayerId) => void;
  onResetAll: () => void;
  dongMetric: Dong3DMetric;
  onChangeDongMetric: (m: Dong3DMetric) => void;
  counts: LayerCounts;
  sheetOpen: boolean;
}) {
  const activeCoreCount = CORE_FILTER_LAYERS.filter((l) => layers[l.id]).length;
  const isAllMode = activeCoreCount === CORE_FILTER_LAYERS.length;

  const countFor = (id: PublicLayerId): number | undefined => {
    if (id === "traffic") return counts.traffic;
    if (id === "transit") return counts.transit;
    if (id === "medical") return counts.medical;
    if (id === "ev") return counts.ev;
    if (id === "civic") return counts.civic;
    return undefined;
  };

  return (
    <div
      className={`pointer-events-none absolute right-2.5 top-[calc(58px+env(safe-area-inset-top,0px))] z-20 flex flex-col gap-1.5 transition-[left] duration-200 sm:right-16 sm:top-[64px] ${
        sheetOpen ? "left-2.5 sm:left-[420px]" : "left-2.5 sm:left-3"
      }`}
    >
      <div
        role="toolbar"
        aria-label="지도 정보 필터"
        className="no-scrollbar scroll-fade-r pointer-events-auto flex items-center gap-1.5 overflow-x-auto py-0.5 pr-4 sm:pr-2"
      >
        <button
          type="button"
          onClick={onResetAll}
          aria-pressed={isAllMode}
          title="의왕시 모든 실시간 정보 함께 보기"
          className={`press flex h-8 shrink-0 items-center gap-1 rounded-[var(--radius-full)] px-3 text-[12px] font-bold transition ${
            isAllMode
              ? "brand-fill border shadow-sm"
              : "glass text-[var(--text-muted)] hover:text-[var(--text)]"
          }`}
        >
          <span>전체</span>
        </button>

        {CORE_FILTER_LAYERS.map((item) => {
          const on = layers[item.id];
          const soloActive = !isAllMode && on;
          const cnt = countFor(item.id);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectFilter(item.id)}
              aria-pressed={soloActive}
              title={
                isAllMode
                  ? `${item.label}만 보기 · ${item.hint}`
                  : on
                    ? `${item.label} 숨기기`
                    : `${item.label} 함께 보기`
              }
              className={`press flex h-8 shrink-0 items-center gap-1.5 rounded-[var(--radius-full)] px-3 text-[12px] font-bold transition ${
                soloActive
                  ? "brand-fill border shadow-sm"
                  : "glass text-[var(--text)] hover:bg-[var(--surface-2)]"
              }`}
            >
              <span
                aria-hidden
                className="flex shrink-0 items-center"
                style={{ color: soloActive ? "currentColor" : item.dot }}
              >
                <Icon name={LAYER_ICON[item.id]} size={13.5} strokeWidth={1.85} />
              </span>
              <span>{item.label}</span>
              {on && cnt != null && cnt > 0 && (
                <span
                  className={`tnum text-[11px] font-semibold ${
                    soloActive ? "opacity-80" : "text-[var(--text-muted)]"
                  }`}
                >
                  {cnt.toLocaleString("ko-KR")}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* 행정동 3D 프리즘이 켜졌을 때만 지표 전환 바 노출 */}
      {layers.dong3d && (
        <div className="glass pointer-events-auto inline-flex w-fit items-center gap-1 rounded-[var(--radius-full)] p-1">
          <span className="px-2 text-[11px] font-bold text-[var(--text-muted)]">동 3D 지표</span>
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
  );
}
