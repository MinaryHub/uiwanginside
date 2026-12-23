import type { ResolvedMood } from "./map3d";

/**
 * 의왕시(37.3448°N, 126.9683°E) 실시간 태양·달 천문 계산 및 3D 지도 조명·그림자 해석 유틸리티.
 *
 * - 외부 천문 API 호출 없이 순수 삼각함수로 태양·달의 방위각·고도각·위상·출몰 시각을 계산한다.
 * - 방위각(azimuthDeg)은 정북 0° 시계방향(동 90° · 남 180° · 서 270°) 기준을 사용한다.
 */

export const UIWANG_ASTRO = {
  lat: 37.3448,
  lng: 126.9683,
} as const;

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;
const DAY_MS = 86_400_000;
const J1970 = 2440588;
const J2000 = 2451545;
const OBLIQUITY = 23.4397 * RAD;
const SYNODIC_MONTH = 29.53059;

const CARDINAL_8 = ["북", "북동", "동", "남동", "남", "남서", "서", "북서"] as const;

export interface SunPosition {
  /** 정북 기준 시계방향 방위각 (0~360°) */
  azimuthDeg: number;
  /** 지평선 기준 고도각 (도, 지평선 아래는 음수) */
  altitudeDeg: number;
  /** 일출(-0.833°) 이후 ~ 일몰 이전 여부 */
  isUp: boolean;
}

export interface MoonPosition {
  /** 정북 기준 시계방향 방위각 (0~360°) */
  azimuthDeg: number;
  /** 지평선 기준 고도각 (도, 지평선 아래는 음수) */
  altitudeDeg: number;
  /** 시차각 (rad, 지평선 대비 달 밝은 면 기울기) */
  parallacticAngleRad: number;
  /** 월출(-0.3°) 이후 ~ 월몰 이전 여부 */
  isUp: boolean;
}

export interface MoonIllumination {
  /** 밝은 면 비율 (0~1) */
  fraction: number;
  /** 월령 주기 (0~1, 0/1=신월, 0.25=상현, 0.5=보름, 0.75=하현) */
  phase: number;
  /** 달의 밝은 쪽 위치각 (rad) */
  angleRad: number;
  /** 차오르는 달(초승~보름 직전) 여부 */
  waxing: boolean;
  /** 음력 기준 근사 월령(일) */
  ageDays: number;
  /** 한국어 위상 명칭 */
  nameKo: string;
}

export interface CelestialDayEvents {
  rise: Date | null;
  set: Date | null;
  transit: Date;
  peakAltDeg: number;
}

export interface UiwangAstronomy {
  sun: SunPosition;
  moon: MoonPosition & MoonIllumination;
  sunEvents: CelestialDayEvents;
  moonEvents: CelestialDayEvents;
  /** 일출~일몰 사이 낮 진행률 (0~1), 밤이면 null */
  dayProgress: number | null;
}

export interface CelestialWeatherHint {
  sky?: string | null;
  precipitation?: string | null;
}

