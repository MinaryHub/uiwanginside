/**
 * 의왕시 실시간 야외·천문 활동 지수 (외부 API 추가 호출 없음).
 *
 * 기상청 실황(기온·습도·풍속·하늘·강수), 에어코리아 대기질(PM2.5/통합등급),
 * 천문 계산(astronomy.ts의 일몰 시각·달 밝기)을 결합해
 * 산행·호수 산책 적합도, 정상 추정기온, 백운·왕송호수 노을 지수, 야간 별 관측 지수를 산출한다.
 */

import { overallGrade } from "./air";
import { getUiwangAstronomy, type UiwangAstronomy } from "./astronomy";
import type { AirPayload, WeatherNow } from "./types";

export interface OutdoorScore {
  label: string;
  color: string;
  detail: string;
}

export interface HikingCondition {
  grade: "최적" | "좋음" | "보통" | "주의";
  color: string;
  summitTempC: number | null;
  sunsetNote: string;
  tip: string;
}

/** 의왕 도심 평균 고도(약 75m) 대비 표준 기온 감률(-0.65°C / 100m)로 정상 추정기온 계산 */
export function estimateSummitTemp(cityTempC: number | null | undefined, eleM: number): number | null {
  if (typeof cityTempC !== "number" || !Number.isFinite(cityTempC)) return null;
  const deltaM = Math.max(0, eleM - 75);
  return Math.round((cityTempC - (deltaM / 100) * 0.65) * 10) / 10;
}

function airPenalty(air?: AirPayload | null): { penalty: number; bad: boolean; label: string } {
  const stations = air?.stations ?? [];
  const g = stations.length > 0 ? overallGrade(stations) : null;
  const maxPm25 = stations.reduce(
    (mx, s) => (typeof s.pm25 === "number" && s.pm25 > mx ? s.pm25 : mx),
    -1,
  );
  if (g === "매우나쁨" || maxPm25 > 75) {
    return { penalty: 45, bad: true, label: "초미세먼지 매우나쁨" };
  }
  if (g === "나쁨" || maxPm25 > 35) {
    return { penalty: 28, bad: true, label: "초미세먼지 나쁨" };
  }
  if (g === "보통" || maxPm25 > 15) {
    return { penalty: 8, bad: false, label: "대기 보통" };
  }
  return { penalty: 0, bad: false, label: "공기 맑음" };
}

export function formatSunsetCountdown(astro: UiwangAstronomy, now = new Date()): string {
  const set = astro.sunEvents.set;
  if (!set) return astro.sun.isUp ? "낮 시간" : "야간";
  const diffMin = Math.round((set.getTime() - now.getTime()) / 60_000);
  if (diffMin > 0 && astro.sun.isUp) {
    const h = Math.floor(diffMin / 60);
    const m = diffMin % 60;
    return h > 0 ? `일몰까지 ${h}시간 ${m}분` : `일몰까지 ${m}분`;
  }
  return "일몰 후 · 야간";
}

/** 특정 산악/호수 코스에 맞춘 실시간 산행·산책 적합도 */
export function computeHikingCondition(
  weather: WeatherNow | null | undefined,
  air: AirPayload | null | undefined,
  kind: "lake" | "mountain",
  summitEleM: number,
  now = new Date(),
): HikingCondition {
  const astro = getUiwangAstronomy(now);
  const sunsetNote = formatSunsetCountdown(astro, now);
  const summitTempC = kind === "mountain" ? estimateSummitTemp(weather?.temp, summitEleM) : (weather?.temp ?? null);

  if (!weather) {
    return {
      grade: "보통",
      color: "#64748b",
      summitTempC,
      sunsetNote,
      tip: "기상청 실황을 불러오는 중입니다.",
    };
  }

  let score = 100;
  const reasons: string[] = [];

  const raining = Boolean(weather.precipitation && weather.precipitation !== "없음") || (weather.rain1h ?? 0) > 0;
  if (raining) {
    score -= kind === "mountain" ? 55 : 40;
    reasons.push(`${weather.precipitation !== "없음" ? weather.precipitation : "강수"}로 노면 미끄럼 주의`);
  }

  const ws = weather.windSpeed ?? 0;
  if (ws >= 9) {
    score -= kind === "mountain" ? 35 : 20;
    reasons.push(`강풍 ${ws}m/s`);
  } else if (ws >= 6) {
    score -= kind === "mountain" ? 15 : 8;
    reasons.push(`능선 바람 다소 강함`);
  }

  const refTemp = summitTempC ?? weather.temp;
  if (refTemp != null) {
    if (refTemp <= -6) {
      score -= 28;
      reasons.push(kind === "mountain" ? `정상 영하 ${Math.abs(refTemp)}°C 방한 필수` : `강추위 방한 필수`);
    } else if (refTemp >= 32) {
      score -= 30;
      reasons.push("폭염 수분 보충 필수");
    } else if (refTemp <= 0) {
      score -= 10;
      reasons.push(kind === "mountain" ? "정상 결빙·방풍 유의" : "쌀쌀한 기온");
    }
  }

  const ap = airPenalty(air);
  score -= ap.penalty;
  if (ap.bad) reasons.push(ap.label);

  if (kind === "mountain" && !astro.sun.isUp) {
    score -= 22;
    reasons.push("일몰 후 야간 산행 주의");
  }

  let grade: HikingCondition["grade"];
  let color: string;
  if (score >= 82) {
    grade = "최적";
    color = "#10b981";
  } else if (score >= 64) {
    grade = "좋음";
    color = "#0284c7";
  } else if (score >= 44) {
    grade = "보통";
    color = "#f59e0b";
  } else {
    grade = "주의";
    color = "#e11d48";
  }

  const tip =
    reasons.length > 0
      ? reasons.slice(0, 2).join(" · ")
      : kind === "lake"
        ? `${ap.label} · 호수 수변 산책하기 쾌적합니다.`
        : `${ap.label} · 조망과 기상 여건이 좋습니다.`;

  return { grade, color, summitTempC, sunsetNote, tip };
}

