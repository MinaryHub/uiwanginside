"use client";

import MapCard from "@/components/MapCard";
import { computeHikingCondition } from "@/lib/outdoorIndex";
import { UIWANG_TRAILS, type UiwangTrail } from "@/lib/uiwang-trails";
import type { AirPayload, WeatherNow } from "@/lib/types";

function formatDuration(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `약 ${m}분`;
  if (m === 0) return `약 ${h}시간`;
  return `약 ${h}시간 ${m}분`;
}

/** 실측 DEM 고도 단면 SVG 차트 */
function ElevationProfileChart({
  profile,
  color,
  minEleM,
  maxEleM,
}: {
  profile: [number, number][];
  color: string;
  minEleM: number;
  maxEleM: number;
}) {
  if (profile.length < 2) return null;
  const W = 280;
  const H = 74;
  const padL = 6;
  const padR = 6;
  const padT = 12;
  const padB = 16;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const maxKm = Math.max(0.1, profile[profile.length - 1][0]);
  const spanEle = Math.max(25, maxEleM - minEleM);
  const lo = Math.max(0, minEleM - spanEle * 0.12);
  const hi = maxEleM + spanEle * 0.12;

  const pts = profile.map(([km, ele]) => {
    const x = padL + (km / maxKm) * plotW;
    const y = padT + (1 - (ele - lo) / (hi - lo)) * plotH;
    return [x, y, km, ele] as const;
  });

  const linePath = pts
    .map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`)
    .join(" ");
  const areaPath = `${linePath} L${pts[pts.length - 1][0].toFixed(1)},${(padT + plotH).toFixed(1)} L${pts[0][0].toFixed(1)},${(padT + plotH).toFixed(1)} Z`;

  // 최고점 인덱스
  let peakIdx = 0;
  for (let i = 1; i < pts.length; i++) {
    if (pts[i][3] > pts[peakIdx][3]) peakIdx = i;
  }
  const peak = pts[peakIdx];
  const peakAnchor = peak[0] > W * 0.78 ? "end" : peak[0] < W * 0.22 ? "start" : "middle";

  return (
    <div className="mt-2.5 rounded-[var(--radius)] bg-[var(--surface-2)] px-2.5 py-2">
      <div className="mb-1 flex items-center justify-between text-[10.5px] font-bold text-[var(--text-muted)]">
        <span>실측 고도 단면 (DEM)</span>
        <span className="tnum">
          {minEleM}m ~ {maxEleM}m
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-[74px] w-full" aria-label="코스 고도 단면도">
        <defs>
          <linearGradient id={`trail-grad-${color.replace("#", "")}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.35" />
            <stop offset="100%" stopColor={color} stopOpacity="0.03" />
          </linearGradient>
        </defs>
        <line
          x1={padL}
          y1={padT + plotH}
          x2={W - padR}
          y2={padT + plotH}
          stroke="currentColor"
          strokeOpacity="0.14"
          strokeWidth="1"
        />
        <path d={areaPath} fill={`url(#trail-grad-${color.replace("#", "")})`} />
        <path
          d={linePath}
          fill="none"
          stroke={color}
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx={peak[0]} cy={peak[1]} r="3.4" fill={color} stroke="#ffffff" strokeWidth="1.2" />
        <text
          x={peak[0]}
          y={Math.max(9, peak[1] - 5)}
          textAnchor={peakAnchor}
          fontSize="9"
          fontWeight="800"
          fill={color}
        >
          최고 {peak[3]}m
        </text>
        <text x={padL} y={H - 2} fontSize="8.5" fontWeight="600" fill="currentColor" opacity="0.55">
          0 km
        </text>
        <text
          x={W / 2}
          y={H - 2}
          textAnchor="middle"
          fontSize="8.5"
          fontWeight="600"
          fill="currentColor"
          opacity="0.55"
        >
          {(maxKm / 2).toFixed(1)} km
        </text>
        <text
          x={W - padR}
          y={H - 2}
          textAnchor="end"
          fontSize="8.5"
          fontWeight="600"
          fill="currentColor"
          opacity="0.55"
        >
          {maxKm.toFixed(1)} km
        </text>
      </svg>
    </div>
  );
}

/**
 * 의왕 4대 산 · 2대 호수 3D 등산·산책로 상세 카드.
 *
 * 실측 고도 단면도(DEM)와 기상청·에어코리아·천문 일몰 시각을 조합한
 * 실시간 산행·산책 적합도를 함께 보여준다.
 */