export interface CelestialScene {
  real: UiwangAstronomy;
  effSun: SunPosition;
  effMoon: MoonPosition & MoonIllumination;
  /** 현재 3D 조명을 대표하는 천체 */
  activeBody: "sun" | "moon";
  activeAzimuthDeg: number;
  activeAltitudeDeg: number;
  /** 실시간 기상(맑음·구름·흐림·강수) 기반 직달일사 선명도 (0.28~1.0) */
  skyClearness: number;
  /** MapLibre `setLight({ anchor: "map", ... })` 용 광원 파라미터 */
  lightColor: string;
  lightIntensity: number;
  lightPosition: [number, number, number];
  /** 그림자가 뻗어 나가는 실제 방위각 (정북 0° 시계방향 = 광원 방위각 + 180°) */
  shadowBearingDeg: number;
  /** 건물 높이 1m당 지표면 투사 그림자 길이 비율 (실시간 고도 기반 1/tan(alt), 지평선 부근 부드러운 포화) */
  shadowLengthRatio: number;
  /** 태양 고도·대기 산란(레일리 청색 음영)·날씨를 반영한 물리 그림자 색상 */
  shadowColor: string;
  /** 실측 투사 그림자 코어 불투명도 */
  castShadowOpacity: number;
  /** 건물 바닥 접지(앰비언트 오클루전) 그림자 불투명도 및 미세 방향 오프셋 */
  contactShadowOpacity: number;
  contactShadowTranslate: [number, number];
  /** 태양 시직경·고도·운량에 따른 부드러운 반음영(penumbra) 폭·블러·불투명도 */
  penumbraWidth: number;
  penumbraBlur: number;
  penumbraOpacity: number;
  /** 3D 버스·1호선 전동차 태양 방향 그림자 오프셋 및 불투명도 */
  vehicleShadowTranslate: [number, number];
  vehicleShadowOpacity: number;
  /** 외곽 OpenMapTiles 건물 그림자 `fill-translate` ([동쪽+, 남쪽+] px) */
  shadowTranslate: [number, number];
  /** 24m+ 고층 건물 장거리 그림자 `fill-translate` (하위 호환 유지) */
  tallShadowTranslate: [number, number];
  shadowOpacity: number;
  tallShadowOpacity: number;
  /** `hillshade-illumination-direction` (정북 0° 시계방향 광원 방위각) */
  hillshadeDirection: number;
  /** `hillshade-illumination-altitude` (실시간 태양·달 고도각, 도) */
  hillshadeAltitude: number;
  /** 지형 음영 강도 및 시간대·고도별 산악 하이라이트/그림자 톤 */
  hillshadeExaggeration: number;
  hillshadeHighlight: string;
  hillshadeShadow: string;
  /** 실시간 태양 고도·운량 연속 보간 대기 원근감(하늘·지평선·원경 안개) */
  skyColor: string;
  horizonColor: string;
  fogColor: string;
  /** 수동 모드 미리보기 보정 여부 및 라벨 */
  isPreview: boolean;
  previewLabel: string | null;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const round1 = (v: number) => Math.round(v * 10) / 10;
const round2 = (v: number) => Math.round(v * 100) / 100;

function toDays(ms: number): number {
  return ms / DAY_MS - 0.5 + J1970 - J2000;
}

function rightAscension(l: number, b: number): number {
  return Math.atan2(
    Math.sin(l) * Math.cos(OBLIQUITY) - Math.tan(b) * Math.sin(OBLIQUITY),
    Math.cos(l),
  );
}

function declination(l: number, b: number): number {
  return Math.asin(
    Math.sin(b) * Math.cos(OBLIQUITY) + Math.cos(b) * Math.sin(OBLIQUITY) * Math.sin(l),
  );
}

function siderealTime(d: number, lw: number): number {
  return RAD * (280.16 + 360.9856235 * d) - lw;
}

/** 지평선 아래(-1° 이하)에서는 굴절을 0으로 두어 야간 고도가 부풀려지지 않게 한다 */
function astroRefractionRad(altRad: number): number {
  if (altRad < -0.0175) return 0;
  const h = Math.max(0, altRad);
  return 0.0002967 / Math.tan(h + 0.00312536 / (h + 0.08901179));
}

function sunEquatorial(d: number) {
  const M = RAD * (357.5291 + 0.98560028 * d);
  const C = RAD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
  const P = RAD * 102.9372;
  const L = M + C + P + Math.PI;
  return { dec: declination(L, 0), ra: rightAscension(L, 0) };
}

function moonEquatorial(d: number) {
  const L = RAD * (218.316 + 13.176396 * d);
  const M = RAD * (134.963 + 13.064993 * d);
  const F = RAD * (93.272 + 13.22935 * d);
  const l = L + RAD * 6.289 * Math.sin(M);
  const b = RAD * 5.128 * Math.sin(F);
  const dist = 385001 - 20905 * Math.cos(M);
  return { ra: rightAscension(l, b), dec: declination(l, b), dist };
}

function sunGeomAtMs(ms: number, lat: number, lng: number) {
  const lw = RAD * -lng;
  const phi = RAD * lat;
  const d = toDays(ms);
  const c = sunEquatorial(d);
  const H = siderealTime(d, lw) - c.ra;
  const altRad = Math.asin(
    Math.sin(phi) * Math.sin(c.dec) + Math.cos(phi) * Math.cos(c.dec) * Math.cos(H),
  );
  const azSouth = Math.atan2(
    Math.sin(H),
    Math.cos(H) * Math.sin(phi) - Math.tan(c.dec) * Math.cos(phi),
  );
  return { altRad, azSouth };
}

function moonGeomAtMs(ms: number, lat: number, lng: number) {
  const lw = RAD * -lng;
  const phi = RAD * lat;
  const d = toDays(ms);
  const c = moonEquatorial(d);
  const H = siderealTime(d, lw) - c.ra;
  const altRad = Math.asin(
    Math.sin(phi) * Math.sin(c.dec) + Math.cos(phi) * Math.cos(c.dec) * Math.cos(H),
  );
  const paRad = Math.atan2(
    Math.sin(H),
    Math.tan(phi) * Math.cos(c.dec) - Math.sin(c.dec) * Math.cos(H),
  );
  const azSouth = Math.atan2(
    Math.sin(H),
    Math.cos(H) * Math.sin(phi) - Math.tan(c.dec) * Math.cos(phi),
  );
  return { altRad, azSouth, paRad };
}

export function getSunPosition(
  date: Date = new Date(),
  lat: number = UIWANG_ASTRO.lat,
  lng: number = UIWANG_ASTRO.lng,
): SunPosition {
  const { altRad, azSouth } = sunGeomAtMs(date.getTime(), lat, lng);
  const geomAltDeg = altRad * DEG;
  const altitudeDeg = (altRad + astroRefractionRad(altRad)) * DEG;
  const azimuthDeg = (((azSouth * DEG + 180) % 360) + 360) % 360;
  return {
    azimuthDeg,
    altitudeDeg,
    isUp: geomAltDeg > -0.833,
  };
}

export function getMoonPosition(
  date: Date = new Date(),
  lat: number = UIWANG_ASTRO.lat,
  lng: number = UIWANG_ASTRO.lng,
): MoonPosition {
  const { altRad, azSouth, paRad } = moonGeomAtMs(date.getTime(), lat, lng);
  const geomAltDeg = altRad * DEG;
  const altitudeDeg = (altRad + astroRefractionRad(altRad)) * DEG;
  const azimuthDeg = (((azSouth * DEG + 180) % 360) + 360) % 360;
  return {
    azimuthDeg,
    altitudeDeg,
    parallacticAngleRad: paRad,
    isUp: geomAltDeg > -0.3,
  };
}

function phaseNameKo(phase: number): string {
  if (phase < 0.03 || phase >= 0.97) return "삭(신월)";
  if (phase < 0.22) return "초승달";
  if (phase < 0.28) return "상현달";
  if (phase < 0.47) return "차오르는 달";
  if (phase < 0.53) return "보름달";
  if (phase < 0.72) return "기우는 달";
  if (phase < 0.78) return "하현달";
  return "그믐달";
}

export function getMoonIllumination(date: Date = new Date()): MoonIllumination {
  const d = toDays(date.getTime());
  const s = sunEquatorial(d);
  const m = moonEquatorial(d);
  const sdist = 149_598_000;
  const cosPhi = clamp(
    Math.sin(s.dec) * Math.sin(m.dec) + Math.cos(s.dec) * Math.cos(m.dec) * Math.cos(s.ra - m.ra),
    -1,
    1,
  );
  const phi = Math.acos(cosPhi);
  const inc = Math.atan2(sdist * Math.sin(phi), m.dist - sdist * Math.cos(phi));
  const angleRad = Math.atan2(
    Math.cos(s.dec) * Math.sin(s.ra - m.ra),
    Math.sin(s.dec) * Math.cos(m.dec) - Math.cos(s.dec) * Math.sin(m.dec) * Math.cos(s.ra - m.ra),
  );
  const fraction = (1 + Math.cos(inc)) / 2;
  const phase = 0.5 + (0.5 * inc * (angleRad < 0 ? -1 : 1)) / Math.PI;
  const normPhase = ((phase % 1) + 1) % 1;
  return {
    fraction,
    phase: normPhase,
    angleRad,
    waxing: normPhase < 0.5,
    ageDays: round1(normPhase * SYNODIC_MONTH),
    nameKo: phaseNameKo(normPhase),
  };
}

function scanDayEvents(
  altDegAtMs: (ms: number) => number,
  thresholdDeg: number,
  dayStartMs: number,
): CelestialDayEvents {
  let rise: Date | null = null;
  let set: Date | null = null;
  let peakMs = dayStartMs;
  let peakAltDeg = -999;
  const stepMs = 10 * 60_000;
  let prevT = dayStartMs;
  let prevY = altDegAtMs(prevT) - thresholdDeg;

  for (let i = 1; i <= 144; i++) {
    const t = dayStartMs + i * stepMs;
    const raw = altDegAtMs(t);
    const y = raw - thresholdDeg;
    if (raw > peakAltDeg) {
      peakAltDeg = raw;
      peakMs = t;
    }
    if (prevY <= 0 && y > 0 && rise == null) {
      let lo = prevT;
      let hi = t;
      for (let k = 0; k < 10; k++) {
        const mid = (lo + hi) / 2;
        if (altDegAtMs(mid) - thresholdDeg <= 0) lo = mid;
        else hi = mid;
      }
      rise = new Date((lo + hi) / 2);
    } else if (prevY > 0 && y <= 0 && set == null) {
      let lo = prevT;
      let hi = t;
      for (let k = 0; k < 10; k++) {
        const mid = (lo + hi) / 2;
        if (altDegAtMs(mid) - thresholdDeg > 0) lo = mid;
        else hi = mid;
      }
      set = new Date((lo + hi) / 2);
    }
    prevT = t;
    prevY = y;
  }

  return {
    rise,
    set,
    transit: new Date(peakMs),
    peakAltDeg: round1(peakAltDeg),
  };
}

let cachedEventsKey = "";
let cachedEventsVal: { sunEvents: CelestialDayEvents; moonEvents: CelestialDayEvents } | null = null;

/** 당일(KST 00:00~24:00) 의왕시 일출·일몰·남중 및 월출·월몰·남중 스캐너 */
export function getUiwangDayEvents(date: Date = new Date()) {
  const kstMs = date.getTime() + 9 * 3600_000;
  const kstDayIndex = Math.floor(kstMs / DAY_MS);
  const d = new Date(kstDayIndex * DAY_MS);
  const key = `${d.getUTCFullYear()}-${d.getUTCMonth() + 1}-${d.getUTCDate()}`;
  if (cachedEventsVal && cachedEventsKey === key) {
    return cachedEventsVal;
  }
  const dayStartMs = kstDayIndex * DAY_MS - 9 * 3600_000;
  const sunEvents = scanDayEvents(
    (ms) => sunGeomAtMs(ms, UIWANG_ASTRO.lat, UIWANG_ASTRO.lng).altRad * DEG,
    -0.833,
    dayStartMs,
  );
  const moonEvents = scanDayEvents(
    (ms) => moonGeomAtMs(ms, UIWANG_ASTRO.lat, UIWANG_ASTRO.lng).altRad * DEG,
    0.125,
    dayStartMs,
  );
  cachedEventsKey = key;
  cachedEventsVal = { sunEvents, moonEvents };
  return cachedEventsVal;
}

export function azimuthToCardinal8Ko(deg: number): string {
  if (!Number.isFinite(deg)) return "-";
  const norm = ((deg % 360) + 360) % 360;
  const idx = Math.round(norm / 45) % 8;
  return CARDINAL_8[idx];
}

export function formatKstHm(date: Date | null): string {
  if (!date || Number.isNaN(date.getTime())) return "-";
  return date.toLocaleTimeString("ko-KR", {
    timeZone: "Asia/Seoul",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export function getUiwangAstronomy(date: Date = new Date()): UiwangAstronomy {
  const sun = getSunPosition(date);
  const moonPos = getMoonPosition(date);
  const moonIllum = getMoonIllumination(date);
  const { sunEvents, moonEvents } = getUiwangDayEvents(date);
  let dayProgress: number | null = null;
  if (sunEvents.rise && sunEvents.set) {
    const r = sunEvents.rise.getTime();
    const s = sunEvents.set.getTime();
    if (s > r && date.getTime() >= r && date.getTime() <= s) {
      dayProgress = clamp((date.getTime() - r) / (s - r), 0, 1);
    }
  }
  return {
    sun,
    moon: { ...moonPos, ...moonIllum },
    sunEvents,
    moonEvents,
    dayProgress,
  };
}

function resolveSkyClearness(weather?: CelestialWeatherHint | null): number {
  if (!weather) return 1.0;
  const precip = weather.precipitation?.trim() ?? "";
  if (precip && precip !== "없음") return 0.28;
  const sky = weather.sky?.trim() ?? "";
  if (sky.includes("흐림")) return 0.42;
  if (sky.includes("구름")) return 0.74;
  return 1.0;
}

/**
 * 실시간 태양/달 고도각(altDeg)에 따른 건물 높이 대비 그림자 길이 비율(1/tan(alt)).
 * - 25°~85° 구간에서는 실제 삼각함수 1/tan(alt)와 거의 일치한다.
 * - 일출·일몰 직전 저고도(<12°)에서는 쌍곡탄젠트(tanh)로 부드럽게 포화시켜
 *   그림자가 무한대로 튀지 않고 자연스럽게 길어지게 만든다.
 */
function computeShadowLengthRatio(altDeg: number, maxRatio: number): number {
  if (altDeg <= -2.0) return 0;
  const effAlt = clamp(altDeg, 3.5, 82);
  const raw = 1 / Math.tan(effAlt * RAD);
  return round2(maxRatio * Math.tanh(raw / maxRatio));
}

function lerpHex(a: string, b: string, t: number): string {
  const k = clamp(t, 0, 1);
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const r = Math.round(((pa >> 16) & 255) + (((pb >> 16) & 255) - ((pa >> 16) & 255)) * k);
  const g = Math.round(((pa >> 8) & 255) + (((pb >> 8) & 255) - ((pa >> 8) & 255)) * k);
  const bl = Math.round((pa & 255) + ((pb & 255) - (pa & 255)) * k);
  return `#${((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1)}`;
}

function interpolateDayAtmosphere(
  altDeg: number,
  isSunsetMood: boolean,
  skyClearness: number,
): { skyColor: string; horizonColor: string; fogColor: string } {
  const effAlt = isSunsetMood ? Math.min(altDeg, 9) : altDeg;
  // 태양 고도 구간별 연속 대기 원근감: 박명(-4°~2°) → 골든아워(2°~12°) → 아침/오후(12°~28°) → 맑은 한낮(28°+)
  let sky: string;
  let horizon: string;
  let fog: string;
  if (effAlt < 2) {
    const t = clamp((effAlt + 4) / 6, 0, 1);
    sky = lerpHex("#192954", "#344e8a", t);
    horizon = lerpHex("#997396", "#f2a47a", t);
    fog = lerpHex("#5b5978", "#f1dad0", t);
  } else if (effAlt < 12) {
    const t = (effAlt - 2) / 10;
    sky = lerpHex("#344e8a", "#5292d6", t);
    horizon = lerpHex("#f2a47a", "#f2e5d8", t);
    fog = lerpHex("#f1dad0", "#edf0f4", t);
  } else if (effAlt < 28) {
    const t = (effAlt - 12) / 16;
    sky = lerpHex("#5292d6", "#4da3ec", t);
    horizon = lerpHex("#f2e5d8", "#d9eeff", t);
    fog = lerpHex("#edf0f4", "#e8f2fa", t);
  } else {
    sky = "#4da3ec";
    horizon = "#d9eeff";
    fog = "#e8f2fa";
  }

  // 흐림·강수 시 채도를 자연스럽게 낮춰 대기 습도감 반영
  if (skyClearness < 0.85) {
    const haze = clamp((0.85 - skyClearness) * 1.15, 0, 0.72);
    sky = lerpHex(sky, "#8ea0b4", haze);
    horizon = lerpHex(horizon, "#cfd9e4", haze);
    fog = lerpHex(fog, "#dbe3ec", haze);
  }
  return { skyColor: sky, horizonColor: horizon, fogColor: fog };
}

/**
 * 3D 지도 광원·실측 투사 그림자·반음영·지형 음영과 캔버스 오버레이용 천체 장면 계산.
 * - `auto` 모드에서는 현재 의왕시 실측 위치 그대로 사용한다.
 * - 사용자가 수동으로 낮/노을/야경 모드를 눌러 미리볼 때 해당 천체가 지평선 아래라면,
 *   오늘 의왕시의 남중·일몰 시각 위치(오늘의 실제 달 위상은 유지)를 자연스럽게 미리 보여준다.
 */
export function resolveCelestialScene(
  moodId: ResolvedMood,
  isAutoMood: boolean,
  now: Date = new Date(),
  weather?: CelestialWeatherHint | null,
): CelestialScene {
  const real = getUiwangAstronomy(now);
  const skyClearness = resolveSkyClearness(weather);
  let effSun = real.sun;
  let effMoon = real.moon;
  let isPreview = false;
  let previewLabel: string | null = null;

  if (!isAutoMood) {
    if (moodId === "day" && real.sun.altitudeDeg <= 0) {
      effSun = getSunPosition(real.sunEvents.transit);
      isPreview = true;
      previewLabel = "오늘 남중";
    } else if (
      moodId === "sunset" &&
      (real.sun.azimuthDeg < 180 || real.sun.altitudeDeg < -2 || real.sun.altitudeDeg > 16)
    ) {
      const targetMs =
        (real.sunEvents.set?.getTime() ?? real.sunEvents.transit.getTime() + 4 * 3600_000) -
        20 * 60_000;
      effSun = getSunPosition(new Date(targetMs));
      isPreview = true;
      previewLabel = "오늘 일몰";
    } else if (
      (moodId === "night" || moodId === "twin") &&
      real.moon.altitudeDeg <= 0 &&
      real.moonEvents.peakAltDeg > 4
    ) {
      effMoon = {
        ...getMoonPosition(real.moonEvents.transit),
        ...getMoonIllumination(now),
      };
      isPreview = true;
      previewLabel = "오늘 밤 남중";
    }
  }

  if (moodId === "day" || moodId === "sunset") {
    const rawAlt = effSun.altitudeDeg;
    const clampedAlt = clamp(rawAlt, 3.5, 76);
    const polar = round1(clamp(90 - clampedAlt, 14, 82));
    const az = round1(effSun.azimuthDeg);
    const shadowBearingDeg = round1((effSun.azimuthDeg + 180) % 360);
    const shRad = shadowBearingDeg * RAD;
    const sinSh = Math.sin(shRad);
    const cosSh = Math.cos(shRad);

    // 지평선(-2° ~ +10°) 부근 부드러운 박명 감쇠
    const horizonFade = clamp((rawAlt + 2.0) / 10.0, 0, 1);
    const lengthRatio = computeShadowLengthRatio(rawAlt, 4.8);

    // 태양 고도·대기 산란에 따른 광원색 (일출·일몰 따뜻한 금빛 ↔ 정오 맑은 백광)
    const lightColor =
      moodId === "sunset" || rawAlt < 8
        ? "#ffe0c6"
        : rawAlt < 16
          ? "#ffebd4"
          : skyClearness < 0.55
            ? "#eef3f8"
            : "#f7fbff";

    // 직달일사 강도. MapLibre 는 (1 - 강도)를 그늘진 벽의 최저 밝기로 쓴다.
    // 0.7 을 넘기면 그늘이 검게 뭉개져 창과 외장이 사라지므로 하늘빛 반사가 남는 선에서 멈춘다.
    // 해가 낮으면 옥상은 빛을 거의 못 받으니 더 낮춰 지붕이 흙빛으로 가라앉지 않게 한다.
    const baseLightInt = moodId === "sunset" || rawAlt < 8 ? 0.36 : rawAlt < 16 ? 0.44 : 0.46;
    const lightIntensity = round2(0.32 + (baseLightInt - 0.32) * (0.4 + 0.6 * skyClearness));

    // 레일리 천공 산란 기반 물리 그림자 색 (맑을수록 짙은 청회색, 저고도일수록 깊은 남보라 음영)
    const shadowColor =
      skyClearness < 0.5
        ? "#1e293b"
        : moodId === "sunset" || rawAlt < 12
          ? "#1b2244"
          : rawAlt < 26
            ? "#162340"
            : "#17253e";

    // 코어 투사 그림자 불투명도 (고도 + 맑음 반영)
    const altStrength = 0.8 + 0.2 * clamp((rawAlt - 6) / 30, 0, 1);
    const castShadowOpacity = Number(
      clamp(0.34 * altStrength * horizonFade * skyClearness, 0, 0.36).toFixed(3),
    );

    // 접지 그림자(AO): 흐린 날에도 건물이 지면에 밀착돼 보이도록 유지
    const contactShadowOpacity = Number(
      clamp(0.11 + 0.08 * horizonFade * skyClearness, 0.08, 0.2).toFixed(3),
    );
    const contactLen = clamp(1.2 + lengthRatio * 0.25, 1.3, 2.3);
    const contactShadowTranslate: [number, number] = [
      round2(sinSh * contactLen),
      round2(-cosSh * contactLen),
    ];

    // 반음영(Penumbra): 저고도·운량이 많을수록 그림자 외곽이 부드럽게 번진다
    const lowSunSoft = clamp((24 - rawAlt) / 20, 0, 1);
    const cloudSoft = 1 - skyClearness;
    const penumbraWidth = round2(1.3 + lowSunSoft * 1.3 + cloudSoft * 1.1);
    const penumbraBlur = round2(1.7 + lowSunSoft * 1.7 + cloudSoft * 1.5);
    const penumbraOpacity = Number((castShadowOpacity * (0.32 + 0.12 * lowSunSoft)).toFixed(3));

    // 외곽 OpenMapTiles 벡터 건물용 보조 그림자 오프셋
    const baseLen = clamp(2.0 + lengthRatio * 1.55, 2.2, 9.8);
    const shadowTranslate: [number, number] = [round2(sinSh * baseLen), round2(-cosSh * baseLen)];
    const tallShadowTranslate: [number, number] = [
      round2(sinSh * baseLen * 2.0),
      round2(-cosSh * baseLen * 2.0),
    ];

    // 3D 버스·전동차용 태양 방향 그림자 오프셋
    const vehLen = clamp(1.3 + lengthRatio * 0.75, 1.4, 4.6) * horizonFade;
    const vehicleShadowTranslate: [number, number] = [
      round2(sinSh * vehLen),
      round2(-cosSh * vehLen),
    ];
    const vehicleShadowOpacity = Number(
      clamp(0.2 + 0.2 * horizonFade * skyClearness, 0.16, 0.4).toFixed(3),
    );

    // MapLibre GL v6 `combined` 산악 음영: 반투명 RGBA로 숲·지형 원색을 살리면서 실제 태양 방위·고도각을 반영
    const hillshadeAltitude = round1(clamp(rawAlt, 9, 76));
    const hillshadeExaggeration = round2(
      clamp((moodId === "sunset" || rawAlt < 16 ? 0.62 : 0.54) * (0.62 + 0.38 * skyClearness), 0.34, 0.66),
    );
    const hillshadeHighlight =
      moodId === "sunset" || rawAlt < 10
        ? "rgba(255, 224, 170, 0.52)"
        : rawAlt < 18
          ? "rgba(255, 240, 208, 0.44)"
          : "rgba(255, 252, 240, 0.38)";
    const hillshadeShadow =
      moodId === "sunset" || rawAlt < 12
        ? "rgba(26, 36, 68, 0.52)"
        : rawAlt < 24
          ? "rgba(30, 46, 74, 0.46)"
          : "rgba(38, 56, 84, 0.42)";

    const atmo = interpolateDayAtmosphere(rawAlt, moodId === "sunset", skyClearness);

    return {
      real,
      effSun,
      effMoon,
      activeBody: "sun",
      activeAzimuthDeg: effSun.azimuthDeg,
      activeAltitudeDeg: rawAlt,
      skyClearness,
      lightColor,
      lightIntensity,
      lightPosition: [moodId === "sunset" ? 1.65 : 1.5, az, polar],
      shadowBearingDeg,
      shadowLengthRatio: lengthRatio,
      shadowColor,
      castShadowOpacity,
      contactShadowOpacity,
      contactShadowTranslate,
      penumbraWidth,
      penumbraBlur,
      penumbraOpacity,
      vehicleShadowTranslate,
      vehicleShadowOpacity,
      shadowTranslate,
      tallShadowTranslate,
      shadowOpacity: castShadowOpacity,
      tallShadowOpacity: Number((castShadowOpacity * 0.62).toFixed(3)),
      hillshadeDirection: az,
      hillshadeAltitude,
      hillshadeExaggeration,
      hillshadeHighlight,
      hillshadeShadow,
      skyColor: atmo.skyColor,
      horizonColor: atmo.horizonColor,
      fogColor: atmo.fogColor,
      isPreview,
      previewLabel,
    };
  }

  // 야경 & 디지털 트윈: 달이 떠 있을 때 월령 밝기에 맞춘 은은한 중성 은백색 달빛 방향광 & 월광 그림자
  if (effMoon.altitudeDeg > 0) {
    const illum = effMoon.fraction;
    const rawAlt = effMoon.altitudeDeg;
    const clampedAlt = clamp(rawAlt, 10, 72);
    const polar = round1(clamp(90 - clampedAlt, 18, 76));
    const az = round1(effMoon.azimuthDeg);
    const shadowBearingDeg = round1((effMoon.azimuthDeg + 180) % 360);
    const shRad = shadowBearingDeg * RAD;
    const sinSh = Math.sin(shRad);
    const cosSh = Math.cos(shRad);

    const horizonFade = clamp(rawAlt / 12, 0.15, 1);
    const lengthRatio = computeShadowLengthRatio(rawAlt, 3.6);
    const castShadowOpacity = Number(
      clamp((0.06 + 0.16 * illum) * horizonFade * (0.45 + 0.55 * skyClearness), 0.04, 0.22).toFixed(3),
    );
    const baseLen = clamp(1.8 + lengthRatio * 1.1, 2.0, 6.8);
    const vehLen = clamp(1.0 + lengthRatio * 0.45, 1.0, 2.8);

    return {
      real,
      effSun,
      effMoon,
      activeBody: "moon",
      activeAzimuthDeg: effMoon.azimuthDeg,
      activeAltitudeDeg: rawAlt,
      skyClearness,
      // 채도 높은 파랑 대신 중성 은백색을 써야 아파트 따뜻한 창문 불빛 색이 변질되지 않는다
      lightColor: moodId === "twin" ? "#a5e9ff" : "#e3e8f2",
      // 창문 무늬에도 이 명암이 곱해진다. 세게 주면 달을 등진 벽의 불빛이 꺼져 보인다
      lightIntensity: moodId === "twin" ? 0.44 : round2(0.26 + 0.12 * illum),
      lightPosition: [1.35, az, polar],
      shadowBearingDeg,
      shadowLengthRatio: lengthRatio,
      shadowColor: moodId === "twin" ? "#030b1a" : "#050a18",
      castShadowOpacity,
      contactShadowOpacity: 0.14,
      contactShadowTranslate: [round2(sinSh * 1.4), round2(-cosSh * 1.4)],
      penumbraWidth: 2.6,
      penumbraBlur: 3.4,
      penumbraOpacity: Number((castShadowOpacity * 0.48).toFixed(3)),
      vehicleShadowTranslate: [round2(sinSh * vehLen), round2(-cosSh * vehLen)],
      vehicleShadowOpacity: 0.24,
      shadowTranslate: [round2(sinSh * baseLen), round2(-cosSh * baseLen)],
      tallShadowTranslate: [
        round2(sinSh * baseLen * 1.8),
        round2(-cosSh * baseLen * 1.8),
      ],
      shadowOpacity: castShadowOpacity,
      tallShadowOpacity: Number((castShadowOpacity * 0.6).toFixed(3)),
      hillshadeDirection: az,
      hillshadeAltitude: round1(clamp(rawAlt, 10, 70)),
      hillshadeExaggeration: moodId === "twin" ? 0.48 : round2(0.42 + 0.22 * illum),
      hillshadeHighlight: moodId === "twin" ? "#1e4b72" : "#2d4368",
      hillshadeShadow: moodId === "twin" ? "#030a16" : "#050b18",
      skyColor: moodId === "twin" ? "#020617" : lerpHex("#0b1630", "#132345", illum * 0.65),
      horizonColor: moodId === "twin" ? "#0b243b" : lerpHex("#4c4370", "#61568a", illum * 0.55),
      fogColor: moodId === "twin" ? "#04101d" : "#242b50",
      isPreview,
      previewLabel,
    };
  }

  // 달이 지평선 아래로 진 밤: 기본 은은한 환경광 및 접지 음영만 유지
  return {
    real,
    effSun,
    effMoon,
    activeBody: "moon",
    activeAzimuthDeg: 180,
    activeAltitudeDeg: -10,
    skyClearness,
    lightColor: moodId === "twin" ? "#a5e9ff" : "#e3e6ee",
    lightIntensity: moodId === "twin" ? 0.42 : 0.26,
    lightPosition: [1.2, 180, 32],
    shadowBearingDeg: 0,
    shadowLengthRatio: 0,
    shadowColor: "#040814",
    castShadowOpacity: 0,
    contactShadowOpacity: 0.14,
    contactShadowTranslate: [1.2, -1.2],
    penumbraWidth: 2.0,
    penumbraBlur: 3.0,
    penumbraOpacity: 0,
    vehicleShadowTranslate: [0.8, -0.8],
    vehicleShadowOpacity: 0.22,
    shadowTranslate: [1.6, -1.6],
    tallShadowTranslate: [2.8, -2.8],
    shadowOpacity: 0.06,
    tallShadowOpacity: 0.03,
    hillshadeDirection: 330,
    hillshadeAltitude: 35,
    hillshadeExaggeration: 0.36,
    hillshadeHighlight: moodId === "twin" ? "#163b5c" : "#1f3250",
    hillshadeShadow: "#040914",
    skyColor: moodId === "twin" ? "#020617" : "#0a142c",
    horizonColor: moodId === "twin" ? "#0b243b" : "#443c66",
    fogColor: moodId === "twin" ? "#04101d" : "#202648",
    isPreview,
    previewLabel,
  };
}
