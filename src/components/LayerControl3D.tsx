"use client";

import { useState } from "react";
import Icon, { LAYER_ICON } from "@/components/Icon";
import type { FontScale } from "@/lib/preferences";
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

const WEATHER_PREVIEW_OPTIONS: { id: WeatherPreviewMode; label: string; icon?: "snowflake" | "cloudRain" }[] = [
  { id: "live", label: "실시간" },
  { id: "snow", label: "눈·설경", icon: "snowflake" },
  { id: "rain", label: "비", icon: "cloudRain" },
];

const EXTRA_LAYER_IDS: PublicLayerId[] = ["buildings", "terrain", "weatherFx", "dong3d", "factories"];

/**
 * 지도 표시 설정 & 접근성(글자 크기) · 3D 조작 도움말 팝오버.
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
  fontScale = "normal",
  onChangeFontScale,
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
  fontScale?: FontScale;
  onChangeFontScale?: (s: FontScale) => void;
}) {
  const [tipsOpen, setTipsOpen] = useState(false);

  if (!open) return null;

  const resolvedQuality = resolveQuality(quality);
  const resolvedMood = resolveLightingMood(mood);
  const extraLayers = EXTRA_LAYER_IDS.map((id) => PUBLIC_LAYERS.find((l) => l.id === id)!).filter(
    Boolean,
  );

  return (
    <section
      aria-label="지도 설정"
      className="glass-elevated pop-in absolute right-2.5 top-[calc(58px+env(safe-area-inset-top,0px))] z-[45] w-[min(312px,calc(100vw-20px))] overflow-hidden rounded-[var(--radius-xl)] sm:right-3 sm:top-[64px]"
    >
      <div className="flex items-center justify-between border-b border-[var(--border)] px-3.5 py-2.5">
        <h2 className="text-[13.5px] font-extrabold text-[var(--text)]">지도 · 화면 설정</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="설정 닫기"
          className="press grid h-8 w-8 place-items-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-2)]"
        >
          <Icon name="close" size={15} />
        </button>
      </div>

      <div className="thin-scroll max-h-[min(70dvh,500px)] space-y-3.5 overflow-y-auto overscroll-contain p-3.5">
        {/* 1. 3D / 2D 지도 모드 & 글자 크기 */}
        <div className="grid grid-cols-2 gap-2">
          <div>
            <span className="mb-1.5 block text-[11px] font-bold text-[var(--text-faint)]">
              지도 보기
            </span>
            <div className="grid grid-cols-2 gap-1 rounded-[var(--radius)] bg-[var(--surface-2)] p-1">
              {(
                [
                  { id: "3d", label: "3D" },
                  { id: "2d", label: "2D" },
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

          {onChangeFontScale && (
            <div>
              <span className="mb-1.5 block text-[11px] font-bold text-[var(--text-faint)]">
                글자 크기
              </span>
              <div className="grid grid-cols-2 gap-1 rounded-[var(--radius)] bg-[var(--surface-2)] p-1">
                {(
                  [
                    { id: "normal", label: "표준" },
                    { id: "large", label: "크게" },
                  ] as const
                ).map((opt) => {
                  const active = fontScale === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onChangeFontScale(opt.id)}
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
          )}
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
                        className={`press inline-flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11.5px] font-bold transition ${
                          active
                            ? "bg-[var(--surface)] text-[var(--text)] shadow-sm"
                            : "text-[var(--text-muted)] hover:text-[var(--text)]"
                        }`}
                      >
                        {opt.icon && <Icon name={opt.icon} size={12.5} strokeWidth={2} />}
                        <span>{opt.label}</span>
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

        {/* 3. 처음 오신 분을 위한 3D 조작·숨은 기능 가이드 */}
        <div className="border-t border-[var(--border)] pt-2.5">
          <button
            type="button"
            onClick={() => setTipsOpen((v) => !v)}
            aria-expanded={tipsOpen}
            className="press flex w-full items-center justify-between rounded-[var(--radius)] bg-[var(--surface-2)]/80 px-3 py-2 text-left text-[12px] font-bold text-[var(--text)]"
          >
            <span className="inline-flex items-center gap-1.5">
              <Icon name="info" size={14} className="text-[var(--brand)]" />
              <span>3D 지도 조작 · 꿀팁 안내</span>
            </span>
            <span className="inline-flex items-center gap-0.5 text-[11px] text-[var(--text-muted)]">
              <span>{tipsOpen ? "접기" : "보기"}</span>
              <Icon name={tipsOpen ? "chevronUp" : "chevronDown"} size={12.5} strokeWidth={2.2} />
            </span>
          </button>
          {tipsOpen && (
            <ul className="mt-2 space-y-1.5 rounded-[var(--radius)] bg-[var(--surface-2)]/50 px-3 py-2.5 text-[11.5px] leading-relaxed text-[var(--text-muted)]">
              <li>
                <strong className="text-[var(--text)]">기울이기·회전</strong>: 마우스 우클릭 드래그
                (모바일은 두 손가락 위아래·회전)
              </li>
              <li>
                <strong className="text-[var(--text)]">키보드 이동</strong>:{" "}
                <kbd className="rounded bg-[var(--surface)] px-1 font-bold text-[var(--text)]">W</kbd>{" "}
                <kbd className="rounded bg-[var(--surface)] px-1 font-bold text-[var(--text)]">A</kbd>{" "}
                <kbd className="rounded bg-[var(--surface)] px-1 font-bold text-[var(--text)]">S</kbd>{" "}
                <kbd className="rounded bg-[var(--surface)] px-1 font-bold text-[var(--text)]">D</kbd>{" "}
                또는 방향키로 도시 비행 탐색
              </li>
              <li>
                <strong className="text-[var(--text)]">이것만 보기</strong>: 상단 필터 버튼을{" "}
                <strong className="text-[var(--brand)]">더블클릭</strong>하면 해당 항목만 단독 표시
              </li>
              <li>
                <strong className="text-[var(--text)]">3D 건물 클릭</strong>: 층수·주소·주변 시설 및
                공동주택 실거래·시세 확인
              </li>
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
