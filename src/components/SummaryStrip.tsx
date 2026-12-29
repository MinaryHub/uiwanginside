"use client";

import { overallGrade } from "@/lib/air";
import { humidityInfoFromPct } from "@/lib/humidity";
import { beaufortFromMps, windCardinal8Short, windFlowToDeg } from "@/lib/wind";
import Icon, { weatherIconName } from "@/components/Icon";
import type {
  ApiEnvelope,
  WeatherPayload,
  AirPayload,
  TrafficPayload,
  FlightsPayload,
  AirGrade,
} from "@/lib/types";

/** 요약줄 칸. 필터 바와 겹치지 않는 기상·풍향·항공기·대기·긴급 사고만 간결하게 표시한다 */
export type InfoTab = "news" | "weather" | "air" | "traffic" | "medical";

const GRADE_COLOR: Record<AirGrade, string> = {
  좋음: "var(--info)",
  보통: "var(--ok)",
  나쁨: "var(--warn)",
  매우나쁨: "var(--danger)",
};

function VitalButton({
  onClick,
  active,
  title,
  children,
}: {
  onClick: () => void;
  active: boolean;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-pressed={active}
      className={`press flex h-8 shrink-0 items-center gap-1.5 rounded-[var(--radius-full)] px-2.5 text-[13px] font-bold tabular-nums transition ${
        active
          ? "brand-fill"
          : "text-[var(--text)] hover:bg-[var(--surface-2)]"
      }`}
    >
      {children}
    </button>
  );
}

/**
 * 우상단 초간결 실시간 도시 상태 캡슐.
 *
 * 필터 바(버스·교통·의료·충전·공공)와 중복되던 카운터를 모두 제거하고,
 * 지도에 직접 표시되지 않는 날씨·풍향/풍속·의왕 상공 항공기·미세먼지·긴급 사고만 남겼다.
 */