/** 날씨 패널용 3종 야외·천문 실시간 지수 (산행·산책 / 백운·왕송 노을 / 밤하늘 별·달) */
export function computeOutdoorIndices(
  weather: WeatherNow | null | undefined,
  air: AirPayload | null | undefined,
  astro: UiwangAstronomy,
): { walk: OutdoorScore; sunset: OutdoorScore; stargaze: OutdoorScore } {
  const walkCond = computeHikingCondition(weather, air, "lake", 80);
  const ap = airPenalty(air);
  const raining =
    Boolean(weather?.precipitation && weather.precipitation !== "없음") || (weather?.rain1h ?? 0) > 0;
  const sky = weather?.sky ?? "";

  // 1. 백운·왕송호수 노을 지수 (구름 조금/많음 + 맑은 공기에서 산란 노을이 가장 아름다움)
  let sunset: OutdoorScore;
  if (!weather || raining) {
    sunset = { label: "흐림", color: "#64748b", detail: raining ? "강수로 노을 관측 어려움" : "기상 확인 중" };
  } else if (sky.includes("구름") && !ap.bad) {
    sunset = { label: "황금 노을", color: "#ea580c", detail: "적당한 구름·맑은 대기로 노을빛 최적" };
  } else if (sky.includes("맑음") && !ap.bad) {
    sunset = { label: "좋음", color: "#f59e0b", detail: "쾌청한 수평선 · 깔끔한 석양" };
  } else if (sky.includes("흐림") || ap.bad) {
    sunset = { label: "보통", color: "#94a3b8", detail: ap.bad ? "미세먼지로 시정 저하" : "구름층 두꺼움" };
  } else {
    sunset = { label: "좋음", color: "#f59e0b", detail: "백운·왕송호수 일몰 조망 양호" };
  }

  // 2. 밤하늘 별·달 관측 지수 (맑음 + 낮은 미세먼지 + 달 밝기 고려)
  const moonPct = Math.round(astro.moon.fraction * 100);
  let stargaze: OutdoorScore;
  if (!weather || raining || sky.includes("흐림")) {
    stargaze = {
      label: "흐림",
      color: "#64748b",
      detail: raining ? "강수로 관측 불가" : "구름이 많아 별빛 가림",
    };
  } else if (sky.includes("맑음") && !ap.bad) {
    stargaze =
      moonPct > 70 && astro.moon.isUp
        ? { label: "달 관측 최적", color: "#0284c7", detail: `맑은 밤하늘 · 밝은 달(${moonPct}%)` }
        : { label: "맑은 밤하늘", color: "#6366f1", detail: `청명한 대기 · 별·달 관측 최적` };
  } else if (!ap.bad) {
    stargaze = { label: "양호", color: "#0ea5e9", detail: "구름 사이로 달·밝은 별 관측 가능" };
  } else {
    stargaze = { label: "보통", color: "#f59e0b", detail: "미세먼지로 밤하늘 시정 보통" };
  }

  return {
    walk: {
      label: walkCond.grade,
      color: walkCond.color,
      detail: walkCond.tip,
    },
    sunset,
    stargaze,
  };
}
