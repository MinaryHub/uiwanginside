"use client";

import { useEffect, useState } from "react";
import { Section, Skeleton, LiveDot, Unavailable, hhmm } from "@/components/ui";
import Icon, { weatherIconName } from "@/components/Icon";
import { azimuthToCardinal8Ko, formatKstHm, getUiwangAstronomy } from "@/lib/astronomy";
import { dewPointCelsius, humidityInfoFromPct } from "@/lib/humidity";
import { computeOutdoorIndices } from "@/lib/outdoorIndex";
import { beaufortFromMps, windCardinal16Ko, windFlowToDeg } from "@/lib/wind";
import type { WeatherPayload, AirPayload, ApiEnvelope } from "@/lib/types";

const RING_C = 2 * Math.PI * 20;

function buildMoonPhaseSvgPath(r: number, fraction: number, waxing: boolean): string {
  const f = Math.max(0, Math.min(1, fraction));
  if (f <= 0.015) return "";
  if (f >= 0.985) {
    return `M 0 ${-r} A ${r} ${r} 0 1 1 0 ${r} A ${r} ${r} 0 1 1 0 ${-r} Z`;
  }
  const rx = Math.max(0.05, r * Math.abs(1 - 2 * f));
  if (waxing) {
    const innerSweep = f < 0.5 ? 0 : 1;
    return `M 0 ${-r} A ${r} ${r} 0 0 1 0 ${r} A ${rx.toFixed(2)} ${r} 0 0 ${innerSweep} 0 ${-r} Z`;
  }
  const innerSweep = f < 0.5 ? 0 : 1;
  return `M 0 ${r} A ${r} ${r} 0 0 1 0 ${-r} A ${rx.toFixed(2)} ${r} 0 0 ${innerSweep} 0 ${r} Z`;
}

