"use client";

import { Section, Skeleton, LiveDot, Unavailable, hhmm } from "@/components/ui";
import Icon from "@/components/Icon";
import { weatherIcon } from "@/lib/format";
import { dewPointCelsius, humidityInfoFromPct } from "@/lib/humidity";
import { beaufortFromMps, windCardinal16Ko, windFlowToDeg } from "@/lib/wind";
import type { WeatherPayload, ApiEnvelope } from "@/lib/types";

const RING_C = 2 * Math.PI * 20;

export default function WeatherPanel({
  res,
  isLoading,
  error,
}: {
  res?: ApiEnvelope<WeatherPayload>;
  isLoading: boolean;
  error?: unknown;
}) {
  const d = res?.data;
  const alerts = d?.alerts ?? [];
  const hasHumidity = typeof d?.now?.humidity === "number" && Number.isFinite(d.now.humidity);
  const humidityVal = hasHumidity ? Math.max(0, Math.min(100, Math.round(d!.now!.humidity!))) : null;
  const humInfo = humidityInfoFromPct(humidityVal);
  const dewPoint = dewPointCelsius(d?.now?.temp, humidityVal);
  const windInfo = beaufortFromMps(d?.now?.windSpeed);
  const windFlowDeg = windFlowToDeg(d?.now?.windDir);
  const windDirKo = windCardinal16Ko(d?.now?.windDir);
  const windKmh =
    typeof d?.now?.windSpeed === "number" ? Math.round(d.now.windSpeed * 3.6) : null;

  return (
    <Section title="날씨" right={<LiveDot live={d?.source === "kma" && !!d?.now} />}>
      {isLoading && !d ? (
        <Skeleton rows={2} />
      ) : !d?.now ? (
        <Unavailable reason={res?.notice} error={error} />
      ) : (
        <>
          {alerts.length > 0 && (
            <ul className="mb-3 space-y-1.5">
              {alerts.map((a) => {
                const isWarn = a.level === "warning";
                return (
                  <li
                    key={a.kind}
                    className="rounded-[var(--radius)] border-2 border-[var(--ink)] px-3 py-2 shadow-[var(--shadow-sm)]"
                    style={{
                      background: isWarn ? "var(--danger-soft)" : "var(--warn-soft)",
                      color: isWarn ? "var(--danger)" : "var(--warn)",
                    }}
                  >
                    <p className="text-[length:var(--text-xs)] font-extrabold">
                      <span aria-hidden>⚠ </span>
                      {a.kind} 발효 중
                    </p>
                    {a.since && (
                      <p className="mt-0.5 text-[length:var(--text-2xs)] font-semibold opacity-85">
                        {new Date(a.since).toLocaleString("ko-KR", {
                          month: "numeric",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                          hour12: false,
                          timeZone: "Asia/Seoul",
                        })}{" "}
                        발표 · 기상청
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {d.now && (
            <div className="mb-3 space-y-2.5">
              <div className="flex items-center gap-3">
                <span aria-hidden className="text-4xl leading-none">
                  {weatherIcon(d.now.sky, d.now.precipitation)}
                </span>
                <div className="flex-1">
                  <div className="flex items-baseline gap-1.5">
                    <span className="tnum text-3xl font-bold tracking-tight">
                      {d.now.temp ?? "-"}
                    </span>
                    <span className="text-lg text-[var(--text-muted)]">°C</span>
                    <span className="ml-1 text-[length:var(--text-xs)] text-[var(--text-muted)]">
                      {d.now.precipitation !== "없음" ? d.now.precipitation : d.now.sky}
                    </span>
                  </div>
                  <div className="mt-0.5 flex flex-wrap gap-3 text-[length:var(--text-xs)] text-[var(--text-muted)]">
                    <span>습도 {d.now.humidity ?? "-"}%</span>
                    <span>강수 {d.now.rain1h ?? 0}mm</span>
                  </div>
                </div>
              </div>

              {/* 실시간 상대습도 게이지 카드 */}
              <div className="flex items-center gap-3 rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface-2)] px-3 py-2">
                <div className="relative h-12 w-12 shrink-0">
                  <svg viewBox="0 0 48 48" className="h-full w-full" aria-hidden="true">
                    <circle
                      cx="24"
                      cy="24"
                      r="20"
                      fill="none"
                      stroke="currentColor"
                      strokeOpacity="0.14"
                      strokeWidth="3.2"
                    />
                    <circle
                      cx="24"
                      cy="24"
                      r="20"
                      fill="none"
                      stroke={humInfo.color}
                      strokeWidth="3.2"
                      strokeLinecap="round"
                      strokeDasharray={`${((humidityVal ?? 0) / 100) * RING_C} ${RING_C}`}
                      transform="rotate(-90 24 24)"
                      opacity={humidityVal != null ? 0.92 : 0}
                    />
                    <path
                      d="M24 15.5c-2.6 3.5-5.2 6.4-5.2 9.3a5.2 5.2 0 0 0 10.4 0c0-2.9-2.6-5.8-5.2-9.3Z"
                      fill={humInfo.color}
                      fillOpacity="0.2"
                      stroke={humInfo.color}
                      strokeWidth="1.7"
                      strokeLinejoin="round"
                    />
                  </svg>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="tnum text-[13px] font-extrabold text-[var(--text)]">
                      상대습도 {humidityVal != null ? `${humidityVal}%` : "-"}
                    </span>
                    {humidityVal != null && (
                      <span
                        className="rounded-full px-1.5 py-0.5 text-[10px] font-extrabold text-white"
                        style={{ background: humInfo.color }}
                      >
                        {humInfo.label}
                      </span>
                    )}
                  </div>
                  <p className="tnum mt-0.5 text-[11.5px] font-semibold text-[var(--text-muted)]">
                    {dewPoint != null ? `이슬점 ${dewPoint}°C · ` : ""}쾌적 기준 40~60%
                  </p>
                </div>
              </div>

              {/* 실시간 풍향·풍속 컴퍼스 시각화 카드 */}
              <div className="flex items-center gap-3 rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface-2)] px-3 py-2">
                <div className="relative h-12 w-12 shrink-0">
                  <svg viewBox="0 0 48 48" className="h-full w-full" aria-hidden="true">
                    <circle
                      cx="24"
                      cy="24"
                      r="20"
                      fill="none"
                      stroke="currentColor"
                      strokeOpacity="0.16"
                      strokeWidth="1.5"
                    />
                    <circle
                      cx="24"
                      cy="24"
                      r="20"
                      fill="none"
                      stroke={windInfo.color}
                      strokeOpacity="0.55"
                      strokeWidth="2"
                      strokeDasharray="4 4"
                    />
                    <text x="24" y="10" textAnchor="middle" fontSize="6.5" fontWeight="800" fill="currentColor" opacity="0.55">N</text>
                    <text x="40" y="26.5" textAnchor="middle" fontSize="6" fontWeight="700" fill="currentColor" opacity="0.4">E</text>
                    <text x="24" y="42.5" textAnchor="middle" fontSize="6" fontWeight="700" fill="currentColor" opacity="0.4">S</text>
                    <text x="8" y="26.5" textAnchor="middle" fontSize="6" fontWeight="700" fill="currentColor" opacity="0.4">W</text>
                    <g transform={`rotate(${windFlowDeg} 24 24)`}>
                      <line
                        x1="24"
                        y1="34"
                        x2="24"
                        y2="14"
                        stroke={windInfo.color}
                        strokeWidth="2.4"
                        strokeLinecap="round"
                      />
                      <path
                        d="M24 10.5L28.8 18.8L24 16.5L19.2 18.8L24 10.5Z"
                        fill={windInfo.color}
                      />
                    </g>
                  </svg>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[13px] font-extrabold text-[var(--text)]">
                      {windDirKo}
                    </span>
                    <span
                      className="rounded-full px-1.5 py-0.5 text-[10px] font-extrabold text-white"
                      style={{ background: windInfo.color }}
                    >
                      {windInfo.label}
                    </span>
                  </div>
                  <p className="tnum mt-0.5 text-[11.5px] font-semibold text-[var(--text-muted)]">
                    풍속 {d.now.windSpeed ?? "-"} m/s
                    {windKmh != null ? ` (${windKmh} km/h)` : ""}
                    {d.now.windDir != null ? ` · ${Math.round(d.now.windDir)}°` : ""}
                  </p>
                </div>
              </div>
            </div>
          )}

          {!!d.forecast.length && (
            <div className="thin-scroll -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
              {d.forecast.map((f) => (
                <div
                  key={f.time}
                  className="flex min-w-[64px] shrink-0 flex-col items-center gap-1 rounded-[var(--radius)] bg-[var(--surface-2)] px-2 py-2"
                >
                  <span className="text-[length:var(--text-2xs)] font-semibold text-[var(--text-muted)]">
                    {hhmm(f.time)}
                  </span>
                  <span aria-hidden className="text-lg leading-none">
                    {weatherIcon(f.sky, f.precipitation)}
                  </span>
                  <span className="tnum text-[length:var(--text-sm)] font-bold">
                    {f.temp ?? "-"}°
                  </span>
                  {f.humidity != null && (
                    <span
                      title={`예상 습도 ${Math.round(f.humidity)}%`}
                      className="tnum inline-flex items-center gap-0.5 text-[11px] font-semibold text-[var(--text-muted)]"
                    >
                      <span
                        aria-hidden
                        className="inline-flex"
                        style={{ color: humidityInfoFromPct(f.humidity).color }}
                      >
                        <Icon name="droplet" size={10.5} strokeWidth={2} />
                      </span>
                      <span>{Math.round(f.humidity)}%</span>
                    </span>
                  )}
                  <span className="tnum text-[11px] font-semibold text-[var(--info)]">
                    {f.pop != null && f.pop > 0 ? `강수 ${f.pop}%` : "\u00a0"}
                  </span>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </Section>
  );
}
