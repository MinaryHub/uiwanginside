"use client";

import { overallGrade } from "@/lib/air";
import Icon, { weatherIconName } from "@/components/Icon";
import type {
  ApiEnvelope,
  WeatherPayload,
  AirPayload,
  TrafficPayload,
  AirGrade,
} from "@/lib/types";

/** 요약줄 칸. 필터 바와 겹치지 않는 기상·대기·긴급 사고만 간결하게 표시한다 */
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
          ? "bg-[var(--ink)] text-white dark:bg-[var(--brand)] dark:text-[#1a1626]"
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
 * 지도에 직접 표시되지 않는 날씨·미세먼지와 긴급 돌발사고(발생 시)만 남겼다.
 */
export default function SummaryStrip({
  weather,
  air,
  traffic,
  openTab,
  onOpenInfo,
}: {
  weather?: ApiEnvelope<WeatherPayload>;
  air?: ApiEnvelope<AirPayload>;
  traffic?: ApiEnvelope<TrafficPayload>;
  openTab: InfoTab | null;
  onOpenInfo: (tab: InfoTab) => void;
}) {
  const now = weather?.data.now;
  const grade = overallGrade(air?.data.stations ?? []);
  const accidents = traffic?.data.incidents.filter((i) => i.kind === "accident").length ?? 0;
  const alerts = weather?.data.alerts ?? [];
  const wIcon = weatherIconName(now?.sky ?? "", now?.precipitation ?? "없음");

  if (alerts.length === 0 && now?.temp == null && !grade && accidents === 0) {
    return null;
  }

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

      {now?.temp != null && (
        <VitalButton
          active={openTab === "weather"}
          onClick={() => onOpenInfo("weather")}
          title="날씨 상세 보기"
        >
          <Icon name={wIcon} size={15} strokeWidth={1.75} />
          <span>{now.temp}°</span>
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
