"use client";

import MapCard from "@/components/MapCard";
import {
  FUTURE_RAIL_LINES,
  FUTURE_RAIL_LINE_MAP,
  FUTURE_RAIL_STATIONS,
  type FutureRailLineId,
  type FutureRailStation,
} from "@/lib/futureRail";

/**
 * 의왕 미래 광역철도망 (GTX-C · 인동선 · 월판선) 역·노선 상세 카드.
 */
export default function FutureRailCard({
  station,
  lineId,
  onSelectStation,
  onSelectLine,
  onClose,
}: {
  station?: FutureRailStation | null;
  lineId?: FutureRailLineId | null;
  onSelectStation: (st: FutureRailStation) => void;
  onSelectLine: (id: FutureRailLineId) => void;
  onClose: () => void;
}) {
  const activeLineId: FutureRailLineId = station?.primaryLineId ?? lineId ?? "indong";
  const line = FUTURE_RAIL_LINE_MAP[activeLineId];
  const lineStations = FUTURE_RAIL_STATIONS.filter((s) => s.lineIds.includes(activeLineId));

  const title = station
    ? `${station.name}${station.tentative ? " (가칭)" : ""}`
    : line.name;
  const subtitle = station
    ? `${station.dong} · ${station.locationHint}`
    : `${line.corridor}`;

  return (
    <MapCard
      title={title}
      accent={line.color}
      subtitle={subtitle}
      headerExtra={
        <div className="flex flex-wrap items-center gap-1">
          {(station ? station.lineIds : [activeLineId]).map((lid) => {
            const l = FUTURE_RAIL_LINE_MAP[lid];
            return (
              <span
                key={lid}
                className="rounded-full px-2 py-0.5 text-[10.5px] font-extrabold text-white"
                style={{ background: l.color }}
              >
                {l.badge}
              </span>
            );
          })}
        </div>
      }
      share={
        station
          ? {
              title: `${title} · 의왕 미래 철도`,
              text: `${line.shortName} · ${line.targetOpen} · ${station.commuteNote}`,
              lat: station.lat,
              lng: station.lng,
            }
          : undefined
      }
      onClose={onClose}
    >
      {/* 노선 선택 탭 (GTX-C / 인동선 / 월판선 빠른 비교) */}
      <div className="mt-2.5 flex items-center gap-1 rounded-[var(--radius)] bg-[var(--surface-2)] p-1">
        {FUTURE_RAIL_LINES.map((l) => {
          const active = l.id === activeLineId;
          return (
            <button
              key={l.id}
              type="button"
              onClick={() => onSelectLine(l.id)}
              className={`press flex-1 rounded-lg py-1.5 text-[11.5px] font-extrabold transition ${
                active
                  ? "text-white shadow-sm"
                  : "text-[var(--text-muted)] hover:text-[var(--text)]"
              }`}
              style={active ? { background: l.color } : undefined}
            >
              {l.shortName}
            </button>
          );
        })}
      </div>

      {/* 사업 현황 · 개통 목표 · 진행 바 */}
      <div className="mt-2.5 rounded-[var(--radius)] bg-[var(--surface-2)] p-2.5">
        <div className="flex items-center justify-between gap-2 text-[11.5px]">
          <span className="font-extrabold text-[var(--text)]">{line.status}</span>
          <span className="tnum font-bold" style={{ color: line.color }}>
            {line.targetOpen}
          </span>
        </div>
        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
          <div
            className="h-full rounded-full transition-all"
            style={{ width: `${line.progressPct}%`, background: line.color }}
          />
        </div>
        <div className="mt-1.5 flex items-center justify-between text-[10.5px] font-semibold text-[var(--text-muted)]">
          <span>{line.startedAt}</span>
          <span className="tnum">총연장 {line.lengthKm}km</span>
        </div>
      </div>

      {/* 핵심 통근 단축 효과 */}
      <div
        className="mt-2.5 rounded-[var(--radius)] border px-3 py-2 text-[12px] font-bold"
        style={{
          borderColor: `${line.color}40`,
          background: `${line.color}12`,
          color: "var(--text)",
        }}
      >
        <div className="text-[10.5px] font-extrabold" style={{ color: line.color }}>
          개통 효과
        </div>
        <p className="mt-0.5 leading-snug">
          {station ? station.commuteNote : line.commuteEffect}
        </p>
      </div>

      {/* 역·노선 상세 설명 */}
      <p className="mt-2.5 text-[12px] leading-relaxed text-[var(--text-muted)]">
        {station ? station.summary : line.note}
      </p>

      {/* 환승 연계 */}
      {station && station.transfers.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1">
          <span className="text-[11px] font-bold text-[var(--text-faint)]">환승 연계</span>
          {station.transfers.map((tr) => (
            <span
              key={tr}
              className="rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-2 py-0.5 text-[11px] font-bold text-[var(--text)]"
            >
              {tr}
            </span>
          ))}
        </div>
      )}

      {/* 이 노선의 의왕·인접 정차역 빠른 이동 */}
      <div className="mt-3">
        <div className="mb-1.5 text-[11px] font-extrabold text-[var(--text-muted)]">
          {line.shortName} 의왕권 정차역
        </div>
        <div className="flex flex-wrap gap-1.5">
          {lineStations.map((st) => {
            const isCurrent = station?.id === st.id;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => onSelectStation(st)}
                className={`press inline-flex items-center gap-1 rounded-[var(--radius-full)] border px-2.5 py-1 text-[11.5px] font-bold transition ${
                  isCurrent
                    ? "border-transparent text-white shadow-sm"
                    : "border-[var(--border)] bg-[var(--surface-2)] text-[var(--text)] hover:border-[var(--brand)]/50"
                }`}
                style={isCurrent ? { background: line.color } : undefined}
              >
                <span
                  aria-hidden
                  className="inline-block h-1.5 w-1.5 rounded-full"
                  style={{ background: isCurrent ? "#ffffff" : line.color }}
                />
                <span>
                  {st.name}
                  {st.tentative ? "(가칭)" : ""}
                </span>
                {!st.inUiwang && (
                  <span className="text-[10px] opacity-75">인접</span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <p className="mt-2.5 text-[10.5px] text-[var(--text-faint)]">
        ※ 가칭 역명·개통 목표는 국토교통부·국가철도공단 사업 추진 현황에 따라 변동될 수 있습니다.
      </p>
    </MapCard>
  );
}
