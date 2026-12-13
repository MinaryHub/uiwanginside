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

/**
 * 상단 헤더 바로 아래에 붙는 1줄 슬림 3D 공공데이터 레이어 바.
 *
 * 패널을 여닫을 필요 없이 지도 위에서 1탭으로 건물·지형·행정동 3D·교통·버스·의료·
 * 충전·공장·쉼터 레이어를 바로 겹쳐 보고 실시간 건수를 확인한다.
 * 데스크톱에서 좌측 시트가 열리면 시트 오른쪽으로 비켜서 항상 조작 가능하다.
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

  return (
    <div
      className={`pointer-events-none absolute right-2.5 top-[calc(94px+env(safe-area-inset-top,0px))] z-20 flex flex-col gap-1.5 transition-[left] duration-200 sm:right-20 sm:top-[72px] ${
        sheetOpen ? "left-2.5 sm:left-[424px]" : "left-2.5 sm:left-3"
      }`}
    >
      <div
        role="toolbar"
        aria-label="3D 공공데이터 레이어 빠른 전환"
        className="no-scrollbar scroll-fade-r pointer-events-auto flex items-center gap-1.5 overflow-x-auto py-0.5 pr-6 sm:pr-2"
      >
        {PUBLIC_LAYERS.map((layer) => {
          const on = layers[layer.id];
          const cnt = countFor(layer.id);
          return (
            <button
              key={layer.id}
              type="button"
              onClick={() => onToggleLayer(layer.id)}
              aria-pressed={on}
              title={`${layer.label} · ${layer.desc} (${layer.source})`}
              className="press flex h-8 shrink-0 items-center gap-1.5 rounded-[var(--radius-full)] border-2 px-2.5 text-[11.5px] font-extrabold shadow-[var(--shadow-sm)] transition-colors sm:h-9 sm:px-3 sm:text-[12px]"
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
                <Icon name={LAYER_ICON[layer.id]} size={15} strokeWidth={2.05} />
              </span>
              <span>{layer.shortLabel}</span>
              {on && cnt != null && cnt > 0 && (
                <span className="tnum rounded-full bg-black/22 px-1.5 py-0.5 text-[10px] font-extrabold leading-none sm:text-[10.5px]">
                  {cnt.toLocaleString("ko-KR")}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* 행정동 3D 프리즘이 켜졌을 때 바로 아래에 4종 지표 전환 바 노출 */}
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