export default function WeatherPanel({
  res,
  air,
  isLoading,
  error,
}: {
  res?: ApiEnvelope<WeatherPayload>;
  air?: AirPayload | null;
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
  const [astroNowMs, setAstroNowMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setAstroNowMs(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const astro = getUiwangAstronomy(new Date(astroNowMs));
  const outdoorIdx = computeOutdoorIndices(d?.now, air, astro);
  const sunDir = azimuthToCardinal8Ko(astro.sun.azimuthDeg);
  const moonDir = azimuthToCardinal8Ko(astro.moon.azimuthDeg);
  const moonPhasePath = buildMoonPhaseSvgPath(13, astro.moon.fraction, astro.moon.waxing);
  const moonTiltDeg = Math.round(
    Math.max(-28, Math.min(28, (astro.moon.parallacticAngleRad * 180) / Math.PI * 0.45)),
  );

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
                    className="rounded-[var(--radius)] border px-3 py-2"
                    style={{
                      background: isWarn ? "var(--danger-soft)" : "var(--warn-soft)",
                      borderColor: isWarn
                        ? "color-mix(in srgb, var(--danger) 35%, transparent)"
                        : "color-mix(in srgb, var(--warn) 35%, transparent)",
                      color: isWarn ? "var(--danger)" : "var(--warn)",
                    }}
                  >
                    <p className="flex items-center gap-1.5 text-[12.5px] font-extrabold">
                      <Icon name="alert" size={14} strokeWidth={2.1} className="shrink-0" />
                      <span>{a.kind} 발효 중</span>
                    </p>
                    {a.since && (
                      <p className="mt-0.5 pl-5 text-[11px] font-semibold opacity-85">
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
                <span
                  aria-hidden
                  className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-[var(--brand-soft)]/80 text-[var(--brand)]"
                >
                  <Icon
                    name={weatherIconName(d.now.sky, d.now.precipitation)}
                    size={26}
                    strokeWidth={1.85}
                  />
                </span>
                <div className="flex-1">
                  <div className="flex items-baseline gap-1.5">
                    <span className="tnum text-[32px] font-extrabold leading-none tracking-tight">
                      {d.now.temp ?? "-"}
                    </span>
                    <span className="text-lg font-bold text-[var(--text-muted)]">°C</span>
                    <span className="ml-1 text-[13px] font-semibold text-[var(--text-muted)]">
                      {d.now.precipitation !== "없음" ? d.now.precipitation : d.now.sky}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-3 text-[12px] text-[var(--text-muted)]">
                    <span className="tnum">습도 {d.now.humidity ?? "-"}%</span>
                    <span className="tnum">강수 {d.now.rain1h ?? 0}mm</span>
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

              {/* 실시간 해(일조·그림자) & 달(위상·월출몰) 천문 카드 */}
              {(() => {
                const p = astro.dayProgress;
                const u = p != null ? 1 - p : 0;
                const sunArcX = p != null ? u * u * 6 + 2 * u * p * 24 + p * p * 42 : 24;
                const sunArcY = p != null ? u * u * 26 + 2 * u * p * -2 + p * p * 26 : 30;
                return (
                  <div className="space-y-2 rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface-2)] px-3 py-2.5">
                    <div className="flex items-center gap-3">
                      <div className="relative h-8 w-12 shrink-0">
                        <svg viewBox="0 0 48 34" className="h-full w-full" aria-hidden="true">
                          <line
                            x1="4"
                            y1="26"
                            x2="44"
                            y2="26"
                            stroke="currentColor"
                            strokeOpacity="0.22"
                            strokeWidth="1.2"
                          />
                          <path
                            d="M 6 26 Q 24 -2 42 26"
                            fill="none"
                            stroke="#f59e0b"
                            strokeOpacity="0.45"
                            strokeWidth="1.5"
                            strokeDasharray="2.5 2.5"
                          />
                          {p != null && (
                            <>
                              <circle cx={sunArcX} cy={sunArcY} r="5.8" fill="#fbbf24" fillOpacity="0.26" />
                              <circle cx={sunArcX} cy={sunArcY} r="3.4" fill="#f59e0b" stroke="#fffbeb" strokeWidth="1" />
                            </>
                          )}
                        </svg>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[13px] font-extrabold text-[var(--text)]">해</span>
                          <span
                            className="tnum rounded-full px-1.5 py-0.5 text-[10px] font-extrabold text-white"
                            style={{ background: astro.sun.isUp ? "#ea580c" : "#64748b" }}
                          >
                            {astro.sun.isUp
                              ? `일조 중 · 고도 ${Math.round(astro.sun.altitudeDeg)}°`
                              : "일몰 후 · 야간"}
                          </span>
                          <span className="tnum text-[11px] font-semibold text-[var(--text-muted)]">
                            {sunDir} {Math.round(astro.sun.azimuthDeg)}°
                          </span>
                        </div>
                        <p className="tnum mt-0.5 text-[11.5px] font-semibold text-[var(--text-muted)]">
                          일출 {formatKstHm(astro.sunEvents.rise)} · 남중{" "}
                          {formatKstHm(astro.sunEvents.transit)} · 일몰{" "}
                          {formatKstHm(astro.sunEvents.set)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 border-t border-[var(--line)] pt-2">
                      <div className="relative h-9 w-12 shrink-0">
                        <svg viewBox="0 0 48 34" className="h-full w-full" aria-hidden="true">
                          <circle cx="24" cy="17" r="15.5" fill="#7dd3fc" fillOpacity={astro.moon.isUp ? 0.12 : 0.04} />
                          <circle
                            cx="24"
                            cy="17"
                            r="13"
                            fill="#1e293b"
                            stroke="#94a3b8"
                            strokeOpacity="0.38"
                            strokeWidth="0.9"
                          />
                          {moonPhasePath && (
                            <g transform={`translate(24 17) rotate(${moonTiltDeg})`}>
                              <path d={moonPhasePath} fill="#f1f5f9" />
                            </g>
                          )}
                        </svg>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[13px] font-extrabold text-[var(--text)]">
                            {astro.moon.nameKo}
                          </span>
                          <span
                            className="tnum rounded-full px-1.5 py-0.5 text-[10px] font-extrabold text-white"
                            style={{ background: astro.moon.isUp ? "#0284c7" : "#475569" }}
                          >
                            {Math.round(astro.moon.fraction * 100)}%
                          </span>
                          <span className="tnum text-[11px] font-semibold text-[var(--text-muted)]">
                            {astro.moon.isUp
                              ? `${moonDir} ${Math.round(astro.moon.azimuthDeg)}° · 고도 ${Math.round(astro.moon.altitudeDeg)}°`
                              : "지평선 아래"}
                          </span>
                        </div>
                        <p className="tnum mt-0.5 text-[11.5px] font-semibold text-[var(--text-muted)]">
                          월출 {formatKstHm(astro.moonEvents.rise)} · 월몰{" "}
                          {formatKstHm(astro.moonEvents.set)} · 월령 {astro.moon.ageDays}일
                        </p>
                      </div>
                    </div>

                    {/* 의왕 야외 · 천문 실시간 지수 (산책 · 백운/왕송 노을 · 밤하늘 관측) */}
                    <div className="grid grid-cols-3 gap-1.5 border-t border-[var(--line)] pt-2">
                      {(
                        [
                          { title: "산행·산책", item: outdoorIdx.walk },
                          { title: "호수 노을", item: outdoorIdx.sunset },
                          { title: "별·달 관측", item: outdoorIdx.stargaze },
                        ] as const
                      ).map(({ title, item }) => (
                        <div
                          key={title}
                          title={item.detail}
                          className="rounded-lg bg-[var(--surface)]/75 px-2 py-1.5 text-center"
                        >
                          <div className="text-[10px] font-bold text-[var(--text-faint)]">
                            {title}
                          </div>
                          <div
                            className="mt-0.5 text-[11.5px] font-extrabold leading-tight"
                            style={{ color: item.color }}
                          >
                            {item.label}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}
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
                  <span aria-hidden className="inline-flex text-[var(--brand)]">
                    <Icon
                      name={weatherIconName(f.sky, f.precipitation)}
                      size={17}
                      strokeWidth={1.85}
                    />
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
