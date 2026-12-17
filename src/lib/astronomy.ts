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

export interface CelestialScene {
  real: UiwangAstronomy;
  effSun: SunPosition;
  effMoon: MoonPosition & MoonIllumination;
  /** 현재 3D 조명을 대표하는 천체 */
  activeBody: "sun" | "moon";
  activeAzimuthDeg: number;
  activeAltitudeDeg: number;
  /** MapLibre `setLight({ anchor: "map", ... })` 용 광원 파라미터 */
  lightColor: string;
  lightIntensity: number;
  lightPosition: [number, number, number];
  /** 일반 건물 그림자 `fill-translate` ([동쪽+, 남쪽+] px) */
  shadowTranslate: [number, number];
  /** 24m+ 고층 건물 장거리 그림자 `fill-translate` */
  tallShadowTranslate: [number, number];
  shadowOpacity: number;
  tallShadowOpacity: number;
  /** `hillshade-illumination-direction` (정북 0° 시계방향 광원 방위각) */
  hillshadeDirection: number;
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

/**
 * 3D 지도 광원·다층 그림자·지형 음영과 캔버스 오버레이용 천체 장면 계산.
 * - `auto` 모드에서는 현재 의왕시 실측 위치 그대로 사용한다.
 * - 사용자가 수동으로 낮/노을/야경 모드를 눌러 미리볼 때 해당 천체가 지평선 아래라면,
 *   오늘 의왕시의 남중·일몰 시각 위치(오늘의 실제 달 위상은 유지)를 자연스럽게 미리 보여준다.
 */
export function resolveCelestialScene(
  moodId: ResolvedMood,
  isAutoMood: boolean,
  now: Date = new Date(),
): CelestialScene {
  const real = getUiwangAstronomy(now);
  let effSun = real.sun;
  let effMoon = real.moon;
  let isPreview = false;
  let previewLabel: string | null = null;

  if (!isAutoMood) {
    if (moodId === "day" && real.sun.altitudeDeg <= 0) {
      effSun = getSunPosition(real.sunEvents.transit);
      isPreview = true;
      previewLabel = "오늘 남중";
    } else if (moodId === "sunset" && (real.sun.altitudeDeg < -2 || real.sun.altitudeDeg > 16)) {
      const targetMs =
        (real.sunEvents.set?.getTime() ?? real.sunEvents.transit.getTime() + 4 * 3600_000) -
        18 * 60_000;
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
    const clampedAlt = clamp(effSun.altitudeDeg, 4, 72);
    const polar = round1(clamp(90 - clampedAlt, 18, 76));
    const az = round1(effSun.azimuthDeg);
    const shRad = (((effSun.azimuthDeg + 180) % 360) * RAD);
    const cot = 1 / Math.tan(Math.max(8, effSun.altitudeDeg) * RAD);
    const baseLen = clamp(2.2 + cot * 1.35, 2.4, 9.6);
    const lightColor =
      moodId === "sunset" || effSun.altitudeDeg < 10
        ? "#ffd9b8"
        : effSun.altitudeDeg < 18
          ? "#fff1df"
          : "#f4f9ff";

    return {
      real,
      effSun,
      effMoon,
      activeBody: "sun",
      activeAzimuthDeg: effSun.azimuthDeg,
      activeAltitudeDeg: effSun.altitudeDeg,
      lightColor,
      lightIntensity: moodId === "sunset" ? 0.68 : 0.7,
      lightPosition: [moodId === "sunset" ? 1.62 : 1.45, az, polar],
      shadowTranslate: [round2(Math.sin(shRad) * baseLen), round2(-Math.cos(shRad) * baseLen)],
      tallShadowTranslate: [
        round2(Math.sin(shRad) * baseLen * 2.05),
        round2(-Math.cos(shRad) * baseLen * 2.05),
      ],
      shadowOpacity: moodId === "sunset" ? 0.24 : 0.2,
      tallShadowOpacity: moodId === "sunset" ? 0.16 : 0.13,
      hillshadeDirection: az,
      isPreview,
      previewLabel,
    };
  }

  // 야경 & 디지털 트윈: 달이 떠 있을 때 월령 밝기에 맞춘 은은한 중성 은백색 달빛 방향광 적용
  if (effMoon.altitudeDeg > 0) {
    const illum = effMoon.fraction;
    const clampedAlt = clamp(effMoon.altitudeDeg, 12, 68);
    const polar = round1(clamp(90 - clampedAlt, 22, 70));
    const az = round1(effMoon.azimuthDeg);
    const shRad = (((effMoon.azimuthDeg + 180) % 360) * RAD);
    const cot = 1 / Math.tan(Math.max(14, effMoon.altitudeDeg) * RAD);
    const baseLen = clamp(1.8 + cot * 1.05, 2.0, 6.8);

    return {
      real,
      effSun,
      effMoon,
      activeBody: "moon",
      activeAzimuthDeg: effMoon.azimuthDeg,
      activeAltitudeDeg: effMoon.altitudeDeg,
      // 채도 높은 파랑 대신 중성 은백색을 써야 아파트 따뜻한 창문 불빛 색이 변질되지 않는다
      lightColor: moodId === "twin" ? "#a5e9ff" : "#e3e8f2",
      lightIntensity: moodId === "twin" ? 0.44 : round2(0.56 + 0.22 * illum),
      lightPosition: [1.35, az, polar],
      shadowTranslate: [round2(Math.sin(shRad) * baseLen), round2(-Math.cos(shRad) * baseLen)],
      tallShadowTranslate: [
        round2(Math.sin(shRad) * baseLen * 1.8),
        round2(-Math.cos(shRad) * baseLen * 1.8),
      ],
      shadowOpacity: Number((0.08 + 0.16 * illum).toFixed(3)),
      tallShadowOpacity: Number((0.05 + 0.1 * illum).toFixed(3)),
      hillshadeDirection: az,
      isPreview,
      previewLabel,
    };
  }

  // 달이 지평선 아래로 진 밤: 기본 은은한 환경광 유지
  return {
    real,
    effSun,
    effMoon,
    activeBody: "moon",
    activeAzimuthDeg: 180,
    activeAltitudeDeg: -10,
    lightColor: moodId === "twin" ? "#a5e9ff" : "#e3e6ee",
    lightIntensity: moodId === "twin" ? 0.42 : 0.56,
    lightPosition: [1.2, 180, 32],
    shadowTranslate: [1.6, -1.6],
    tallShadowTranslate: [2.8, -2.8],
    shadowOpacity: 0.06,
    tallShadowOpacity: 0.03,
    hillshadeDirection: 330,
    isPreview,
    previewLabel,
  };
}
