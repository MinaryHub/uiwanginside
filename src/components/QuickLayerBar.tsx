"use client";

import Icon, { LAYER_ICON } from "@/components/Icon";
import {
  DONG_METRIC_META,
  PUBLIC_LAYERS,
  type Dong3DMetric,
  type PublicLayerId,
  type PublicLayerState,
} from "@/lib/map3d";
import type { LayerCounts } from "@/components/LayerControl3D";

const CORE_LAYER_IDS: PublicLayerId[] = ["transit", "traffic", "medical", "ev", "civic"];

/**
 * 검색창 바로 아래의 최소화된 5개 실시간 지도 필터 바.
 *
 * 기본으로 5개 핵심 레이어가 모두 켜져 있으며, 클릭 한 번으로 원하는 정보만
 * 빠르게 켜고 끌 수 있다. 건물·지형·동3D·공장 같은 보조 3D 설정은 우상단 설정에
 * 모아 화면 상단의 시각적 복잡도를 최소화했다.
 */
export default function QuickLayerBar({
  layers,
  onToggleLayer,
  dongMetric,
  onChangeDongMetric,
  counts,
  sheetOpen,
}: {
  layers: PublicLayerState;
  onToggleLayer: (id: PublicLayerId) => void;
  dongMetric: Dong3DMetric;
  onChangeDongMetric: (m: Dong3DMetric) => void;
  counts: LayerCounts;
  sheetOpen: boolean;
}) {
  const countFor = (id: PublicLayerId): number | undefined => {
    if (id === "traffic") return counts.traffic;
    if (id === "transit") return counts.transit;
    if (id === "medical") return counts.medical;
    if (id === "ev") return counts.ev;
    if (id === "factories") return counts.factories;
    if (id === "civic") return counts.civic;
    return undefined;
  };

  const primaryLayers = CORE_LAYER_IDS.map(
    (id) => PUBLIC_LAYERS.find((l) => l.id === id)!,
  ).filter(Boolean);

  return (
    <div
      className={`pointer-events-none absolute right-2.5 top-[calc(58px+env(safe-area-inset-top,0px))] z-20 flex flex-col gap-1.5 transition-[left] duration-200 sm:right-16 sm:top-[66px] ${
        sheetOpen ? "left-2.5 sm:left-[420px]" : "left-2.5 sm:left-3"
      }`}
    >
      <div
        role="toolbar"
        aria-label="지도 정보 필터"
        className="no-scrollbar scroll-fade-r pointer-events-auto flex items-center gap-1.5 overflow-x-auto py-0.5 pr-4 sm:pr-2"
      >
        {primaryLayers.map((layer) => {
          const on = layers[layer.id];
          const cnt = countFor(layer.id);
          return (
            <button
              key={layer.id}
              type="button"
              onClick={() => onToggleLayer(layer.id)}
              aria-pressed={on}
              title={`${layer.label} · ${layer.desc}`}
              className="press flex h-7 shrink-0 items-center gap-1 rounded-[var(--radius-full)] border px-2.5 text-[11px] font-extrabold shadow-[var(--shadow-sm)] transition-colors sm:h-8 sm:gap-1.5 sm:px-3 sm:text-[11.5px]"
              style={{
                borderColor: on ? "var(--ink)" : "var(--frame)",
                background: on ? layer.color : "var(--glass)",
                color: on ? "#ffffff" : "var(--text)",
              }}
            >
              <span
                aria-hidden
                className="flex shrink-0 items-center"
                style={{ color: on ? "#ffffff" : layer.color }}
              >
                <Icon name={LAYER_ICON[layer.id]} size={13.5} strokeWidth={2.1} />
              </span>
              <span>{layer.shortLabel}</span>
              {on && cnt != null && cnt > 0 && (
                <span className="tnum rounded-full bg-black/22 px-1.5 py-0.5 text-[9.5px] font-extrabold leading-none sm:text-[10px]">
                  {cnt.toLocaleString("ko-KR")}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* 행정동 3D 프리즘이 켜졌을 때만 지표 전환 바 노출 */}
      {layers.dong3d && (
        <div className="pointer-events-auto inline-flex w-fit items-center gap-1 rounded-[var(--radius-full)] border-2 border-[var(--ink)] bg-[var(--glass)] p-1 shadow-[var(--shadow-sm)]">
          <span className="px-2 text-[11px] font-extrabold text-[var(--text-muted)]">
            동3D 높이
          </span>
          {(Object.keys(DONG_METRIC_META) as Dong3DMetric[]).map((m) => {
            const active = dongMetric === m;
            return (
              <button
                key={m}
                type="button"
                onClick={() => onChangeDongMetric(m)}
                className={`press rounded-[var(--radius-full)] px-2.5 py-1 text-[11px] font-extrabold transition-colors ${
                  active
                    ? "brand-fill border border-[var(--ink)]"
                    : "text-[var(--text-muted)] hover:bg-[var(--surface-2)]"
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
