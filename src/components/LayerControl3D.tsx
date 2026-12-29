"use client";

import Icon, { LAYER_ICON } from "@/components/Icon";
import {
  MOOD_SPECS,
  PUBLIC_LAYERS,
  resolveLightingMood,
  resolveQuality,
  type LightingMood,
  type MapEngineMode,
  type PublicLayerId,
  type PublicLayerState,
  type QualityTier,
  type WeatherPreviewMode,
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
  { id: "twin", label: "트윈" },
];

const WEATHER_PREVIEW_OPTIONS: { id: WeatherPreviewMode; label: string }[] = [
  { id: "live", label: "실시간" },
  { id: "snow", label: "❄️ 눈·설경" },
  { id: "rain", label: "🌧️ 비" },
];

const EXTRA_LAYER_IDS: PublicLayerId[] = ["buildings", "terrain", "weatherFx", "dong3d", "factories"];

/**
 * 지도 표시 설정 팝오버.
 *
 * 검색 메뉴와 중복되던 '명소 시점 바로가기'를 제거하고,
 * 3D/2D 전환 · 3D 표현 레이어 · 조명 · 날씨 효과 · 화질 등 순수 지도 설정만 간결하게 모았다.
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
  weatherPreview = "live",
  onChangeWeatherPreview,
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
  weatherPreview?: WeatherPreviewMode;
  onChangeWeatherPreview?: (w: WeatherPreviewMode) => void;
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
      aria-label="지도 설정"
      className="glass pop-in absolute right-2.5 top-[calc(58px+env(safe-area-inset-top,0px))] z-40 w-[min(300px,calc(100vw-20px))] overflow-hidden rounded-[var(--radius-xl)] sm:right-3 sm:top-[64px]"
    >
      <div className="flex items-center justify-between border-b border-[var(--border)] px-3.5 py-2.5">
        <h2 className="text-[13.5px] font-extrabold text-[var(--text)]">지도 설정</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="설정 닫기"
          className="press grid h-8 w-8 place-items-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-2)]"
        >
          <Icon name="close" size={15} />
        </button>
      </div>

      <div className="thin-scroll max-h-[min(65dvh,440px)] space-y-3.5 overflow-y-auto overscroll-contain p-3.5">
        {/* 1. 3D / 2D 지도 모드 */}
        <div>
          <span className="mb-1.5 block text-[11px] font-bold text-[var(--text-faint)]">
            지도 보기
          </span>
          <div className="grid grid-cols-2 gap-1 rounded-[var(--radius)] bg-[var(--surface-2)] p-1">
            {(
              [
                { id: "3d", label: "3D 입체" },
                { id: "2d", label: "2D 평면" },
              ] as const
            ).map((opt) => {
              const active = mapEngine === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeMapEngine(opt.id)}
                  className={`press rounded-lg py-1.5 text-[12px] font-bold transition ${
                    active
                      ? "bg-[var(--surface)] text-[var(--text)] shadow-sm"
                      : "text-[var(--text-muted)] hover:text-[var(--text)]"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. 3D 전용 표현 설정 */}
        {mapEngine === "3d" && (
          <>
            {layers && onToggleLayer && (
              <div>
                <span className="mb-1.5 block text-[11px] font-bold text-[var(--text-faint)]">
                  3D 표현
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  {extraLayers.map((l) => {
                    const on = layers[l.id];
                    return (
                      <button
                        key={l.id}
                        type="button"
                        onClick={() => onToggleLayer(l.id)}
                        aria-pressed={on}
                        className={`press flex items-center gap-2 rounded-[var(--radius)] border px-2.5 py-2 text-left text-[12px] font-bold transition ${
                          on
                            ? "brand-fill"
                            : "border-[var(--border)] bg-[var(--surface-2)]/70 text-[var(--text)] hover:border-[var(--text-faint)]"
                        }`}
                      >
                        <Icon name={LAYER_ICON[l.id]} size={14} className="shrink-0" />
                        <span className="truncate">{l.shortLabel}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-[11px] font-bold text-[var(--text-faint)]">조명</span>
                <span className="text-[11px] font-semibold text-[var(--text-muted)]">
                  {mood === "auto"
                    ? `자동(${MOOD_SPECS[resolvedMood].label})`
                    : MOOD_SPECS[resolvedMood].label}
                </span>
              </div>
              <div className="grid grid-cols-5 gap-1 rounded-[var(--radius)] bg-[var(--surface-2)] p-1">
                {MOOD_OPTIONS.map((opt) => {
                  const active = mood === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onChangeMood(opt.id)}
                      className={`press rounded-lg py-1.5 text-[11.5px] font-bold transition ${
                        active
                          ? "bg-[var(--surface)] text-[var(--text)] shadow-sm"
                          : "text-[var(--text-muted)] hover:text-[var(--text)]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {onChangeWeatherPreview && (
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-[11px] font-bold text-[var(--text-faint)]">날씨 효과</span>
                  <span className="text-[11px] font-semibold text-[var(--text-muted)]">
                    {weatherPreview === "live"
                      ? "기상청 실시간"
                      : weatherPreview === "snow"
                        ? "눈·적설 미리보기"
                        : "비 미리보기"}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1 rounded-[var(--radius)] bg-[var(--surface-2)] p-1">
                  {WEATHER_PREVIEW_OPTIONS.map((opt) => {
                    const active = weatherPreview === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onChangeWeatherPreview(opt.id)}
                        className={`press rounded-lg py-1.5 text-[11.5px] font-bold transition ${
                          active
                            ? "bg-[var(--surface)] text-[var(--text)] shadow-sm"
                            : "text-[var(--text-muted)] hover:text-[var(--text)]"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-[11px] font-bold text-[var(--text-faint)]">화질</span>
                <span className="text-[11px] font-semibold text-[var(--text-muted)]">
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
                      className={`press rounded-lg py-1.5 text-[11.5px] font-bold transition ${
                        active
                          ? "bg-[var(--surface)] text-[var(--text)] shadow-sm"
                          : "text-[var(--text-muted)] hover:text-[var(--text)]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
