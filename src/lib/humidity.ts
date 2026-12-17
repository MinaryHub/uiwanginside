/**
 * 기상청 상대습도(REH, 0~100%) 쾌적도 등급 및 이슬점 계산 유틸리티.
 */

export interface HumidityInfo {
  label: "매우 건조" | "건조" | "쾌적" | "다소 습함" | "습함";
  color: string;
}

/** 상대습도(%) → 생활 쾌적도 등급 및 시각화 색상 */
export function humidityInfoFromPct(pct: number | null | undefined): HumidityInfo {
  const v = typeof pct === "number" && Number.isFinite(pct) ? Math.max(0, Math.min(100, pct)) : 50;
  if (v < 30) return { label: "매우 건조", color: "#ea580c" };
  if (v < 40) return { label: "건조", color: "#d97706" };
  if (v <= 60) return { label: "쾌적", color: "#0d9488" };
  if (v <= 75) return { label: "다소 습함", color: "#0284c7" };
  return { label: "습함", color: "#2563eb" };
}

/** 기온(°C)과 상대습도(%)로 Magnus 공식 기반 이슬점 온도(°C, 소수 첫째 자리) 산출 */
export function dewPointCelsius(
  tempC: number | null | undefined,
  humidityPct: number | null | undefined,
): number | null {
  if (
    typeof tempC !== "number" ||
    !Number.isFinite(tempC) ||
    typeof humidityPct !== "number" ||
    !Number.isFinite(humidityPct) ||
    humidityPct <= 0 ||
    humidityPct > 100
  ) {
    return null;
  }
  const a = 17.625;
  const b = 243.04;
  const gamma = (a * tempC) / (b + tempC) + Math.log(humidityPct / 100);
  const td = (b * gamma) / (a - gamma);
  return Number.isFinite(td) ? Math.round(td * 10) / 10 : null;
}