export default function SummaryStrip({
  weather,
  air,
  traffic,
  flights,
  openTab,
  onOpenInfo,
  onFocusFlight,
}: {
  weather?: ApiEnvelope<WeatherPayload>;
  air?: ApiEnvelope<AirPayload>;
  traffic?: ApiEnvelope<TrafficPayload>;
  flights?: ApiEnvelope<FlightsPayload>;
  openTab: InfoTab | null;
  onOpenInfo: (tab: InfoTab) => void;
  onFocusFlight?: () => void;
}) {
  const now = weather?.data.now;
  const grade = overallGrade(air?.data.stations ?? []);
  const accidents = traffic?.data.incidents.filter((i) => i.kind === "accident").length ?? 0;
  const alerts = weather?.data.alerts ?? [];
  const wIcon = weatherIconName(now?.sky ?? "", now?.precipitation ?? "없음");
  const hasHumidity = now?.humidity != null;
  const humInfo = humidityInfoFromPct(now?.humidity);
  const hasWind = now?.windSpeed != null;
  const windFlowDeg = windFlowToDeg(now?.windDir);
  const windShort = windCardinal8Short(now?.windDir);
  const windInfo = beaufortFromMps(now?.windSpeed);
  const flightList = flights?.ok ? flights.data.aircraft : [];
  const overheadFlights = flights?.ok ? flights.data.overheadCount : 0;

  if (
    alerts.length === 0 &&
    now?.temp == null &&
    !hasHumidity &&
    !grade &&
    accidents === 0 &&
    flightList.length === 0
  ) {
    return null;
  }

  const weatherTooltipParts = [
    hasHumidity ? `습도 ${Math.round(now!.humidity!)}% (${humInfo.label})` : "",
    hasWind ? `${windShort}풍 ${now!.windSpeed}m/s · ${windInfo.label}` : "",
  ].filter(Boolean);
  const weatherTitle =
    weatherTooltipParts.length > 0
      ? `날씨·습도·바람 상세 보기 (${weatherTooltipParts.join(" · ")})`
      : "날씨 상세 보기";

  return (
    <div className="glass pointer-events-auto hidden h-11 items-center gap-0.5 rounded-[var(--radius-full)] px-1.5 sm:flex sm:h-12">
      {alerts.map((a) => (
        <VitalButton
          key={a.kind}
          active={openTab === "weather"}
          onClick={() => onOpenInfo("weather")}
          title={`${a.kind} 발효 중 · 기상청`}
        >
          <span
            className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[11px] font-extrabold text-white"
            style={{ background: a.level === "warning" ? "var(--danger)" : "var(--warn)" }}
          >
            <Icon name="alert" size={12} strokeWidth={2} />
            {a.kind}
          </span>
        </VitalButton>
      ))}

      {(now?.temp != null || hasHumidity) && (
        <VitalButton
          active={openTab === "weather"}
          onClick={() => onOpenInfo("weather")}
          title={weatherTitle}
        >
          <Icon name={wIcon} size={15} strokeWidth={1.75} />
          {now?.temp != null && <span>{now.temp}°</span>}
          {hasHumidity && (
            <span
              className={`${
                now?.temp != null ? "ml-0.5 border-l border-[var(--line)] pl-1.5" : ""
              } inline-flex items-center gap-1 text-[11.5px] font-bold`}
            >
              <span
                aria-hidden
                className="inline-flex shrink-0"
                style={openTab === "weather" ? undefined : { color: humInfo.color }}
              >
                <Icon name="droplet" size={12.5} strokeWidth={2} />
              </span>
              <span
                className={`hidden 2xl:inline ${
                  openTab === "weather" ? "opacity-90" : "text-[var(--text-muted)]"
                }`}
              >
                습도
              </span>
              <span>{Math.round(now!.humidity!)}%</span>
            </span>
          )}
          {hasWind && (
            <span className="ml-0.5 hidden items-center gap-1 border-l border-[var(--line)] pl-1.5 text-[11.5px] font-bold 2xl:inline-flex">
              <svg
                width="13"
                height="13"
                viewBox="0 0 16 16"
                aria-hidden="true"
                className="shrink-0 transition-transform duration-500"
                style={{
                  transform: `rotate(${windFlowDeg}deg)`,
                  color: openTab === "weather" ? "currentColor" : windInfo.color,
                }}
              >
                <path
                  d="M8 1.5L12.5 13.5L8 10.6L3.5 13.5L8 1.5Z"
                  fill="currentColor"
                />
              </svg>
              <span className={openTab === "weather" ? "opacity-90" : "text-[var(--text-muted)]"}>
                {windShort}
              </span>
              <span>{now.windSpeed}m/s</span>
            </span>
          )}
        </VitalButton>
      )}

      {flightList.length > 0 && onFocusFlight && (
        <VitalButton
          active={false}
          onClick={onFocusFlight}
          title={
            overheadFlights > 0
              ? `의왕시 상공 통과 중 ${overheadFlights}편 포함 총 ${flightList.length}편 보기`
              : `의왕 상공 진입 항로 ${flightList.length}편 보기`
          }
        >
          <span className="relative flex h-2 w-2 items-center justify-center">
            {overheadFlights > 0 && (
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-sky-400 opacity-75" />
            )}
            <span
              className="relative inline-flex h-2 w-2 rounded-full"
              style={{ background: overheadFlights > 0 ? "#0284c7" : "#38bdf8" }}
            />
          </span>
          <svg
            width="13"
            height="13"
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
            className="text-sky-600 dark:text-sky-400"
          >
            <path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5Z" />
          </svg>
          <span>{flightList.length}</span>
        </VitalButton>
      )}

      {grade && (
        <VitalButton
          active={openTab === "air"}
          onClick={() => onOpenInfo("air")}
          title="미세먼지 상세 보기"
        >
          <span className={openTab === "air" ? "opacity-80" : "font-medium text-[var(--text-muted)]"}>
            대기
          </span>
          <span style={openTab === "air" ? undefined : { color: GRADE_COLOR[grade] }}>{grade}</span>
        </VitalButton>
      )}

      {traffic?.ok && accidents > 0 && (
        <VitalButton
          active={openTab === "traffic"}
          onClick={() => onOpenInfo("traffic")}
          title="실시간 사고·돌발 상세 보기"
        >
          <span
            className="h-1.5 w-1.5 rounded-full"
            style={{ background: openTab === "traffic" ? "currentColor" : "var(--danger)" }}
            aria-hidden
          />
          <span style={openTab === "traffic" ? undefined : { color: "var(--danger)" }}>
            사고 {accidents}
          </span>
        </VitalButton>
      )}
    </div>
  );
}