export default function TrailCard({
  trail,
  weather,
  air,
  onSelectTrail,
  onClose,
}: {
  trail: UiwangTrail;
  weather?: WeatherNow | null;
  air?: AirPayload | null;
  onSelectTrail: (t: UiwangTrail) => void;
  onClose: () => void;
}) {
  const cond = computeHikingCondition(weather, air, trail.kind, trail.summitEleM);

  return (
    <MapCard
      title={trail.name}
      accent={trail.color}
      subtitle={`${trail.dong} · ${trail.kind === "lake" ? "호수 수변 산책로" : "산악 등산로"}`}
      headerExtra={
        <span
          className="rounded-full px-2 py-0.5 text-[10.5px] font-extrabold text-white"
          style={{ background: trail.color }}
        >
          {trail.difficulty}
        </span>
      }
      share={{
        title: `${trail.name} · 의왕 인사이드`,
        text: `${trail.distanceKm}km · ${formatDuration(trail.durationMin)} · 최고 ${trail.summitEleM}m`,
        lat: trail.anchor.lat,
        lng: trail.anchor.lng,
      }}
      onClose={onClose}
    >
      {/* 핵심 제원 3칸 */}
      <div className="mt-2.5 grid grid-cols-3 gap-1.5">
        <div className="rounded-[var(--radius)] bg-[var(--surface-2)] px-2 py-2 text-center">
          <div className="text-[10.5px] font-bold text-[var(--text-faint)]">코스 거리</div>
          <div className="tnum mt-0.5 text-[14px] font-extrabold text-[var(--text)]">
            {trail.distanceKm} km
          </div>
        </div>
        <div className="rounded-[var(--radius)] bg-[var(--surface-2)] px-2 py-2 text-center">
          <div className="text-[10.5px] font-bold text-[var(--text-faint)]">소요 시간</div>
          <div className="tnum mt-0.5 text-[13.5px] font-extrabold text-[var(--text)]">
            {formatDuration(trail.durationMin)}
          </div>
        </div>
        <div className="rounded-[var(--radius)] bg-[var(--surface-2)] px-2 py-2 text-center">
          <div className="text-[10.5px] font-bold text-[var(--text-faint)]">
            {trail.kind === "mountain" ? "정상 · 상승" : "누적 상승"}
          </div>
          <div className="tnum mt-0.5 text-[13.5px] font-extrabold text-[var(--text)]">
            {trail.kind === "mountain" ? `${trail.summitEleM}m` : `+${trail.gainM}m`}
          </div>
        </div>
      </div>

      {/* 실시간 산행·산책 기상 적합도 */}
      <div
        className="mt-2.5 rounded-[var(--radius)] border px-3 py-2"
        style={{
          borderColor: `${cond.color}40`,
          background: `${cond.color}12`,
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5">
            <span
              className="rounded-full px-2 py-0.5 text-[10.5px] font-extrabold text-white"
              style={{ background: cond.color }}
            >
              지금 {trail.kind === "lake" ? "산책" : "산행"} {cond.grade}
            </span>
            {cond.summitTempC != null && (
              <span className="tnum text-[11.5px] font-extrabold text-[var(--text)]">
                {trail.kind === "mountain" ? `정상 추정 ${cond.summitTempC}°C` : `현재 ${cond.summitTempC}°C`}
              </span>
            )}
          </div>
          <span className="tnum text-[11px] font-semibold text-[var(--text-muted)]">
            {cond.sunsetNote}
          </span>
        </div>
        <p className="mt-1 text-[11.5px] font-semibold text-[var(--text-muted)]">{cond.tip}</p>
      </div>

      {/* 실측 고도 단면도 */}
      <ElevationProfileChart
        profile={trail.profile}
        color={trail.color}
        minEleM={trail.minEleM}
        maxEleM={trail.maxEleM}
      />

      {/* 코스 소개 & 포인트 */}
      <p className="mt-2.5 text-[12px] leading-relaxed text-[var(--text-muted)]">{trail.summary}</p>
      <div className="mt-2 flex flex-wrap gap-1">
        {trail.highlights.map((h) => (
          <span
            key={h}
            className="rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text)]"
          >
            {h}
          </span>
        ))}
      </div>
      <p className="mt-2 text-[11px] font-semibold text-[var(--text-faint)]">
        접근 · {trail.accessTip}
      </p>

      {/* 다른 의왕 코스 바로가기 */}
      <div className="mt-2.5 flex flex-wrap gap-1">
        {UIWANG_TRAILS.map((t) => {
          const active = t.id === trail.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => onSelectTrail(t)}
              className={`press rounded-[var(--radius-full)] border px-2 py-0.5 text-[11px] font-bold transition ${
                active
                  ? "border-transparent text-white"
                  : "border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-muted)] hover:text-[var(--text)]"
              }`}
              style={active ? { background: t.color } : undefined}
            >
              {t.shortName}
            </button>
          );
        })}
      </div>

      <div className="mt-3 flex gap-2">
        <a
          href={`https://map.kakao.com/link/to/${encodeURIComponent(trail.shortName)},${trail.anchor.lat},${trail.anchor.lng}`}
          target="_blank"
          rel="noreferrer noopener"
          className="brand-fill press inline-flex min-h-[42px] flex-1 items-center justify-center rounded-[var(--radius-full)] border text-[length:var(--text-sm)] font-bold"
        >
          카카오맵 길찾기 ↗
        </a>
      </div>
    </MapCard>
  );
}
