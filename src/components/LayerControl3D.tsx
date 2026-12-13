"use client";

import Icon, { LAYER_ICON, MOOD_ICON, PRESET_ICON } from "@/components/Icon";
import {
  CAMERA_PRESETS,
  MOOD_SPECS,
  PUBLIC_LAYERS,
  resolveLightingMood,
  resolveQuality,
  type CameraPreset,
  type LightingMood,
  type MapEngineMode,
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

const MOOD_OPTIONS: { id: LightingMood; label: string }[] = [
  { id: "auto", label: "자동" },
  { id: "day", label: "낮" },
  { id: "sunset", label: "노을" },
  { id: "night", label: "야경" },
];

const EXTRA_LAYER_IDS: PublicLayerId[] = ["buildings", "terrain", "dong3d", "factories"];

/**
 * 3D 지도 설정 팝오버.
 *
 * 건물·지형·행정동 3D·공장 등 보조 레이어 전환과
 * 조명 분위기(낮·노을·야경)·의왕 3D 명소 시점·화질·2D 전환을 한곳에 모았다.
 */
export default function LayerControl3D({
  open,
  onClose,
  layers,
  onToggleLayer,
  mood,
  onChangeMood,
  quality,
  onChangeQuality,
  onSelectPreset,
  mapEngine,
  onChangeMapEngine,
}: {
  open: boolean;
  onClose: () => void;
  layers?: PublicLayerState;
  onToggleLayer?: (id: PublicLayerId) => void;
  mood: LightingMood;
  onChangeMood: (m: LightingMood) => void;
  quality: QualityTier;
  onChangeQuality: (q: QualityTier) => void;
  onSelectPreset: (preset: CameraPreset) => void;
  mapEngine: MapEngineMode;
  onChangeMapEngine: (next: MapEngineMode) => void;
}) {
  if (!open) return null;

  const resolvedQuality = resolveQuality(quality);
  const resolvedMood = resolveLightingMood(mood);
  const extraLayers = EXTRA_LAYER_IDS.map((id) => PUBLIC_LAYERS.find((l) => l.id === id)!).filter(
    Boolean,
  );

  return (
    <section
      aria-label="지도 표시 설정"
      className="glass pop-in absolute right-2.5 top-[calc(58px+env(safe-area-inset-top,0px))] z-40 w-[min(324px,calc(100vw-20px))] overflow-hidden rounded-[var(--radius-xl)] sm:right-3 sm:top-[66px]"
    >
      <div className="flex items-center justify-between border-b-2 border-[var(--border)] px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-[var(--brand-soft)] text-[var(--brand)]">
            <Icon name="cube" size={16} />
          </span>
          <h2 className="text-[length:var(--text-sm)] font-extrabold">지도 표시 설정</h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="설정 닫기"
          className="press grid h-9 w-9 place-items-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-2)]"
        >
          <Icon name="close" size={16} />
        </button>
      </div>

      <div className="thin-scroll max-h-[min(65dvh,500px)] space-y-4 overflow-y-auto overscroll-contain p-3.5">
        {/* 0. 보조 3D 레이어 (건물 · 지형 · 동3D · 공장) */}
        {layers && onToggleLayer && (
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[11px] font-extrabold text-[var(--text-faint)]">
                3D 표현 · 분석 레이어
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {extraLayers.map((l) => {
                const on = layers[l.id];
                return (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => onToggleLayer(l.id)}
                    aria-pressed={on}
                    className="press flex items-center gap-2 rounded-[var(--radius)] border px-2.5 py-2 text-left text-[11.5px] font-bold transition"
                    style={{
                      borderColor: on ? "var(--ink)" : "var(--border)",
                      background: on ? l.color : "var(--surface-2)",
                      color: on ? "#ffffff" : "var(--text)",
                    }}
                  >
                    <Icon
                      name={LAYER_ICON[l.id]}
                      size={15}
                      className="shrink-0"
                    />
                    <span className="truncate">{l.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* 1. 3D 조명·시간대 분위기 */}
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[11px] font-extrabold text-[var(--text-faint)]">
              3D 조명 분위기
            </span>
            <span className="text-[11px] font-bold text-[var(--brand)]">
              {mood === "auto"
                ? `자동(${MOOD_SPECS[resolvedMood].label})`
                : MOOD_SPECS[resolvedMood].label}
            </span>
          </div>
          <div className="grid grid-cols-4 gap-1 rounded-[var(--radius)] bg-[var(--surface-2)] p-1">
            {MOOD_OPTIONS.map((opt) => {
              const active = mood === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeMood(opt.id)}
                  className={`press flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11.5px] font-extrabold transition-colors ${
                    active
                      ? "border border-[var(--ink)] bg-[var(--surface)] text-[var(--text)] shadow-[1px_1px_0_var(--ink)]"
                      : "text-[var(--text-muted)]"
                  }`}
                >
                  <Icon
                    name={MOOD_ICON[opt.id]}
                    size={14}
                    className={active ? "text-[var(--brand)]" : "opacity-75"}
                  />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. 의왕 3D 명소 시점 바로가기 */}
        <div>
          <div className="mb-1.5 text-[11px] font-extrabold uppercase tracking-wide text-[var(--text-faint)]">
            의왕 3D 명소 시점
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {CAMERA_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onSelectPreset(p)}
                className="press flex items-center justify-center gap-1.5 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-2)] px-2 py-2 text-[11.5px] font-bold text-[var(--text)] hover:border-[var(--ink)]"
              >
                <Icon
                  name={PRESET_ICON[p.id] ?? "map"}
                  size={14}
                  className="shrink-0 text-[var(--brand)]"
                />
                <span className="truncate">{p.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* 3. 브라우저 성능·화질 프리셋 */}
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wide text-[var(--text-faint)]">
              렌더링 화질 (성능)
            </span>
            <span className="text-[11px] font-bold text-[var(--brand)]">
              {quality === "auto" ? `자동(${resolvedQuality.label})` : resolvedQuality.label}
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
          <p className="mt-1 text-[11px] text-[var(--text-faint)]">{resolvedQuality.desc}</p>
        </div>

        {/* 4. 보조 2D 카카오맵 전환 */}
        <div className="border-t border-[var(--border)] pt-2.5">
          <button
            type="button"
            onClick={() => {
              onChangeMapEngine(mapEngine === "3d" ? "2d" : "3d");
              onClose();
            }}
            className="press flex w-full items-center justify-between rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-[12px] font-bold text-[var(--text-muted)] hover:border-[var(--ink)] hover:text-[var(--text)]"
          >
            <span className="flex items-center gap-1.5">
              <Icon name={mapEngine === "3d" ? "map" : "cube"} size={15} />
              <span>
                {mapEngine === "3d" ? "보조 2D 카카오맵으로 보기" : "3D 입체 지도로 돌아가기"}
              </span>
            </span>
            <span aria-hidden>→</span>
          </button>
        </div>
      </div>
    </section>
  );
}
