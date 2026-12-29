"use client";

import { useEffect, useRef } from "react";
import type { Map as MlMap } from "maplibre-gl";
import { UIWANG_BBOX, UIWANG_BOUNDARY } from "@/lib/uiwang-boundary";
import {
  azimuthToCardinal8Ko,
  resolveCelestialScene,
  type CelestialScene,
  type MoonIllumination,
  type MoonPosition,
} from "@/lib/astronomy";
import { beaufortFromMps } from "@/lib/wind";
import { UIWANG_LAKE_SHIMMER_ZONES } from "@/lib/urbanNature";
import type { LightingMood, ResolvedMood } from "@/lib/map3d";
import type { WeatherNow } from "@/lib/types";

type WeatherKind = "clear" | "partly-cloudy" | "overcast" | "rain" | "snow" | "sleet";

interface CloudUnit {
  lat: number;
  lng: number;
  sizeFactor: number;
  altitude: number;
  variant: 0 | 1 | 2;
  speedMul: number;
  alphaMul: number;
}

interface DropUnit {
  x: number;
  y: number;
  len: number;
  speed: number;
  alpha: number;
  radius: number;
  phase: number;
  depth: 0 | 1 | 2;
  rot: number;
  spin: number;
  kind: "rain" | "snow";
}

interface WindStreamUnit {
  lat: number;
  lng: number;
  age: number;
  maxAge: number;
  speedMul: number;
  lenMul: number;
  phase: number;
  withArrow: boolean;
}

const PAD_LAT = 0.022;
const PAD_LNG = 0.024;
const MIN_LAT = UIWANG_BBOX.minLat - PAD_LAT;
const MAX_LAT = UIWANG_BBOX.maxLat + PAD_LAT;
const MIN_LNG = UIWANG_BBOX.minLng - PAD_LNG;
const MAX_LNG = UIWANG_BBOX.maxLng + PAD_LNG;
const SPAN_LAT = MAX_LAT - MIN_LAT;
const SPAN_LNG = MAX_LNG - MIN_LNG;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

function classifyWeather(weather: WeatherNow | null): WeatherKind {
  if (!weather) return "clear";
  const precip = weather.precipitation ?? "없음";
  const sky = weather.sky ?? "맑음";
  if (/비\/눈|진눈깨비/.test(precip)) return "sleet";
  if (/눈/.test(precip)) return "snow";
  if (/비|소나기/.test(precip)) return "rain";
  if (/흐림/.test(sky)) return "overcast";
  if (/구름/.test(sky)) return "partly-cloudy";
  return "clear";
}

function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function buildClouds(): CloudUnit[] {
  const rand = seededRandom(20261214);
  const out: CloudUnit[] = [];
  for (let i = 0; i < 28; i++) {
    out.push({
      lat: MIN_LAT + rand() * SPAN_LAT,
      lng: MIN_LNG + rand() * SPAN_LNG,
      sizeFactor: 0.72 + rand() * 0.78,
      altitude: 0.65 + rand() * 0.75,
      variant: (i % 3) as 0 | 1 | 2,
      speedMul: 0.78 + rand() * 0.48,
      alphaMul: 0.76 + rand() * 0.34,
    });
  }
  return out;
}

function buildDrops(): DropUnit[] {
  const rand = seededRandom(90817263);
  const out: DropUnit[] = [];
  for (let i = 0; i < 240; i++) {
    // 0 = 원경 잔눈(50%), 1 = 중경 보케(35%), 2 = 근경 6각 함박눈 결정(15%)
    const r = rand();
    const depth: 0 | 1 | 2 = r < 0.5 ? 0 : r < 0.85 ? 1 : 2;
    const radius =
      depth === 0
        ? 1.5 + rand() * 1.2
        : depth === 1
          ? 2.8 + rand() * 1.7
          : 5.2 + rand() * 2.8;
    const speed =
      depth === 0
        ? 0.55 + rand() * 0.32
        : depth === 1
          ? 0.85 + rand() * 0.42
          : 1.15 + rand() * 0.45;
    out.push({
      x: rand(),
      y: rand(),
      len: 10 + rand() * 14,
      speed,
      alpha: depth === 0 ? 0.52 + rand() * 0.3 : depth === 1 ? 0.68 + rand() * 0.28 : 0.8 + rand() * 0.2,
      radius,
      phase: rand() * Math.PI * 2,
      depth,
      rot: rand() * Math.PI * 2,
      spin: (rand() - 0.5) * 1.4,
      kind: i % 2 === 0 ? "rain" : "snow",
    });
  }
  return out;
}

function buildWindStreams(): WindStreamUnit[] {
  const rand = seededRandom(420261215);
  const out: WindStreamUnit[] = [];
  const latSpan = UIWANG_BBOX.maxLat - UIWANG_BBOX.minLat + 0.012;
  const lngSpan = UIWANG_BBOX.maxLng - UIWANG_BBOX.minLng + 0.014;
  for (let i = 0; i < 76; i++) {
    const maxAge = 2.6 + rand() * 2.4;
    out.push({
      lat: UIWANG_BBOX.minLat - 0.006 + rand() * latSpan,
      lng: UIWANG_BBOX.minLng - 0.007 + rand() * lngSpan,
      age: rand() * maxAge,
      maxAge,
      speedMul: 0.8 + rand() * 0.45,
      lenMul: 0.75 + rand() * 0.65,
      phase: rand() * Math.PI * 2,
      withArrow: i % 3 === 0,
    });
  }
  return out;
}

/** 부드러운 다엽 볼류메트릭 구름 스프라이트를 오프스크린 캔버스에 1회 사전 생성한다 */
function createCloudSprite(
  variant: 0 | 1 | 2,
  topRgb: [number, number, number],
  baseRgb: [number, number, number],
): HTMLCanvasElement {
  const w = 220;
  const h = 132;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) return c;

  const puffSets: [number, number, number][][] = [
    [
      [64, 76, 38],
      [104, 54, 48],
      [148, 66, 38],
      [172, 82, 28],
      [46, 86, 26],
      [110, 82, 42],
    ],
    [
      [56, 78, 34],
      [92, 60, 44],
      [136, 56, 46],
      [170, 76, 32],
      [114, 84, 40],
    ],
    [
      [70, 74, 38],
      [112, 52, 50],
      [154, 72, 36],
      [96, 86, 38],
      [136, 84, 34],
    ],
  ];

  const puffs = puffSets[variant];
  for (const [cx, cy, r] of puffs) {
    const g = ctx.createRadialGradient(cx, cy + r * 0.26, r * 0.12, cx, cy + r * 0.22, r * 1.04);
    g.addColorStop(0, `rgba(${baseRgb[0]},${baseRgb[1]},${baseRgb[2]},0.78)`);
    g.addColorStop(0.62, `rgba(${baseRgb[0]},${baseRgb[1]},${baseRgb[2]},0.38)`);
    g.addColorStop(1, `rgba(${baseRgb[0]},${baseRgb[1]},${baseRgb[2]},0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy + r * 0.22, r * 1.04, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const [cx, cy, r] of puffs) {
    const g = ctx.createRadialGradient(cx - r * 0.16, cy - r * 0.24, r * 0.08, cx, cy - r * 0.04, r * 0.92);
    g.addColorStop(0, `rgba(${topRgb[0]},${topRgb[1]},${topRgb[2]},0.95)`);
    g.addColorStop(0.58, `rgba(${topRgb[0]},${topRgb[1]},${topRgb[2]},0.62)`);
    g.addColorStop(1, `rgba(${topRgb[0]},${topRgb[1]},${topRgb[2]},0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy - r * 0.04, r * 0.92, 0, Math.PI * 2);
    ctx.fill();
  }
  return c;
}

