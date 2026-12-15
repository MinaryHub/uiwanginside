"use client";

import { useEffect, useRef } from "react";
import type { Map as MlMap } from "maplibre-gl";
import { UIWANG_BBOX, UIWANG_BOUNDARY } from "@/lib/uiwang-boundary";
import { beaufortFromMps } from "@/lib/wind";
import type { ResolvedMood } from "@/lib/map3d";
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
  for (let i = 0; i < 140; i++) {
    out.push({
      x: rand(),
      y: rand(),
      len: 10 + rand() * 14,
      speed: 0.75 + rand() * 0.55,
      alpha: 0.35 + rand() * 0.45,
      radius: 1.4 + rand() * 2.1,
      phase: rand() * Math.PI * 2,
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
  // 1) 하부 입체 음영 베이스 (밝은 주간 지도 위에서도 3D 볼륨이 또렷하게 읽히도록 대비 확보)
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
  // 2) 상부 빛을 받은 밝은 구름 덩어리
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

interface SpriteBank {
  key: string;
  clouds: [HTMLCanvasElement, HTMLCanvasElement, HTMLCanvasElement];
  shadow: HTMLCanvasElement;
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

/**
 * 의왕시 행정경계(398개 꼭짓점) 내부에만 실시간 기상청 구름·바람·비·눈을 동기화하는 경량 캔버스 오버레이.
 *
 * - `pointer-events: none`으로 지도 조작(클릭·드래그·줌·회전)을 전혀 방해하지 않는다.
 * - 매 프레임 실제 `UIWANG_BOUNDARY`를 `map.project()`로 투영해 `ctx.clip()`하므로
 *   관외 지역(안양·군포·수원·과천)으로는 단 1픽셀도 번지지 않는다.
 * - 구름은 실제 위·경도 좌표를 갖고 풍향(VEC)·풍속(WSD)에 따라 흐르며,
 *   3D 기울기(pitch)에 연동된 고도 시차와 부드러운 지면 그림자를 함께 그린다.
 */
export default function UiwangWeatherOverlay({
  map,
  enabled,
  weather,
  resolvedMood,
}: {
  map: MlMap | null;
  enabled: boolean;
  weather: WeatherNow | null;
  resolvedMood: ResolvedMood;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef({ enabled, weather, resolvedMood });
  useEffect(() => {
    stateRef.current = { enabled, weather, resolvedMood };
  }, [enabled, weather, resolvedMood]);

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

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    const ensureSprites = (kind: WeatherKind, mood: ResolvedMood): SpriteBank => {
      const palette = getSpriteColors(kind, mood);
      if (spriteBank && spriteBank.key === palette.key) return spriteBank;
      spriteBank = {
        key: palette.key,
        clouds: [
          createCloudSprite(0, palette.top, palette.base),
          createCloudSprite(1, palette.top, palette.base),
          createCloudSprite(2, palette.top, palette.base),
        ],
        shadow: createShadowSprite(),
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

      const { weather: curWeather, resolvedMood: mood } = stateRef.current;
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
      const pitchRad = (map.getPitch() * Math.PI) / 180;
      const bearingRad = (map.getBearing() * Math.PI) / 180;

      // 기상청 풍향(VEC: 바람이 불어오는 방위°) → 실제 이동 방위(toDeg = VEC + 180°)
      // 풍향 미수신 시 한국 주풍인 서북서풍(290° → 동남동 110° 이동)을 기본 적용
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

      // 지리 좌표 구름 이동 속도 (위도·경도 deg/sec): 잔잔하면서도 살아있는 시각적 흐름
      const degPerSec = 0.00048 * (0.65 + windClamped * 0.22);
      const dLat = Math.cos(windToRad) * degPerSec * dt;
      const dLng = (Math.sin(windToRad) * degPerSec * dt) / Math.cos((37.35 * Math.PI) / 180);

      // 줌인할수록 구름 불투명도를 자연스럽게 낮춰 건물·버스·장소 핀 가독성을 지킨다
      const zoomCloudFade =
        zoom <= 13.0 ? 1 : zoom >= 16.4 ? 0.22 : 1 - ((zoom - 13.0) / 3.4) * 0.78;
      const zoomScale = Math.max(0.55, Math.min(2.6, Math.pow(2, (zoom - 12.2) * 0.65)));

      // 하늘상태별 구름 개수·투명도·대기 톤 설정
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

      // 2) 의왕시 내부 대기 분위기 톤
      if (cfg.wash) {
        ctx.fillStyle = cfg.wash;
        ctx.fillRect(
          Math.max(0, bMinX - 4),
          Math.max(0, bMinY - 4),
          Math.min(cssW, bMaxX + 4) - Math.max(0, bMinX - 4),
          Math.min(cssH, bMaxY + 4) - Math.max(0, bMinY - 4),
        );
      }

      // 3) 지면 구름 그림자 (구름보다 살짝 남동쪽 오프셋)
      const shadowAlphaBase = cfg.shadowAlpha * zoomCloudFade;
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
          const sh = map.project([c.lng + 0.0024 * c.altitude, c.lat - 0.0018 * c.altitude]);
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
        // 풍속에 따라 활성 스트림 수(38~76), 유선 길이, 흐름 속도를 직관적으로 스케일
        const activeStreams = Math.min(
          windStreams.length,
          Math.round(38 + Math.min(1, wSpeedClamped / 8) * 38),
        );
        const cos37 = Math.cos((37.35 * Math.PI) / 180);
        const dirLat = Math.cos(windToRad);
        const dirLng = Math.sin(windToRad) / cos37;
        // 풍속(m/s)에 비례하는 유선 이동 속도 (deg/sec)
        const streamDegPerSec = 0.00115 + wSpeedClamped * 0.00058;
        // 풍속에 비례하는 유선 꼬리 길이 (deg)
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

          // 수명 페이드 인/아웃 (갑작스런 점멸 방지)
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

          // 부드러운 층류 곡선 (수직 방향 미세 흔들림)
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

          // 주요 스트림 선두에 심플한 풍향 화살촉 표시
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

      // 5) 의왕시 전용 비·눈·진눈깨비 파티클
      if (kind === "rain" || kind === "snow" || kind === "sleet") {
        const rainMm =
          typeof curWeather?.rain1h === "number" && Number.isFinite(curWeather.rain1h)
            ? curWeather.rain1h
            : 2;
        const intensity = Math.max(0.55, Math.min(1.4, 0.65 + rainMm * 0.08));
        const activeDrops = Math.min(drops.length, Math.round(92 * intensity));
        const boxX = Math.max(0, bMinX);
        const boxY = Math.max(0, bMinY);
        const boxW = Math.max(40, Math.min(cssW, bMaxX) - boxX);
        const boxH = Math.max(40, Math.min(cssH, bMaxY) - boxY);

        // 지도 회전각(bearing)을 반영한 화면상 바람 수평 기울기
        const screenWindX = Math.sin(windToRad - bearingRad) * Math.min(1, windClamped / 7);
        const precipZoomFade = zoom >= 16.5 ? 0.68 : 1;

        ctx.lineCap = "round";
        for (let i = 0; i < activeDrops; i++) {
          const d = drops[i];
          const isSnow = kind === "snow" || (kind === "sleet" && d.kind === "snow");

          if (stepMotion) {
            if (isSnow) {
              d.y += 0.14 * d.speed * dt;
              d.x += (screenWindX * 0.08 + Math.sin(elapsedTotal * 1.9 + d.phase) * 0.03) * dt;
            } else {
              d.y += 0.95 * d.speed * intensity * dt;
              d.x += screenWindX * 0.24 * d.speed * dt;
            }
            if (d.y > 1.05) {
              d.y -= 1.1;
            }
            if (d.x > 1.05) d.x -= 1.1;
            else if (d.x < -0.05) d.x += 1.1;
          }

          const px = boxX + d.x * boxW;
          const py = boxY + d.y * boxH;

          if (isSnow) {
            ctx.globalAlpha = d.alpha * 0.94 * precipZoomFade;
            ctx.fillStyle = mood === "night" ? "#e0f2fe" : "#ffffff";
            ctx.strokeStyle = mood === "night" ? "rgba(125, 211, 252, 0.5)" : "rgba(71, 85, 105, 0.42)";
            ctx.lineWidth = 0.9;
            ctx.beginPath();
            ctx.arc(px, py, d.radius + 0.4, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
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
