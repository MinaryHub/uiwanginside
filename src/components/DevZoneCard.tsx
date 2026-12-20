"use client";

import MapCard from "@/components/MapCard";
import {
  getFutureRailStationById,
  type FutureRailStation,
} from "@/lib/futureRail";
import {
  UIWANG_DEV_ZONES,
  type UiwangDevZone,
} from "@/lib/uiwang-dev-zones";

const STAGES = [
  { label: "지구지정", threshold: 25 },
  { label: "지구계획", threshold: 45 },
  { label: "조성·착공", threshold: 70 },
  { label: "입주·운영", threshold: 90 },
] as const;

/**
 * 의왕시 지역 개발 지구(3기 신도시 · 공공주택지구 · 도시개발 · 첨단산업) 상세 카드.
 */
export default function DevZoneCard({
  zone,
  onSelectZone,
  onSelectLinkedStation,
  onClose,
}: {
  zone: UiwangDevZone;
  onSelectZone: (z: UiwangDevZone) => void;
  onSelectLinkedStation?: (st: FutureRailStation) => void;
  onClose: () => void;
}) {
  const linkedStation = zone.linkedStationId
    ? getFutureRailStationById(zone.linkedStationId)
    : undefined;

  return (
    <MapCard
      title={zone.name}
      accent={zone.color}
      subtitle={
        <span className="mt-0.5 inline-flex flex-wrap items-center gap-1.5">
          <span
            className="rounded-full px-2 py-0.5 text-[10px] font-extrabold text-white"
            style={{ background: zone.color }}
          >
            {zone.categoryLabel}
          </span>
          <span>
            {zone.dong} · {zone.implementer}
          </span>
        </span>
      }
      share={{
        title: `${zone.name} · 의왕 지역개발`,
        text: `${zone.areaLabel} · ${zone.scaleLabel} · ${zone.status}`,
        lat: zone.center.lat,
        lng: zone.center.lng,
      }}
      onClose={onClose}
    >
      {/* 핵심 규모 3칸 */}
      <div className="mt-2.5 grid grid-cols-3 gap-1.5">
        <div className="rounded-[var(--radius)] bg-[var(--surface-2)] px-2 py-2 text-center">
          <div className="text-[10.5px] font-bold text-[var(--text-faint)]">사업 면적</div>
          <div className="tnum mt-0.5 text-[12px] font-extrabold leading-tight text-[var(--text)]">
            {zone.areaLabel}
          </div>
        </div>
        <div className="rounded-[var(--radius)] bg-[var(--surface-2)] px-2 py-2 text-center">
          <div className="text-[10.5px] font-bold text-[var(--text-faint)]">계획 규모</div>
          <div className="tnum mt-0.5 text-[12px] font-extrabold leading-tight text-[var(--text)]">
            {zone.scaleLabel}
          </div>
        </div>
        <div className="rounded-[var(--radius)] bg-[var(--surface-2)] px-2 py-2 text-center">
          <div className="text-[10.5px] font-bold text-[var(--text-faint)]">추진 일정</div>
          <div className="tnum mt-0.5 text-[11.5px] font-extrabold leading-tight text-[var(--text)]">
            {zone.periodLabel}
          </div>
        </div>
      </div>

      {/* 4단계 사업 추진 현황 바 */}
      <div className="mt-2.5 rounded-[var(--radius)] bg-[var(--surface-2)] p-2.5">
        <div className="flex items-center justify-between gap-2 text-[11.5px]">
          <span className="font-extrabold text-[var(--text)]">{zone.status}</span>
          <span className="tnum font-bold" style={{ color: zone.color }}>
            {zone.progressPct}%
          </span>
        </div>
        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
          <div
            className="h-full rounded-full transition-all"
            style={{ width: `${zone.progressPct}%`, background: zone.color }}
          />
        </div>
        <div className="mt-1.5 grid grid-cols-4 gap-1 text-center text-[10px] font-bold">
          {STAGES.map((st) => {
            const reached = zone.progressPct >= st.threshold;
            return (
              <span
                key={st.label}
                style={reached ? { color: zone.color } : undefined}
                className={reached ? "font-extrabold" : "text-[var(--text-faint)]"}
              >
                {reached ? "● " : "○ "}
                {st.label}
              </span>
            );
          })}
        </div>
      </div>

      {/* 연계 광역교통 (클릭 시 미래철도 역으로 바로 이동) */}
      <div
        className="mt-2.5 rounded-[var(--radius)] border px-3 py-2"
        style={{
          borderColor: `${zone.color}40`,
          background: `${zone.color}10`,
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10.5px] font-extrabold" style={{ color: zone.color }}>
            연계 광역교통
          </span>
          {linkedStation && onSelectLinkedStation && (
            <button
              type="button"
              onClick={() => onSelectLinkedStation(linkedStation)}
              className="press rounded-full bg-[var(--surface)] px-2 py-0.5 text-[10.5px] font-extrabold text-[var(--text)] shadow-xs hover:text-[var(--brand)]"
            >
              {linkedStation.name}
              {linkedStation.tentative ? "(가칭)" : ""} 보기 →
            </button>
          )}
        </div>
        <p className="mt-0.5 text-[12px] font-bold leading-snug text-[var(--text)]">
          {zone.linkedTransitNote}
        </p>
      </div>

      {/* 사업 개요 및 핵심 포인트 */}
      <p className="mt-2.5 text-[12px] leading-relaxed text-[var(--text-muted)]">
        {zone.summary}
      </p>
      <div className="mt-2 flex flex-wrap gap-1">
        {zone.highlights.map((h) => (
          <span
            key={h}
            className="rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text)]"
          >
            {h}
          </span>
        ))}
      </div>

      {/* 의왕 9대 개발지구 빠른 이동 */}
      <div className="mt-3">
        <div className="mb-1.5 text-[11px] font-extrabold text-[var(--text-muted)]">
          의왕시 주요 개발지구 ({UIWANG_DEV_ZONES.length}곳)
        </div>
        <div className="flex flex-wrap gap-1">
          {UIWANG_DEV_ZONES.map((z) => {
            const active = z.id === zone.id;
            return (
              <button
                key={z.id}
                type="button"
                onClick={() => onSelectZone(z)}
                className={`press inline-flex items-center gap-1 rounded-[var(--radius-full)] border px-2 py-0.5 text-[11px] font-bold transition ${
                  active
                    ? "border-transparent text-white shadow-xs"
                    : "border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-muted)] hover:text-[var(--text)]"
                }`}
                style={active ? { background: z.color } : undefined}
              >
                <span
                  aria-hidden
                  className="inline-block h-1.5 w-1.5 rounded-full"
                  style={{ background: active ? "#ffffff" : z.color }}
                />
                <span>{z.shortName}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-3 flex gap-2">
        <a
          href={`https://map.kakao.com/link/to/${encodeURIComponent(zone.shortName)},${zone.center.lat},${zone.center.lng}`}
          target="_blank"
          rel="noreferrer noopener"
          className="brand-fill press inline-flex min-h-[42px] flex-1 items-center justify-center rounded-[var(--radius-full)] border text-[length:var(--text-sm)] font-bold"
        >
          카카오맵 위치 보기 ↗
        </a>
      </div>

      <p className="mt-2 text-[10.5px] text-[var(--text-faint)]">
        ※ 표시된 구역 경계는 국토부·LH·의왕시 발표 기준 개략 위치이며, 지구계획 변경에 따라 조정될 수 있습니다.
      </p>
    </MapCard>
  );
}