function createShadowSprite(): HTMLCanvasElement {
  const w = 180;
  const h = 108;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) return c;
  ctx.save();
  ctx.scale(1, 0.6);
  const g = ctx.createRadialGradient(90, 90, 8, 90, 90, 84);
  g.addColorStop(0, "rgba(15, 23, 42, 0.46)");
  g.addColorStop(0.55, "rgba(15, 23, 42, 0.2)");
  g.addColorStop(1, "rgba(15, 23, 42, 0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(90, 90, 84, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  return c;
}

/** 6각 눈꽃 결정 스프라이트 — 낮 설경 위에서도 또렷하게 보이도록 쿨블루 외곽 음영 + 순백 코어를 결합한다 */
function createSnowCrystalSprite(isNight: boolean): HTMLCanvasElement {
  const sz = 44;
  const cx = sz / 2;
  const cy = sz / 2;
  const r = 16;
  const c = document.createElement("canvas");
  c.width = sz;
  c.height = sz;
  const ctx = c.getContext("2d");
  if (!ctx) return c;

  // 부드러운 외곽 글로우 (낮에는 차가운 슬레이트 대비, 밤에는 아이스 화이트 발광)
  const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, 20);
  if (isNight) {
    glow.addColorStop(0, "rgba(224, 242, 254, 0.55)");
    glow.addColorStop(0.6, "rgba(186, 230, 253, 0.2)");
    glow.addColorStop(1, "rgba(186, 230, 253, 0)");
  } else {
    glow.addColorStop(0, "rgba(255, 255, 255, 0.55)");
    glow.addColorStop(0.58, "rgba(71, 108, 155, 0.26)");
    glow.addColorStop(1, "rgba(71, 108, 155, 0)");
  }
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, 20, 0, Math.PI * 2);
  ctx.fill();

  const drawArms = (stroke: string, width: number) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.lineCap = "round";
    for (let i = 0; i < 6; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 3);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -r);
      // 2단 가지
      ctx.moveTo(0, -r * 0.52);
      ctx.lineTo(-r * 0.26, -r * 0.76);
      ctx.moveTo(0, -r * 0.52);
      ctx.lineTo(r * 0.26, -r * 0.76);
      ctx.moveTo(0, -r * 0.78);
      ctx.lineTo(-r * 0.16, -r * 0.94);
      ctx.moveTo(0, -r * 0.78);
      ctx.lineTo(r * 0.16, -r * 0.94);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  };

  // 외곽 대비 테두리 후 순백 결정
  drawArms(isNight ? "rgba(56, 189, 248, 0.45)" : "rgba(51, 84, 126, 0.58)", 3.2);
  drawArms(isNight ? "#f0f9ff" : "#ffffff", 1.7);

  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(cx, cy, 2.3, 0, Math.PI * 2);
  ctx.fill();
  return c;
}

/** 중·원경 부드러운 보케 눈송이 스프라이트 */
function createSnowPuffSprite(isNight: boolean): HTMLCanvasElement {
  const sz = 24;
  const cx = sz / 2;
  const cy = sz / 2;
  const c = document.createElement("canvas");
  c.width = sz;
  c.height = sz;
  const ctx = c.getContext("2d");
  if (!ctx) return c;

  if (!isNight) {
    // 낮 설경 위에서도 눈송이 경계가 또렷하도록 얇은 쿨슬레이트 외곽 링
    ctx.fillStyle = "rgba(51, 84, 126, 0.34)";
    ctx.beginPath();
    ctx.arc(cx, cy, 9.2, 0, Math.PI * 2);
    ctx.fill();
  }
  const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, 9.5);
  if (isNight) {
    g.addColorStop(0, "rgba(255, 255, 255, 1)");
    g.addColorStop(0.5, "rgba(224, 242, 254, 0.85)");
    g.addColorStop(1, "rgba(186, 230, 253, 0)");
  } else {
    g.addColorStop(0, "rgba(255, 255, 255, 1)");
    g.addColorStop(0.65, "rgba(241, 248, 255, 0.92)");
    g.addColorStop(1, "rgba(203, 224, 245, 0)");
  }
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, 9.5, 0, Math.PI * 2);
  ctx.fill();
  return c;
}

interface SpriteBank {
  key: string;
  clouds: [HTMLCanvasElement, HTMLCanvasElement, HTMLCanvasElement];
  shadow: HTMLCanvasElement;
  snowCrystal: HTMLCanvasElement;
  snowPuff: HTMLCanvasElement;
}

function getSpriteColors(
  kind: WeatherKind,
  mood: ResolvedMood,
): { top: [number, number, number]; base: [number, number, number]; key: string } {
  if (mood === "night") {
    return kind === "rain" || kind === "overcast"
      ? { top: [115, 134, 162], base: [30, 41, 59], key: "night-dark" }
      : { top: [158, 178, 206], base: [51, 65, 85], key: "night-soft" };
  }
  if (mood === "sunset") {
    return kind === "rain" || kind === "overcast"
      ? { top: [203, 184, 182], base: [90, 88, 112], key: "sunset-dark" }
      : { top: [255, 236, 214], base: [190, 128, 108], key: "sunset-warm" };
  }
  if (kind === "rain" || kind === "sleet") {
    return { top: [198, 212, 228], base: [71, 92, 118], key: "day-rain" };
  }
  if (kind === "overcast") {
    return { top: [222, 232, 244], base: [100, 122, 150], key: "day-overcast" };
  }
  return { top: [255, 255, 255], base: [130, 162, 198], key: "day-bright" };
}

/** 태양 광륜 및 디스크 (낮·노을 겸용) */
function drawSunDisc(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  isSunset: boolean,
  alphaScale: number,
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.globalAlpha = alphaScale;

  // 바깥 대기 산란 광륜
  const haloR = r * 3.8;
  const halo = ctx.createRadialGradient(0, 0, r * 0.4, 0, 0, haloR);
  if (isSunset) {
    halo.addColorStop(0, "rgba(255, 237, 213, 0.72)");
    halo.addColorStop(0.28, "rgba(251, 146, 60, 0.36)");
    halo.addColorStop(0.65, "rgba(249, 115, 22, 0.11)");
    halo.addColorStop(1, "rgba(249, 115, 22, 0)");
  } else {
    halo.addColorStop(0, "rgba(255, 251, 235, 0.78)");
    halo.addColorStop(0.3, "rgba(253, 224, 71, 0.32)");
    halo.addColorStop(0.65, "rgba(250, 204, 21, 0.08)");
    halo.addColorStop(1, "rgba(250, 204, 21, 0)");
  }
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, haloR, 0, Math.PI * 2);
  ctx.fill();

  // 태양 본체
  const disc = ctx.createRadialGradient(-r * 0.25, -r * 0.25, r * 0.1, 0, 0, r);
  if (isSunset) {
    disc.addColorStop(0, "#fffbeb");
    disc.addColorStop(0.6, "#fdba74");
    disc.addColorStop(1, "#f97316");
  } else {
    disc.addColorStop(0, "#ffffff");
    disc.addColorStop(0.65, "#fef08a");
    disc.addColorStop(1, "#f59e0b");
  }
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

