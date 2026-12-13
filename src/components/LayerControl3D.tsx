"use client";

import Icon from "@/components/Icon";
import {
  CAMERA_PRESETS,
  DONG_METRIC_META,
  PUBLIC_LAYERS,
  resolveQuality,
  type CameraPreset,
  type Dong3DMetric,
  type PublicLayerId,
  type PublicLayerState,
  type QualityTier,
} from "@/lib/map3d";

export interface LayerCounts {
  traffic?: number;
  transit?: number;
  medical?: number;
  ev?: number;
  factories?: number;
  civic?: number;
}

const QUALITY_OPTIONS: { id: QualityTier; label: string }[] = [
  { id: "auto", label: "자동" },
  { id: "high", label: "고화질" },
  { id: "medium", label: "표준" },
  { id: "low", label: "절전" },
];

/**
 * 3D 공공데이터 레이어 · 명소 시점 · 화질 제어 패널.
 *
 * 지도를 가리지 않도록 평상시에는 작은 알약 버튼 하나로 접혀 있고,
 * 누르면 9개 공공데이터 레이어 토글·행정동 3D 지표·의왕 3D 시점·성능 화질을 한 곳에서 조작한다.
 */
export default function LayerControl3D({
  open,
  onToggleOpen,
  layers,
  onToggleLayer,
  dongMetric,
  onChangeDongMetric,
  quality,
  onChangeQuality,
  onSelectPreset,
  counts,
  offsetForAirBadge,
}: {
  open: boolean;
  onToggleOpen: () => void;
  layers: PublicLayerState;
  onToggleLayer: (id: PublicLayerId) => void;
  dongMetric: Dong3DMetric;
  onChangeDongMetric: (m: Dong3DMetric) => void;
  quality: QualityTier;
  onChangeQuality: (q: QualityTier) => void;
  onSelectPreset: (preset: CameraPreset) => void;
  counts: LayerCounts;
  /** 좌측 상단 공기 배지가 떠 있으면 그 아래로 자연스럽게 비켜 선다 */
  offsetForAirBadge: boolean;
}) {
  const activeCount = Object.values(layers).filter(Boolean).length;
  const resolved = resolveQuality(quality);

  const countFor = (id: PublicLayerId): number | undefined => {
    if (id === "traffic") return counts.traffic;
    if (id === "transit") return counts.transit;
    if (id === "medical") return counts.medical;
    if (id === "ev") return counts.ev;
    if (id === "factories") return counts.factories;
    if (id === "civic") return counts.civic;
    return undefined;
  };

  const topClass = offsetForAirBadge
    ? "top-[calc(182px+env(safe-area-inset-top,0px))] sm:top-[146px]"
    : "top-[calc(114px+env(safe-area-inset-top,0px))] sm:top-[76px]";

  return (
    <div className={`pointer-events-none absolute left-3 z-25 ${topClass}`}>
      {!open ? (
        <button
          type="button"
          onClick={onToggleOpen}
          className="glass press pointer-events-auto flex min-h-[42px] items-center gap-2 rounded-[var(--radius-full)] px-3.5 py-2 text-[length:var(--text-xs)] font-extrabold text-[var(--text)]"
          title="3D 공공데이터 레이어 및 화질 설정"
        >
          <span aria-hidden className="text-base leading-none">
            🧊
          </span>
          <span>3D 레이어</span>
          <span className="tnum inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[var(--brand)] px-1.5 text-[11px] font-extrabold text-[var(--on-brand)]">
            {activeCount}
          </span>
        </button>
      ) : (
        <section
          aria-label="3D 공공데이터 레이어 설정"
          className="glass pop-in pointer-events-auto w-[min(334px,calc(100vw-24px))] overflow-hidden rounded-[var(--radius-xl)]"
        >
          <div className="flex items-center justify-between border-b-2 border-[var(--border)] px-3.5 py-2.5">
            <div className="flex items-center gap-2">
              <span aria-hidden className="text-base leading-none">
                🧊
              </span>
              <h2 className="text-[length:var(--text-sm)] font-extrabold">
                3D 공공데이터 레이어
              </h2>
              <span className="tnum rounded-full bg-[var(--brand-soft)] px-2 py-0.5 text-[11px] font-extrabold text-[var(--brand)]">
                {activeCount}/{PUBLIC_LAYERS.length}
              </span>
            </div>
            <button
              type="button"
              onClick={onToggleOpen}
              aria-label="레이어 패널 닫기"
              className="press grid h-9 w-9 place-items-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-2)]"
            >
              <Icon name="close" size={16} />
            </button>
          </div>

          <div className="thin-scroll max-h-[min(56dvh,470px)] space-y-3.5 overflow-y-auto overscroll-contain p-3.5">
            {/* 1. 공공데이터 레이어 그리드 */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-[11px] font-extrabold uppercase tracking-wide text-[var(--text-faint)]">
                  공공데이터 레이어 (중복 켜기 가능)
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {PUBLIC_LAYERS.map((layer) => {
                  const on = layers[layer.id];
                  const cnt = countFor(layer.id);
                  return (
                    <button
                      key={layer.id}
                      type="button"
                      onClick={() => onToggleLayer(layer.id)}
                      aria-pressed={on}
                      title={`${layer.desc} (${layer.source})`}
                      className="press flex flex-col items-start rounded-[var(--radius)] border-2 px-2.5 py-2 text-left transition-colors"
                      style={{
                        borderColor: on ? layer.color : "var(--border)",
                        background: on
                          ? `color-mix(in srgb, ${layer.color} 14%, var(--surface))`
                          : "var(--surface)",
                      }}
                    >
                      <div className="flex w-full items-center justify-between gap-1">
                        <span className="flex items-center gap-1 text-[12px] font-extrabold text-[var(--text)]">
                          <span aria-hidden>{layer.emoji}</span>
                          <span className="truncate">{layer.label}</span>
                        </span>
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full border border-[var(--ink)]"
                          style={{ background: on ? layer.color : "transparent" }}
                        />
                      </div>
                      <div className="mt-1 flex w-full items-center justify-between gap-1 text-[10.5px] font-semibold text-[var(--text-faint)]">
                        <span className="truncate">{layer.source}</span>
                        {on && cnt != null && cnt > 0 && (
                          <span
                            className="tnum shrink-0 font-extrabold"
                            style={{ color: layer.color }}
                          >
                            {cnt.toLocaleString("ko-KR")}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* 행정동 3D 프리즘 지표 선택 */}
              {layers.dong3d && (
                <div className="mt-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-2)] p-2">
                  <div className="mb-1.5 text-[11px] font-extrabold text-[var(--text-muted)]">
                    행정동 3D 높이·색상 기준
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {(Object.keys(DONG_METRIC_META) as Dong3DMetric[]).map((m) => {
                      const active = dongMetric === m;
                      return (
                        <button
                          key={m}
                          type="button"
                          onClick={() => onChangeDongMetric(m)}
                          className={`press rounded-lg px-1.5 py-1.5 text-[11px] font-extrabold ${
                            active
                              ? "brand-fill border border-[var(--ink)]"
                              : "bg-[var(--surface)] text-[var(--text-muted)]"
                          }`}
                        >
                          {DONG_METRIC_META[m].label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* 2. 의왕 3D 명소 시점 프리셋 */}
            <div>
              <div className="mb-1.5 text-[11px] font-extrabold uppercase tracking-wide text-[var(--text-faint)]">
                의왕 3D 시점 바로가기
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {CAMERA_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onSelectPreset(p)}
                    className="press flex items-center justify-center gap-1 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1.5 text-[11.5px] font-bold text-[var(--text)] hover:border-[var(--ink)]"
                  >
                    <span aria-hidden>{p.emoji}</span>
                    <span className="truncate">{p.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* 3. 브라우저 성능·화질 프리셋 */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-[11px] font-extrabold uppercase tracking-wide text-[var(--text-faint)]">
                  3D 렌더링 화질 (성능)
                </span>
                <span className="text-[11px] font-bold text-[var(--brand)]">
                  {quality === "auto" ? `자동(${resolved.label})` : resolved.label}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1 rounded-[var(--radius)] bg-[var(--surface-2)] p-1">
                {QUALITY_OPTIONS.map((opt) => {
                  const active = quality === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onChangeQuality(opt.id)}
                      className={`press rounded-lg py-1.5 text-[11.5px] font-extrabold transition-colors ${
                        active
                          ? "border border-[var(--ink)] bg-[var(--surface)] text-[var(--text)] shadow-[1px_1px_0_var(--ink)]"
                          : "text-[var(--text-muted)]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              <p className="mt-1 text-[11px] text-[var(--text-faint)]">{resolved.desc}</p>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
