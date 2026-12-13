"use client";

import Icon, { MOOD_ICON, PRESET_ICON } from "@/components/Icon";
import {
  CAMERA_PRESETS,
  MOOD_SPECS,
  resolveLightingMood,
  resolveQuality,
  type CameraPreset,
  type LightingMood,
  type MapEngineMode,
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

/**
 * 3D 스튜디오 설정 팝오버.
 *
 * 상단 레이어 바에서 레이어를 바로 켜고 끄는 대신, 여기서는
 * 3D 조명 분위기(낮·노을·야경)·의왕 3D 명소 시점·렌더링 화질·보조 2D 전환을 다룬다.
 */
export default function LayerControl3D({
  open,
  onClose,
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

  return (
    <section
      aria-label="3D 스튜디오 설정"
      className="glass pop-in absolute right-2.5 top-[calc(94px+env(safe-area-inset-top,0px))] z-40 w-[min(324px,calc(100vw-20px))] overflow-hidden rounded-[var(--radius-xl)] sm:right-3 sm:top-[68px]"
    >
      <div className="flex items-center justify-between border-b-2 border-[var(--border)] px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-[var(--brand-soft)] text-[var(--brand)]">
            <Icon name="cube" size={16} />
          </span>
          <h2 className="text-[length:var(--text-sm)] font-extrabold">3D 지도 스튜디오</h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="3D 설정 닫기"
          className="press grid h-9 w-9 place-items-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-2)]"
        >
          <Icon name="close" size={16} />
        </button>
      </div>

      <div className="thin-scroll max-h-[min(62dvh,480px)] space-y-4 overflow-y-auto overscroll-contain p-3.5">
        {/* 1. 3D 조명·시간대 분위기 */}
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wide text-[var(--text-faint)]">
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