/**
 * 구면 명암 경계선(Terminator)·지구조(Earthshine)·달의 바다 음영을 포함한 정밀 달 위상 렌더러.
 * 야경에서는 은백색 코로나와 함께 선명히, 낮달에서는 반투명 아이보리 실루엣으로 그린다.
 */
function drawMoonDisc(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  moon: MoonPosition & MoonIllumination,
  isNight: boolean,
  alphaScale: number,
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.globalAlpha = alphaScale;

  // 1) 은은한 달빛 코로나 (월령 밝기에 비례)
  const glowR = r * (isNight ? 3.2 : 1.9);
  const corona = ctx.createRadialGradient(0, 0, r * 0.55, 0, 0, glowR);
  if (isNight) {
    const a = 0.18 + 0.24 * moon.fraction;
    corona.addColorStop(0, `rgba(224, 242, 254, ${a.toFixed(3)})`);
    corona.addColorStop(0.45, `rgba(186, 230, 253, ${(a * 0.42).toFixed(3)})`);
    corona.addColorStop(1, "rgba(147, 197, 253, 0)");
  } else {
    corona.addColorStop(0, "rgba(255, 255, 255, 0.2)");
    corona.addColorStop(1, "rgba(255, 255, 255, 0)");
  }
  ctx.fillStyle = corona;
  ctx.beginPath();
  ctx.arc(0, 0, glowR, 0, Math.PI * 2);
  ctx.fill();

  // 2) 어두운 반구 (지구조 earthshine) + 외곽 림
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = isNight ? "rgba(20, 32, 54, 0.9)" : "rgba(148, 163, 184, 0.12)";
  ctx.fill();
  ctx.strokeStyle = isNight ? "rgba(186, 230, 253, 0.34)" : "rgba(255, 255, 255, 0.38)";
  ctx.lineWidth = 1;
  ctx.stroke();

  // 3) 밝은 반구 구면 명암 경계선 (북반구 의왕 기준 상현 오른쪽·하현 왼쪽)
  const f = clamp(moon.fraction, 0, 1);
  if (f > 0.015) {
    const tilt = clamp(moon.parallacticAngleRad * 0.45, -0.52, 0.52);
    ctx.rotate(tilt);

    ctx.beginPath();
    if (f >= 0.985) {
      ctx.arc(0, 0, r, 0, Math.PI * 2);
    } else {
      const rx = Math.max(0.1, r * Math.abs(1 - 2 * f));
      if (moon.waxing) {
        ctx.arc(0, 0, r, -Math.PI / 2, Math.PI / 2, false);
        if (f < 0.5) {
          ctx.ellipse(0, 0, rx, r, 0, Math.PI / 2, -Math.PI / 2, true);
        } else {
          ctx.ellipse(0, 0, rx, r, 0, Math.PI / 2, (3 * Math.PI) / 2, false);
        }
      } else {
        ctx.arc(0, 0, r, Math.PI / 2, (3 * Math.PI) / 2, false);
        if (f < 0.5) {
          ctx.ellipse(0, 0, rx, r, 0, (3 * Math.PI) / 2, Math.PI / 2, true);
        } else {
          ctx.ellipse(0, 0, rx, r, 0, -Math.PI / 2, Math.PI / 2, false);
        }
      }
      ctx.closePath();
    }

    ctx.save();
    ctx.clip();

    const lit = ctx.createRadialGradient(-r * 0.22, -r * 0.22, r * 0.1, 0, 0, r * 1.05);
    if (isNight) {
      lit.addColorStop(0, "#fffef5");
      lit.addColorStop(0.55, "#edf2f7");
      lit.addColorStop(1, "#cbd5e1");
    } else {
      lit.addColorStop(0, "rgba(255, 255, 255, 0.78)");
      lit.addColorStop(1, "rgba(226, 232, 240, 0.58)");
    }
    ctx.fillStyle = lit;
    ctx.fillRect(-r - 1, -r - 1, r * 2 + 2, r * 2 + 2);

    // 은은한 달의 바다(maria) 음영 디테일
    ctx.fillStyle = isNight ? "rgba(100, 116, 139, 0.16)" : "rgba(100, 116, 139, 0.1)";
    const spots: [number, number, number][] = [
      [-r * 0.24, -r * 0.18, r * 0.25],
      [r * 0.18, -r * 0.3, r * 0.2],
      [r * 0.28, r * 0.08, r * 0.22],
      [-r * 0.06, r * 0.28, r * 0.17],
    ];
    for (const [sx, sy, sr] of spots) {
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  ctx.restore();
}

/** 천체 옆 작은 캡슐 라벨 (안전 영역 내부 자동 정렬) */
function drawCelestialLabel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  isNight: boolean,
  alpha: number,
  safeLeft: number,
  safeRight: number,
  safeTop: number,
  safeBottom: number,
) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = '700 10.5px Pretendard, -apple-system, "Apple SD Gothic Neo", sans-serif';
  const tw = Math.ceil(ctx.measureText(text).width);
  const bw = tw + 14;
  const bh = 20;
  const bx = clamp(x - bw / 2, safeLeft, Math.max(safeLeft, safeRight - bw));
  let by = y + 20;
  if (by + bh > safeBottom) {
    by = Math.max(safeTop, y - 20 - bh);
  }

  ctx.fillStyle = isNight ? "rgba(11, 20, 38, 0.78)" : "rgba(255, 255, 255, 0.86)";
  ctx.strokeStyle = isNight ? "rgba(186, 230, 253, 0.32)" : "rgba(15, 23, 42, 0.12)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh, 999);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = isNight ? "#e2e8f0" : "#0f172a";
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  ctx.fillText(text, bx + bw / 2, by + bh / 2 + 0.5);
  ctx.restore();
}

/**
 * 의왕시 행정경계(398개 꼭짓점) 내부에만 실시간 기상청 구름·바람·비·눈과
 * 실시간 해(햇살·구름 그림자)·달(은은한 달빛·정밀 위상) 연출을 동기화하는 경량 캔버스 오버레이.
 */
