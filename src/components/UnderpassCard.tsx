"use client";

import Icon from "@/components/Icon";
import MapCard from "@/components/MapCard";
import type { Cctv } from "@/lib/cctvTypes";
import {
  getUnderpassCenter,
  getUnderpassFloodStatus,
  UIWANG_UNDERPASSES,
  type UiwangUnderpass,
} from "@/lib/underpasses";
import type { WeatherNow } from "@/lib/types";

/**
 * 의왕시 지하차도 · 도로 터널 · 보행 지하보도 상세 카드.
 *
 * 연장·통과높이 제한·실시간 기상 연계 침수 주의 여부·인근 GITS 실시간 CCTV 바로 보기를 제공한다.
 */
export default function UnderpassCard({
  underpass,
  weatherNow,
  cctvs,
  onSelectUnderpass,
  onSelectCctv,
  onClose,
}: {
  underpass: UiwangUnderpass;
  weatherNow?: WeatherNow | null;
  cctvs?: Cctv[];
  onSelectUnderpass: (u: UiwangUnderpass) => void;
  onSelectCctv?: (c: Cctv) => void;
  onClose: () => void;
}) {
  const center = getUnderpassCenter(underpass);
  const flood = getUnderpassFloodStatus(weatherNow);
  const isLowClearance = underpass.kind !== "pedestrian" && underpass.clearanceM <= 3.8;
  const showFloodAlert = underpass.floodProne && flood.level !== "normal";

  const linkedCctvs = (cctvs ?? []).filter((c) => underpass.linkedCctvIds.includes(c.id));

  const floodBadgeClass =
    !underpass.floodProne
      ? "text-emerald-600 dark:text-emerald-400"
      : flood.level === "caution"
        ? "text-amber-600 dark:text-amber-400"
        : flood.level === "wet"
          ? "text-sky-600 dark:text-sky-400"
          : "text-emerald-600 dark:text-emerald-400";

  return (
    <MapCard
      title={underpass.name}
      accent={underpass.color}
      subtitle={
        <span className="mt-0.5 inline-flex flex-wrap items-center gap-1.5">
          <span
            className="rounded-full px-2 py-0.5 text-[10px] font-extrabold text-white"
            style={{ background: underpass.color }}
          >
            {underpass.kindLabel}
          </span>
          <span>
            {underpass.dong} · {underpass.road}
          </span>
        </span>
      }
      share={{
        title: `${underpass.name} · 의왕 지하 투시`,
        text: `${underpass.kindLabel} · 연장 ${underpass.lengthM}m · 높이제한 ${underpass.clearanceM}m`,
        lat: center.lat,
        lng: center.lng,
      }}
      onClose={onClose}
    >
      {/* 핵심 제원 3칸 */}
      <div className="mt-2.5 grid grid-cols-3 gap-1.5">
        <div className="rounded-[var(--radius)] bg-[var(--surface-2)] px-2 py-2 text-center">
          <div className="text-[10.5px] font-bold text-[var(--text-faint)]">구간 연장</div>
          <div className="tnum mt-0.5 text-[12.5px] font-extrabold leading-tight text-[var(--text)]">
            {underpass.lengthM >= 1000
              ? `${(underpass.lengthM / 1000).toFixed(2)}km`
              : `${underpass.lengthM}m`}
          </div>
          <div className="mt-0.5 text-[10px] font-semibold text-[var(--text-faint)]">
            {underpass.lanesLabel}
          </div>
        </div>
        <div
          className={`rounded-[var(--radius)] px-2 py-2 text-center ${
            isLowClearance
              ? "border border-amber-400/45 bg-amber-500/10"
              : "bg-[var(--surface-2)]"
          }`}
        >
          <div className="text-[10.5px] font-bold text-[var(--text-faint)]">통과높이</div>
          <div
            className={`tnum mt-0.5 text-[12.5px] font-extrabold leading-tight ${
              isLowClearance ? "text-amber-600 dark:text-amber-400" : "text-[var(--text)]"
            }`}
          >
            {underpass.clearanceM.toFixed(1)}m
          </div>
          <div className="mt-0.5 text-[10px] font-semibold text-[var(--text-faint)]">
            {isLowClearance ? "저높이 주의" : "표준 규격"}
          </div>
        </div>
        <div
          className={`rounded-[var(--radius)] px-2 py-2 text-center ${
            showFloodAlert
              ? "border border-amber-400/50 bg-amber-500/12"
              : "bg-[var(--surface-2)]"
          }`}
        >
          <div className="text-[10.5px] font-bold text-[var(--text-faint)]">배수 · 기상</div>
          <div className={`mt-0.5 text-[12.5px] font-extrabold leading-tight ${floodBadgeClass}`}>
            {underpass.floodProne ? flood.label : "배수 양호"}
          </div>
          <div className="mt-0.5 text-[10px] font-semibold text-[var(--text-faint)]">
            {underpass.floodProne ? "저지대 관리" : "산악 터널"}
          </div>
        </div>
      </div>

      {/* 우천 시 저지대 침수 주의 배너 */}
      {showFloodAlert && (
        <div className="mt-2.5 flex items-start gap-1.5 rounded-[var(--radius)] border border-amber-400/45 bg-amber-500/10 px-3 py-2 text-[11.5px] font-bold leading-snug text-amber-800 dark:text-amber-200">
          <Icon name="cloudRain" size={14} strokeWidth={2} className="mt-0.5 shrink-0" />
          <span>{flood.detail}</span>
        </div>
      )}

      {/* 연계 실시간 CCTV 바로 보기 */}
      {linkedCctvs.length > 0 && onSelectCctv && (
        <div
          className="mt-2.5 rounded-[var(--radius)] border px-3 py-2"
          style={{
            borderColor: `${underpass.color}40`,
            background: `${underpass.color}10`,
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10.5px] font-extrabold" style={{ color: underpass.color }}>
              연계 실시간 CCTV ({linkedCctvs.length}대)
            </span>
            <span className="text-[10px] font-semibold text-[var(--text-faint)]">
              클릭 시 생중계 확인
            </span>
          </div>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {linkedCctvs.slice(0, 4).map((cam) => (
              <button
                key={cam.id}
                type="button"
                onClick={() => onSelectCctv(cam)}
                className="press inline-flex items-center gap-1 rounded-full bg-[var(--surface)] px-2.5 py-1 text-[11px] font-bold text-[var(--text)] shadow-xs transition hover:text-[var(--brand)]"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden />
                <span>{cam.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 개요 및 특징 */}
      <p className="mt-2.5 text-[12px] leading-relaxed text-[var(--text-muted)]">
        {underpass.summary}
      </p>
      <div className="mt-2 flex flex-wrap gap-1">
        {underpass.highlights.map((h) => (
          <span
            key={h}
            className="rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text)]"
          >
            {h}
          </span>
        ))}
      </div>

      {/* 의왕 지하차도 · 터널 · 지하보도 빠른 이동 */}
      <div className="mt-3">
        <div className="text-[10.5px] font-bold text-[var(--text-faint)]">
          의왕 지하차도 · 터널 · 지하보도 ({UIWANG_UNDERPASSES.length}개소)
        </div>
        <div className="thin-scroll mt-1.5 flex max-h-[68px] flex-wrap gap-1 overflow-y-auto pr-0.5">
          {UIWANG_UNDERPASSES.map((u) => {
            const active = u.id === underpass.id;
            return (
              <button
                key={u.id}
                type="button"
                onClick={() => onSelectUnderpass(u)}
                className={`press inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-bold transition ${
                  active
                    ? "text-white shadow-xs"
                    : "bg-[var(--surface-2)] text-[var(--text-muted)] hover:text-[var(--text)]"
                }`}
                style={active ? { background: u.color } : undefined}
              >
                <span
                  aria-hidden
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ background: active ? "#ffffff" : u.color }}
                />
                <span>{u.shortName}</span>
              </button>
            );
          })}
        </div>
      </div>
    </MapCard>
  );
}