export default function UiwangWeatherOverlay({
  map,
  enabled,
  weather,
  resolvedMood,
  lightingMood = "auto",
  sheetOpen = false,
}: {
  map: MlMap | null;
  enabled: boolean;
  weather: WeatherNow | null;
  resolvedMood: ResolvedMood;
  lightingMood?: LightingMood;
  sheetOpen?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef({ enabled, weather, resolvedMood, lightingMood, sheetOpen });
  useEffect(() => {
    stateRef.current = { enabled, weather, resolvedMood, lightingMood, sheetOpen };
  }, [enabled, weather, resolvedMood, lightingMood, sheetOpen]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !map || !enabled) {
      if (canvas) {
        const ctx = canvas.getContext("2d");
        ctx?.clearRect(0, 0, canvas.width, canvas.height);
      }
      return;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const clouds = buildClouds();
    const drops = buildDrops();
    const windStreams = buildWindStreams();
    let spriteBank: SpriteBank | null = null;
    let rafId: number | null = null;
    let lastTs = performance.now();
    let elapsedTotal = 0;

    let celestialKey = `${stateRef.current.resolvedMood}:${stateRef.current.lightingMood}:${stateRef.current.weather?.sky ?? ""}:${stateRef.current.weather?.precipitation ?? ""}`;
    let celestialLastMs = Date.now();
    let celestial: CelestialScene = resolveCelestialScene(
      stateRef.current.resolvedMood,
      stateRef.current.lightingMood === "auto",
      new Date(celestialLastMs),
      stateRef.current.weather,
    );

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    const ensureSprites = (kind: WeatherKind, mood: ResolvedMood): SpriteBank => {
      const palette = getSpriteColors(kind, mood);
      const isNight = mood === "night" || mood === "twin";
      const bankKey = `${palette.key}:${isNight ? "n" : "d"}`;
      if (spriteBank && spriteBank.key === bankKey) return spriteBank;
      spriteBank = {
        key: bankKey,
        clouds: [
          createCloudSprite(0, palette.top, palette.base),
          createCloudSprite(1, palette.top, palette.base),
          createCloudSprite(2, palette.top, palette.base),
        ],
        shadow: createShadowSprite(),
        snowCrystal: createSnowCrystalSprite(isNight),
        snowPuff: createSnowPuffSprite(isNight),
      };
      return spriteBank;
    };

    const syncSize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(1, Math.round(rect.width * dpr));
      const h = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      return { cssW: rect.width || 1, cssH: rect.height || 1, dpr };
    };

    const drawFrame = (nowTs: number, stepMotion: boolean) => {
      const dt = stepMotion ? Math.min(0.08, Math.max(0.004, (nowTs - lastTs) / 1000)) : 0;
      lastTs = nowTs;
      elapsedTotal += dt;

      const { cssW, cssH, dpr } = syncSize();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssW, cssH);

      const {
        weather: curWeather,
        resolvedMood: mood,
        lightingMood: lMood,
        sheetOpen: curSheetOpen,
      } = stateRef.current;

      const curCelestialKey = `${mood}:${lMood}:${curWeather?.sky ?? ""}:${curWeather?.precipitation ?? ""}`;
      const wallNow = Date.now();
      if (curCelestialKey !== celestialKey || wallNow - celestialLastMs >= 30_000) {
        celestialKey = curCelestialKey;
        celestialLastMs = wallNow;
        celestial = resolveCelestialScene(mood, lMood === "auto", new Date(wallNow), curWeather);
      }

      const kind = classifyWeather(curWeather);
      const sprites = ensureSprites(kind, mood);

      // 1) 의왕시 398개 행정경계 폴리곤 화면 투영 + 바운딩 박스 계산
      const clipPath = new Path2D();
      let bMinX = Infinity;
      let bMaxX = -Infinity;
      let bMinY = Infinity;
      let bMaxY = -Infinity;
      for (let i = 0; i < UIWANG_BOUNDARY.length; i++) {
        const [lat, lng] = UIWANG_BOUNDARY[i];
        const pt = map.project([lng, lat]);
        if (i === 0) clipPath.moveTo(pt.x, pt.y);
        else clipPath.lineTo(pt.x, pt.y);
        if (pt.x < bMinX) bMinX = pt.x;
        if (pt.x > bMaxX) bMaxX = pt.x;
        if (pt.y < bMinY) bMinY = pt.y;
        if (pt.y > bMaxY) bMaxY = pt.y;
      }
      clipPath.closePath();

      // 의왕시가 화면 밖에 완전히 벗어나 있으면 스킵
      if (bMaxX < -40 || bMinX > cssW + 40 || bMaxY < -40 || bMinY > cssH + 40) {
        return;
      }

      const zoom = map.getZoom();
      const pitchDeg = map.getPitch();
      const pitchRad = (pitchDeg * Math.PI) / 180;
      const bearingDeg = map.getBearing();
      const bearingRad = (bearingDeg * Math.PI) / 180;

      // 의왕 중심에서 현재 광원(해/달) 방위로 향하는 화면 단위벡터 계산
      const cityCenterPt = map.project([126.982, 37.356]);
      const dirToScreenVec = (azDeg: number): { ux: number; uy: number } => {
        const azRad = (azDeg * Math.PI) / 180;
        const probePt = map.project([
          126.982 + Math.sin(azRad) * 0.075,
          37.356 + Math.cos(azRad) * 0.06,
        ]);
        const dx = probePt.x - cityCenterPt.x;
        const dy = probePt.y - cityCenterPt.y;
        const len = Math.hypot(dx, dy) || 1;
        return { ux: dx / len, uy: dy / len };
      };
      const activeVec = dirToScreenVec(celestial.activeAzimuthDeg);

      // 기상청 풍향(VEC: 바람이 불어오는 방위°) → 실제 이동 방위(toDeg = VEC + 180°)
      const windFromDeg =
        typeof curWeather?.windDir === "number" && Number.isFinite(curWeather.windDir)
          ? curWeather.windDir
          : 290;
      const windToRad = (((windFromDeg + 180) % 360) * Math.PI) / 180;
      const rawWind =
        typeof curWeather?.windSpeed === "number" && Number.isFinite(curWeather.windSpeed)
          ? curWeather.windSpeed
          : 2.6;
      const windClamped = Math.max(1.2, Math.min(12, rawWind));

      // 지리 좌표 구름 이동 속도
      const degPerSec = 0.00048 * (0.65 + windClamped * 0.22);
      const dLat = Math.cos(windToRad) * degPerSec * dt;
      const dLng = (Math.sin(windToRad) * degPerSec * dt) / Math.cos((37.35 * Math.PI) / 180);

      // 줌인할수록 구름 불투명도를 자연스럽게 낮춰 건물·버스·장소 핀 가독성을 지킨다
      const zoomCloudFade =
        zoom <= 13.0 ? 1 : zoom >= 16.4 ? 0.22 : 1 - ((zoom - 13.0) / 3.4) * 0.78;
      const zoomScale = Math.max(0.55, Math.min(2.6, Math.pow(2, (zoom - 12.2) * 0.65)));

      const cloudConfig: Record<
        WeatherKind,
        { count: number; alpha: number; shadowAlpha: number; wash: string | null }
      > = {
        clear: {
          count: 7,
          alpha: 0.36,
          shadowAlpha: 0.14,
          wash: mood === "day" ? "rgba(254, 249, 195, 0.04)" : null,
        },
        "partly-cloudy": {
          count: 16,
          alpha: 0.56,
          shadowAlpha: 0.22,
          wash: mood === "night" ? "rgba(30, 41, 59, 0.08)" : "rgba(224, 242, 254, 0.05)",
        },
        overcast: {
          count: 25,
          alpha: 0.68,
          shadowAlpha: 0.26,
          wash: mood === "night" ? "rgba(15, 23, 42, 0.18)" : "rgba(148, 163, 184, 0.12)",
        },
        rain: {
          count: 26,
          alpha: 0.72,
          shadowAlpha: 0.28,
          wash: mood === "night" ? "rgba(15, 23, 42, 0.22)" : "rgba(71, 85, 105, 0.15)",
        },
        snow: {
          count: 24,
          alpha: 0.66,
          shadowAlpha: 0.2,
          wash: mood === "night" ? "rgba(30, 41, 59, 0.16)" : "rgba(226, 232, 240, 0.14)",
        },
        sleet: {
          count: 25,
          alpha: 0.7,
          shadowAlpha: 0.24,
          wash: mood === "night" ? "rgba(15, 23, 42, 0.2)" : "rgba(100, 116, 139, 0.14)",
        },
      };

      const cfg = cloudConfig[kind];

      ctx.save();
      ctx.clip(clipPath);

      // 2) 의왕시 내부 대기 분위기 톤 + 해/달 방향성 은은한 채광 글로우
      if (cfg.wash) {
        ctx.fillStyle = cfg.wash;
        ctx.fillRect(
          Math.max(0, bMinX - 4),
          Math.max(0, bMinY - 4),
          Math.min(cssW, bMaxX + 4) - Math.max(0, bMinX - 4),
          Math.min(cssH, bMaxY + 4) - Math.max(0, bMinY - 4),
        );
      }

      if (celestial.activeAltitudeDeg > -1) {
        const halfSpan = Math.max(bMaxX - bMinX, bMaxY - bMinY) * 0.56;
        const gStartX = cityCenterPt.x + activeVec.ux * halfSpan;
        const gStartY = cityCenterPt.y + activeVec.uy * halfSpan;
        const gEndX = cityCenterPt.x - activeVec.ux * halfSpan;
        const gEndY = cityCenterPt.y - activeVec.uy * halfSpan;
        const skyFade = zoom <= 14.5 ? 1 : zoom >= 16.8 ? 0.35 : 1 - ((zoom - 14.5) / 2.3) * 0.65;
        const clearFactor = kind === "rain" || kind === "overcast" ? 0.35 : 1;

        const washGrad = ctx.createLinearGradient(gStartX, gStartY, gEndX, gEndY);
        if (mood === "night") {
          const moonGlow = (0.05 + 0.095 * celestial.effMoon.fraction) * skyFade * clearFactor;
          washGrad.addColorStop(0, `rgba(186, 230, 253, ${moonGlow.toFixed(3)})`);
          washGrad.addColorStop(0.5, `rgba(224, 242, 254, ${(moonGlow * 0.35).toFixed(3)})`);
          washGrad.addColorStop(1, "rgba(186, 230, 253, 0)");
        } else if (mood === "sunset") {
          const sunGlow = 0.16 * skyFade * clearFactor;
          washGrad.addColorStop(0, `rgba(251, 146, 60, ${sunGlow.toFixed(3)})`);
          washGrad.addColorStop(0.45, `rgba(253, 186, 116, ${(sunGlow * 0.45).toFixed(3)})`);
          washGrad.addColorStop(1, "rgba(251, 146, 60, 0)");
        } else {
          const sunGlow = 0.09 * skyFade * clearFactor;
          washGrad.addColorStop(0, `rgba(255, 251, 235, ${sunGlow.toFixed(3)})`);
          washGrad.addColorStop(0.48, `rgba(254, 243, 199, ${(sunGlow * 0.38).toFixed(3)})`);
          washGrad.addColorStop(1, "rgba(255, 251, 235, 0)");
        }
        ctx.fillStyle = washGrad;
        ctx.fillRect(
          Math.max(0, bMinX - 4),
          Math.max(0, bMinY - 4),
          Math.min(cssW, bMaxX + 4) - Math.max(0, bMinX - 4),
          Math.min(cssH, bMaxY + 4) - Math.max(0, bMinY - 4),
        );

        // 경계 바깥 광원 쪽에서 부드럽게 퍼져 들어오는 원형 대기 빛 번짐 (경계선 없는 자연스러운 채광/달빛)
        if (clearFactor > 0.5 && skyFade > 0.35) {
          const bloomCx = cityCenterPt.x + activeVec.ux * halfSpan * 0.92;
          const bloomCy = cityCenterPt.y + activeVec.uy * halfSpan * 0.92;
          const bloomR = halfSpan * 1.45;
          const bloom = ctx.createRadialGradient(bloomCx, bloomCy, 0, bloomCx, bloomCy, bloomR);
          if (mood === "night") {
            const mAlpha = (0.075 + 0.085 * celestial.effMoon.fraction) * skyFade;
            bloom.addColorStop(0, `rgba(224, 242, 254, ${mAlpha.toFixed(3)})`);
            bloom.addColorStop(0.45, `rgba(186, 230, 253, ${(mAlpha * 0.42).toFixed(3)})`);
            bloom.addColorStop(1, "rgba(186, 230, 253, 0)");
          } else if (mood === "sunset") {
            const sAlpha = 0.14 * skyFade;
            bloom.addColorStop(0, `rgba(253, 186, 116, ${sAlpha.toFixed(3)})`);
            bloom.addColorStop(0.5, `rgba(251, 146, 60, ${(sAlpha * 0.35).toFixed(3)})`);
            bloom.addColorStop(1, "rgba(251, 146, 60, 0)");
          } else {
            const sAlpha = 0.095 * skyFade;
            bloom.addColorStop(0, `rgba(255, 251, 235, ${sAlpha.toFixed(3)})`);
            bloom.addColorStop(0.5, `rgba(254, 243, 199, ${(sAlpha * 0.35).toFixed(3)})`);
            bloom.addColorStop(1, "rgba(255, 251, 235, 0)");
          }
          ctx.fillStyle = bloom;
          ctx.fillRect(
            Math.max(0, bMinX - 4),
            Math.max(0, bMinY - 4),
            Math.min(cssW, bMaxX + 4) - Math.max(0, bMinX - 4),
            Math.min(cssH, bMaxY + 4) - Math.max(0, bMinY - 4),
          );
        }
      }

      // 2-C) 백운호수 · 왕송호수 수면 윤슬 (실시간 해·달 반사 광택)
      if (
        zoom >= 12.2 &&
        mood !== "twin" &&
        celestial.skyClearness > 0.48 &&
        celestial.activeAltitudeDeg > 1
      ) {
        const lakeFade = clamp((zoom - 12.2) / 2.2, 0, 1) * celestial.skyClearness;
        const glintColor =
          mood === "night"
            ? "224, 242, 254"
            : mood === "sunset" || celestial.activeAltitudeDeg < 14
              ? "255, 224, 168"
              : "255, 255, 255";
        const baseGlintAlpha =
          mood === "night"
            ? (0.14 + 0.16 * celestial.effMoon.fraction) * lakeFade
            : 0.24 * lakeFade;
        ctx.save();
        for (let zi = 0; zi < UIWANG_LAKE_SHIMMER_ZONES.length; zi++) {
          const z = UIWANG_LAKE_SHIMMER_ZONES[zi];
          const cPt = map.project([z.lng, z.lat]);
          if (cPt.x < -120 || cPt.x > cssW + 120 || cPt.y < -120 || cPt.y > cssH + 120) {
            continue;
          }
          // 호수 위 미세한 잔물결 반짝임(윤슬)
          for (let k = 0; k < 18; k++) {
            const ang = k * 2.39996 + zi * 1.7;
            const dist = Math.sqrt((k + 0.5) / 18) * 0.64;
            const gLng = z.lng + Math.cos(ang) * z.rxDeg * dist;
            const gLat = z.lat + Math.sin(ang) * z.ryDeg * dist;
            const pt = map.project([gLng, gLat]);
            if (pt.x < 0 || pt.x > cssW || pt.y < 0 || pt.y > cssH) continue;
            const pulse = 0.5 + 0.5 * Math.sin(elapsedTotal * (1.8 + (k % 5) * 0.35) + k * 2.1 + zi * 3.1);
            const a = baseGlintAlpha * (0.18 + 0.82 * pulse * pulse * pulse);
            if (a < 0.03) continue;
            const w = (1.6 + (k % 3) * 0.9) * clamp(zoomScale, 0.7, 1.35);
            const h = Math.max(0.65, w * 0.2);
            ctx.fillStyle = `rgba(${glintColor}, ${a.toFixed(3)})`;
            ctx.beginPath();
            ctx.ellipse(pt.x, pt.y, w, h, 0, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
      }

      // 3) 지면 구름 그림자 (실제 해·달의 반대 방향으로 투사, 지평선 아래에서는 자연스럽게 감쇠)
      const shAzRad = (celestial.shadowBearingDeg * Math.PI) / 180;
      const shDistDeg = clamp(0.0014 + 0.0011 * celestial.shadowLengthRatio, 0.0015, 0.0056);
      const shLngOff = (Math.sin(shAzRad) * shDistDeg) / Math.cos((37.35 * Math.PI) / 180);
      const shLatOff = Math.cos(shAzRad) * shDistDeg;
      const celestialShadowGate =
        celestial.activeAltitudeDeg > -1
          ? clamp((celestial.activeAltitudeDeg + 1) / 8, 0.15, 1) *
            (celestial.activeBody === "moon" ? 0.45 : 1)
          : 0.12;

      const shadowAlphaBase = cfg.shadowAlpha * zoomCloudFade * celestialShadowGate;
      if (shadowAlphaBase > 0.02) {
        for (let i = 0; i < cfg.count; i++) {
          const c = clouds[i];
          if (stepMotion) {
            c.lat += dLat * c.speedMul;
            c.lng += dLng * c.speedMul;
            if (c.lat > MAX_LAT) c.lat -= SPAN_LAT;
            else if (c.lat < MIN_LAT) c.lat += SPAN_LAT;
            if (c.lng > MAX_LNG) c.lng -= SPAN_LNG;
            else if (c.lng < MIN_LNG) c.lng += SPAN_LNG;
          }
          const sh = map.project([c.lng + shLngOff * c.altitude, c.lat + shLatOff * c.altitude]);
          const sw = 132 * c.sizeFactor * zoomScale;
          const shH = 78 * c.sizeFactor * zoomScale;
          if (sh.x + sw < 0 || sh.x - sw > cssW || sh.y + shH < 0 || sh.y - shH > cssH) continue;
          ctx.globalAlpha = shadowAlphaBase * c.alphaMul;
          ctx.drawImage(sprites.shadow, sh.x - sw / 2, sh.y - shH / 2, sw, shH);
        }
      } else if (stepMotion) {
        for (let i = 0; i < cfg.count; i++) {
          const c = clouds[i];
          c.lat += dLat * c.speedMul;
          c.lng += dLng * c.speedMul;
          if (c.lat > MAX_LAT) c.lat -= SPAN_LAT;
          else if (c.lat < MIN_LAT) c.lat += SPAN_LAT;
          if (c.lng > MAX_LNG) c.lng -= SPAN_LNG;
          else if (c.lng < MIN_LNG) c.lng += SPAN_LNG;
        }
      }

      // 4) 상공 3D 고도 시차 볼류메트릭 구름
      const cloudAlphaBase = cfg.alpha * zoomCloudFade;
      const pitchLift = Math.sin(pitchRad);
      for (let i = 0; i < cfg.count; i++) {
        const c = clouds[i];
        const pt = map.project([c.lng, c.lat]);
        const liftY = 26 * c.altitude * pitchLift * zoomScale;
        const cw = 158 * c.sizeFactor * zoomScale;
        const ch = 96 * c.sizeFactor * zoomScale;
        const drawX = pt.x - cw / 2;
        const drawY = pt.y - liftY - ch / 2;
        if (drawX + cw < -20 || drawX > cssW + 20 || drawY + ch < -20 || drawY > cssH + 20) {
          continue;
        }
        ctx.globalAlpha = Math.min(0.88, cloudAlphaBase * c.alphaMul);
        ctx.drawImage(sprites.clouds[c.variant], drawX, drawY, cw, ch);
      }

      // 4-B) 의왕시 전용 실시간 풍향(VEC)·풍속(WSD) 유선(스트림라인) 흐름 시각화
      {
        const bf = beaufortFromMps(rawWind);
        const wSpeedClamped = Math.max(0.4, Math.min(18, rawWind));
        const activeStreams = Math.min(
          windStreams.length,
          Math.round(38 + Math.min(1, wSpeedClamped / 8) * 38),
        );
        const cos37 = Math.cos((37.35 * Math.PI) / 180);
        const dirLat = Math.cos(windToRad);
        const dirLng = Math.sin(windToRad) / cos37;
        const streamDegPerSec = 0.00115 + wSpeedClamped * 0.00058;
        const baseTailDeg = 0.0024 + Math.min(12, wSpeedClamped) * 0.00044;
        const windZoomFade =
          zoom <= 13.5 ? 1 : zoom >= 17.0 ? 0.35 : 1 - ((zoom - 13.5) / 3.5) * 0.65;
        const [wr, wg, wb] =
          mood === "night"
            ? [
                Math.min(255, Math.round(bf.rgb[0] * 0.65 + 95)),
                Math.min(255, Math.round(bf.rgb[1] * 0.65 + 95)),
                Math.min(255, Math.round(bf.rgb[2] * 0.65 + 95)),
              ]
            : bf.rgb;
        const latMinW = UIWANG_BBOX.minLat - 0.006;
        const latMaxW = UIWANG_BBOX.maxLat + 0.006;
        const lngMinW = UIWANG_BBOX.minLng - 0.007;
        const lngMaxW = UIWANG_BBOX.maxLng + 0.007;
        const latSpanW = latMaxW - latMinW;
        const lngSpanW = lngMaxW - lngMinW;
        const windAlphaMax =
          (mood === "night" ? 0.68 : 0.72) *
          (0.72 + Math.min(1, wSpeedClamped / 6) * 0.28) *
          windZoomFade;

        ctx.lineCap = "round";
        ctx.lineJoin = "round";

        for (let i = 0; i < activeStreams; i++) {
          const s = windStreams[i];
          if (stepMotion) {
            s.age += dt;
            s.lat += dirLat * streamDegPerSec * s.speedMul * dt;
            s.lng += dirLng * streamDegPerSec * s.speedMul * dt;
            if (s.age >= s.maxAge) {
              s.age -= s.maxAge;
            }
            if (s.lat > latMaxW) s.lat -= latSpanW;
            else if (s.lat < latMinW) s.lat += latSpanW;
            if (s.lng > lngMaxW) s.lng -= lngSpanW;
            else if (s.lng < lngMinW) s.lng += lngSpanW;
          }

          const life = s.age / s.maxAge;
          const fade = life < 0.18 ? life / 0.18 : life > 0.78 ? (1 - life) / 0.22 : 1;
          const alpha = Math.max(0, windAlphaMax * fade);
          if (alpha < 0.03) continue;

          const tailDeg = baseTailDeg * s.lenMul;
          const headPt = map.project([s.lng, s.lat]);
          const tailPt = map.project([s.lng - dirLng * tailDeg, s.lat - dirLat * tailDeg]);

          const dx = headPt.x - tailPt.x;
          const dy = headPt.y - tailPt.y;
          const pxLen = Math.hypot(dx, dy);
          if (pxLen < 8 || pxLen > 240) continue;
          if (
            Math.max(headPt.x, tailPt.x) < -20 ||
            Math.min(headPt.x, tailPt.x) > cssW + 20 ||
            Math.max(headPt.y, tailPt.y) < -20 ||
            Math.min(headPt.y, tailPt.y) > cssH + 20
          ) {
            continue;
          }

          const nx = -dy / pxLen;
          const ny = dx / pxLen;
          const bend = Math.sin(elapsedTotal * 1.4 + s.phase) * Math.min(7, pxLen * 0.14);
          const midX = (tailPt.x + headPt.x) * 0.5 + nx * bend;
          const midY = (tailPt.y + headPt.y) * 0.5 + ny * bend;

          const grad = ctx.createLinearGradient(tailPt.x, tailPt.y, headPt.x, headPt.y);
          grad.addColorStop(0, `rgba(${wr},${wg},${wb},0)`);
          grad.addColorStop(0.55, `rgba(${wr},${wg},${wb},${(alpha * 0.72).toFixed(3)})`);
          grad.addColorStop(1, `rgba(${wr},${wg},${wb},${alpha.toFixed(3)})`);

          ctx.globalAlpha = 1;
          ctx.strokeStyle = grad;
          ctx.lineWidth = wSpeedClamped >= 7 ? 2.4 : 1.9;
          ctx.beginPath();
          ctx.moveTo(tailPt.x, tailPt.y);
          ctx.quadraticCurveTo(midX, midY, headPt.x, headPt.y);
          ctx.stroke();

          if (s.withArrow && pxLen >= 18) {
            const ang = Math.atan2(headPt.y - midY, headPt.x - midX);
            const aLen = Math.min(6.8, Math.max(4.5, pxLen * 0.18));
            ctx.strokeStyle = `rgba(${wr},${wg},${wb},${Math.min(0.95, alpha * 1.18).toFixed(3)})`;
            ctx.lineWidth = wSpeedClamped >= 7 ? 2.1 : 1.65;
            ctx.beginPath();
            ctx.moveTo(
              headPt.x - Math.cos(ang - 0.52) * aLen,
              headPt.y - Math.sin(ang - 0.52) * aLen,
            );
            ctx.lineTo(headPt.x, headPt.y);
            ctx.lineTo(
              headPt.x - Math.cos(ang + 0.52) * aLen,
              headPt.y - Math.sin(ang + 0.52) * aLen,
            );
            ctx.stroke();
          }
        }
      }

      // 5) 의왕시 전용 비·눈·진눈깨비 파티클 (눈은 3단 원근 레이어 + 회전 6각 함박눈 결정으로 렌더링)
      if (kind === "rain" || kind === "snow" || kind === "sleet") {
        const rainMm =
          typeof curWeather?.rain1h === "number" && Number.isFinite(curWeather.rain1h)
            ? curWeather.rain1h
            : 2;
        const snowCm =
          typeof curWeather?.snow1h === "number" && Number.isFinite(curWeather.snow1h)
            ? curWeather.snow1h
            : rainMm;
        const isFlurry = /날림/.test(curWeather?.precipitation ?? "");
        const intensity =
          kind === "snow"
            ? isFlurry
              ? 0.65
              : Math.max(0.85, Math.min(1.65, 0.95 + snowCm * 0.16))
            : Math.max(0.55, Math.min(1.4, 0.65 + rainMm * 0.08));
        const baseCount = kind === "snow" ? 155 : kind === "sleet" ? 140 : 105;
        const activeDrops = Math.min(drops.length, Math.round(baseCount * intensity));
        const boxX = Math.max(0, bMinX);
        const boxY = Math.max(0, bMinY);
        const boxW = Math.max(40, Math.min(cssW, bMaxX) - boxX);
        const boxH = Math.max(40, Math.min(cssH, bMaxY) - boxY);

        const screenWindX = Math.sin(windToRad - bearingRad) * Math.min(1, windClamped / 7);
        const gustWave = Math.sin(elapsedTotal * 0.55) * 0.018;
        const precipZoomFade = zoom >= 16.5 ? 0.78 : 1;

        ctx.lineCap = "round";
        for (let i = 0; i < activeDrops; i++) {
          const d = drops[i];
          const isSnow = kind === "snow" || (kind === "sleet" && d.kind === "snow");

          if (stepMotion) {
            if (isSnow) {
              const fallMul = d.depth === 0 ? 0.1 : d.depth === 1 ? 0.15 : 0.21;
              const swayAmp = d.depth === 0 ? 0.018 : d.depth === 1 ? 0.032 : 0.048;
              d.y += fallMul * d.speed * dt;
              d.x +=
                (screenWindX * (0.06 + d.depth * 0.035) +
                  gustWave +
                  Math.sin(elapsedTotal * (1.5 + d.depth * 0.35) + d.phase) * swayAmp) *
                dt;
              if (d.depth === 2) {
                d.rot += d.spin * dt;
              }
            } else {
              d.y += 0.95 * d.speed * intensity * dt;
              d.x += screenWindX * 0.24 * d.speed * dt;
            }
            if (d.y > 1.06) {
              d.y -= 1.12;
            }
            if (d.x > 1.06) d.x -= 1.12;
            else if (d.x < -0.06) d.x += 1.12;
          }

          const px = boxX + d.x * boxW;
          const py = boxY + d.y * boxH;

          if (isSnow) {
            ctx.globalAlpha = Math.min(1, d.alpha * 0.96 * precipZoomFade);
            if (d.depth === 2) {
              // 근경 6각 함박눈 결정 (부드러운 회전)
              const drawSz = d.radius * 2.7;
              ctx.save();
              ctx.translate(px, py);
              ctx.rotate(d.rot);
              ctx.drawImage(sprites.snowCrystal, -drawSz / 2, -drawSz / 2, drawSz, drawSz);
              ctx.restore();
            } else {
              // 중·원경 부드러운 눈송이 스프라이트
              const drawSz = d.radius * (d.depth === 1 ? 2.5 : 2.2);
              ctx.drawImage(sprites.snowPuff, px - drawSz / 2, py - drawSz / 2, drawSz, drawSz);
            }
          } else {
            const dx = screenWindX * d.len * 0.42;
            const dy = d.len * 1.15;
            ctx.globalAlpha = Math.min(0.9, d.alpha * 0.88 * precipZoomFade);
            ctx.strokeStyle = mood === "night" ? "#7dd3fc" : "#0284c7";
            ctx.lineWidth = 1.65;
            ctx.beginPath();
            ctx.moveTo(px, py);
            ctx.lineTo(px + dx, py + dy);
            ctx.stroke();
          }
        }
      }

      ctx.restore();
      ctx.globalAlpha = 1;

      // 6) 의왕시 상공·외곽 림 실시간 해·달 스카이 오버레이 (원경~동네 줌 15.8 이하에서 표시)
      const celestialFade =
        zoom <= 14.3 ? 1 : zoom >= 15.8 ? 0 : 1 - (zoom - 14.3) / 1.5;
      if (celestialFade > 0.04) {
        const safeLeft = curSheetOpen && cssW >= 640 ? 408 : 56;
        const safeRight = cssW - 84;
        const safeTop = cssW >= 640 ? 128 : 154;
        const safeBottom = cssH - 86;
        const cityScreenRx = Math.max(80, (bMaxX - bMinX) * 0.5);
        const cityScreenRy = Math.max(68, (bMaxY - bMinY) * 0.5);
        const cityVisCx = clamp((bMinX + bMaxX) * 0.5, safeLeft + 40, safeRight - 40);
        const cityVisCy = clamp((bMinY + bMaxY) * 0.5, safeTop + 40, safeBottom - 40);

        const projectBodyPos = (azDeg: number, altDeg: number) => {
          const vec = dirToScreenVec(azDeg);
          const rimR = 1 / Math.hypot(vec.ux / (cityScreenRx + 26), vec.uy / (cityScreenRy + 26));
          const rimX = clamp(cityVisCx + vec.ux * rimR, safeLeft, safeRight);
          const rimY = clamp(cityVisCy + vec.uy * rimR, safeTop, safeBottom);

          // 스카이라인 시점(pitch >= 46°)이면서 카메라 정면 시야각(±66°) 안에 천체가 있을 때 하늘로 떠오름
          let relAz = ((azDeg - bearingDeg + 540) % 360) - 180;
          const inSkyCone = pitchDeg >= 46 && Math.abs(relAz) <= 66;
          let drawX = rimX;
          let drawY = rimY;
          let skyBlend = 0;
          if (inSkyCone) {
            skyBlend = clamp((pitchDeg - 46) / 16, 0, 1) * clamp((66 - Math.abs(relAz)) / 24, 0, 1);
            relAz = clamp(relAz, -62, 62);
            const skyX = clamp(
              cssW * 0.5 + (relAz / 62) * (cssW * 0.34),
              safeLeft + 18,
              safeRight - 18,
            );
            const skyY = clamp(
              safeTop + 18 + (1 - clamp(altDeg / 65, 0, 1)) * 74,
              safeTop + 12,
              safeTop + 104,
            );
            drawX = rimX * (1 - skyBlend) + skyX * skyBlend;
            drawY = rimY * (1 - skyBlend) + skyY * skyBlend;
          }
          return { drawX, drawY, skyBlend, rimR, vec };
        };

        const drawOrbitRim = (azDeg: number, color: string, alpha: number) => {
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.4;
          ctx.setLineDash([4, 5]);
          ctx.beginPath();
          for (let s = -20; s <= 20; s += 2) {
            const v = dirToScreenVec(azDeg + s);
            const rr = 1 / Math.hypot(v.ux / (cityScreenRx + 24), v.uy / (cityScreenRy + 24));
            const px = clamp(cityVisCx + v.ux * rr, safeLeft - 8, safeRight + 8);
            const py = clamp(cityVisCy + v.uy * rr, safeTop - 8, safeBottom + 8);
            if (s === -20) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();
          ctx.restore();
        };

        if (mood === "day" || mood === "sunset") {
          const sun = celestial.effSun;
          if (sun.altitudeDeg > -1.5) {
            const { drawX, drawY, skyBlend } = projectBodyPos(sun.azimuthDeg, sun.altitudeDeg);
            const isSunset = mood === "sunset" || sun.altitudeDeg < 10;
            if (skyBlend < 0.65) {
              drawOrbitRim(
                sun.azimuthDeg,
                isSunset ? "rgba(251, 146, 60, 0.55)" : "rgba(245, 158, 11, 0.45)",
                celestialFade * (1 - skyBlend) * 0.72,
              );
            }
            drawSunDisc(ctx, drawX, drawY, isSunset ? 13 : 12, isSunset, celestialFade);
            const previewTag = celestial.isPreview && celestial.previewLabel ? ` · ${celestial.previewLabel}` : "";
            drawCelestialLabel(
              ctx,
              drawX,
              drawY,
              `해${previewTag} · ${azimuthToCardinal8Ko(sun.azimuthDeg)} ${Math.round(sun.azimuthDeg)}° · ${Math.round(sun.altitudeDeg)}°`,
              false,
              celestialFade * 0.94,
              safeLeft,
              safeRight,
              safeTop,
              safeBottom,
            );
          }

          // 낮달: 실제 달이 낮 하늘 지평선 위 3° 이상 떠 있으면 함께 표시
          const dayMoon = celestial.real.moon;
          if (dayMoon.altitudeDeg > 3) {
            const { drawX, drawY } = projectBodyPos(dayMoon.azimuthDeg, dayMoon.altitudeDeg);
            drawMoonDisc(ctx, drawX, drawY, 10.5, dayMoon, false, celestialFade * 0.74);
            drawCelestialLabel(
              ctx,
              drawX,
              drawY,
              `낮달 · ${dayMoon.nameKo} ${Math.round(dayMoon.fraction * 100)}%`,
              false,
              celestialFade * 0.78,
              safeLeft,
              safeRight,
              safeTop,
              safeBottom,
            );
          }
        } else {
          // 야경 모드: 정밀 달 위상 + 은은한 달빛 궤도 아크
          const moon = celestial.effMoon;
          if (moon.altitudeDeg > 0) {
            const { drawX, drawY, skyBlend } = projectBodyPos(moon.azimuthDeg, moon.altitudeDeg);
            if (skyBlend < 0.65) {
              drawOrbitRim(
                moon.azimuthDeg,
                "rgba(186, 230, 253, 0.48)",
                celestialFade * (1 - skyBlend) * 0.75,
              );
            }
            drawMoonDisc(ctx, drawX, drawY, 14, moon, true, celestialFade * 0.96);
            const previewTag = celestial.isPreview && celestial.previewLabel ? ` · ${celestial.previewLabel}` : "";
            drawCelestialLabel(
              ctx,
              drawX,
              drawY,
              `${moon.nameKo} ${Math.round(moon.fraction * 100)}%${previewTag} · ${azimuthToCardinal8Ko(moon.azimuthDeg)} ${Math.round(moon.azimuthDeg)}°`,
              true,
              celestialFade * 0.94,
              safeLeft,
              safeRight,
              safeTop,
              safeBottom,
            );
          }
        }
      }
    };

    const tick = (ts: number) => {
      if (document.hidden) {
        rafId = null;
        return;
      }
      drawFrame(ts, true);
      rafId = requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (reducedMotion) {
        drawFrame(performance.now(), false);
        return;
      }
      if (rafId == null && !document.hidden) {
        lastTs = performance.now();
        rafId = requestAnimationFrame(tick);
      }
    };

    const onVisChange = () => {
      if (document.hidden && rafId != null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      } else if (!document.hidden) {
        startLoop();
      }
    };

    const onMapMove = () => {
      if (reducedMotion) {
        drawFrame(performance.now(), false);
      }
    };

    document.addEventListener("visibilitychange", onVisChange);
    map.on("move", onMapMove);
    map.on("resize", onMapMove);
    startLoop();

    return () => {
      if (rafId != null) cancelAnimationFrame(rafId);
      document.removeEventListener("visibilitychange", onVisChange);
      map.off("move", onMapMove);
      map.off("resize", onMapMove);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    };
  }, [map, enabled]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-[2] h-full w-full"
    />
  );
}
