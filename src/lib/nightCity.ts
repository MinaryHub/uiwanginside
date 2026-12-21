import type { ExpressionSpecification, Map as MlMap } from "maplibre-gl";
import { UIWANG_BOUNDARY } from "@/lib/uiwang-boundary";
import { buildLakesidePromenadeGeoJSON } from "@/lib/urbanNature";

/**
 * 야경 — 불 켜진 도시.
 *
 * 밤 모드는 건물과 바닥을 어둡게 칠하기만 해서 도시가 꺼진 것처럼 보였다.
 * 실제 야경을 이루는 빛 세 가지를 더한다.
 *
 *   1. 창문 불빛   건물 벽에 창 격자 무늬를 입힌다. 용도마다 켜진 창의 비율과 색이 다르다
 *                  (아파트는 따뜻한 전구색, 상업·오피스는 밝은 흰빛, 학교·공장은 드문드문).
 *   2. 가로등      도로를 따라 나트륨·LED 가로등 빛이 번진다. 큰길일수록 넓고 밝다.
 *   3. 도시 광채   가게·시설이 모인 곳의 바닥이 은은하게 달아오른다 (빛 공해처럼).
 *   4. 원경 불빛   멀리서 보면 창문 무늬는 너무 작아 보이지 않는다. 건물마다 불빛 한 점,
 *                  골목이 촘촘한 동네의 주황빛 번짐으로 줌 아웃해도 도시가 깨어 있게 한다.
 *
 * 레이어는 모두 처음부터 만들어 두고 야경일 때만 보이게 한다.
 */

/**
 * 창 무늬 한 장 — 무늬는 건물 벽을 따라 바둑판처럼 반복된다.
 *
 * 무늬는 하나만 쓴다. MapLibre 의 벽 무늬는 화면 픽셀 크기가 고정이라 줌에 따라
 * 한 칸이 나타내는 층 높이가 서서히 변하지만(줌 16 에서 6m, 17 에서 3m, 18 에서 1.5m),
 * 끊김 없이 변해 눈에 거슬리지 않는다. 줌 단계마다 무늬를 바꿔 끼우면 층 높이는 맞출 수
 * 있어도 바꿔 끼우는 순간 창이 한꺼번에 두 배로 튀어 더 부자연스러웠다.
 * 많이 보는 동네 줌(17 안팎)에서 한 칸이 한 층이 되게 잡았다.
 */
interface WindowStyle {
  id: string;
  /** 한 세대(창 두 칸)에 불이 켜져 있을 확률 */
  lit: number;
  /** 켜진 창 색 후보 (앞쪽일수록 자주) */
  colors: string[];
  /** 벽 바탕 */
  wall: string;
  /** 꺼진 창 — 하늘빛이 비친 유리 */
  dark: string;
  seed: number;
}

const WINDOW_STYLES: WindowStyle[] = [
  // 아파트 — 전구색 위주, 가끔 주광색·TV 빛. 세대 단위로 켜진다
  { id: "win-res-a", lit: 0.64, colors: ["#ffd286", "#ffe0a8", "#ffca78", "#fbf3e2", "#b5ceff"], wall: "#1d2a44", dark: "#2c3a57", seed: 11 },
  { id: "win-res-b", lit: 0.5, colors: ["#ffcd80", "#ffe4b4", "#ffd998", "#f4f5f8", "#a6c4ff"], wall: "#1b2842", dark: "#2a3854", seed: 29 },
  // 상업·오피스 — 흰 형광빛, 층 전체가 켜진 곳이 많다
  { id: "win-com-a", lit: 0.82, colors: ["#f2f6ff", "#ffffff", "#e6eeff", "#fff4da"], wall: "#1d2a45", dark: "#2d3b5a", seed: 47 },
  { id: "win-com-b", lit: 0.68, colors: ["#fff6e0", "#f1f6ff", "#ffecc2", "#e6eeff"], wall: "#1c2943", dark: "#2b3a57", seed: 83 },
  // 학교·공공·공장 — 야간에는 드문드문
  { id: "win-sparse", lit: 0.22, colors: ["#edf2fd", "#ffe6b4"], wall: "#1b2740", dark: "#293652", seed: 101 },
  // 그 밖
  { id: "win-mix", lit: 0.54, colors: ["#ffd896", "#f4f7ff", "#ffcf84", "#b8cfff"], wall: "#1c2943", dark: "#2b3955", seed: 131 },
];

/** 무늬 한 장의 창 칸 수 (가로·세로) — 8층·8칸마다 반복 */
const GRID = 8;
/**
 * 무늬 크기(물리 픽셀, pixelRatio 2 → 화면 48px, 한 칸 6px).
 * 줌 z 에서 벽 1m ≈ 2^z / 65536 화면 픽셀 → 줌 17 에서 한 칸 ≈ 3m (한 층).
 */
const SIZE = 96;

/** 시드가 같으면 늘 같은 창 배치 — 새로고침마다 불이 바뀌지 않게 */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** 칸마다 켜짐·색·밝기를 정한다 — 모든 크기의 무늬가 같은 배치를 쓴다 */
interface Cell {
  on: boolean;
  color: string;
  /** 0.7~1 밝기 */
  level: number;
  /** 커튼을 반쯤 친 창 */
  curtain: boolean;
}

function layout(style: WindowStyle): Cell[][] {
  const rand = rng(style.seed);
  const pickColor = () => {
    const t = rand();
    return style.colors[Math.min(style.colors.length - 1, Math.floor(t * t * style.colors.length))];
  };
  const rows: Cell[][] = [];
  for (let r = 0; r < GRID; r++) {
    const row: Cell[] = [];
    // 창 두 칸이 한 세대 — 같은 집은 같은 색으로 함께 켜진다
    for (let u = 0; u < GRID / 2; u++) {
      const home = rand() < style.lit;
      const color = pickColor();
      const level = 0.86 + rand() * 0.14;
      for (let k = 0; k < 2; k++) {
        // 켜진 집도 방 하나는 꺼져 있을 수 있고, 꺼진 집도 가끔 작은 불 하나
        const on = home ? rand() < 0.86 : rand() < 0.08;
        row.push({ on, color, level, curtain: rand() < 0.25 });
      }
    }
    rows.push(row);
  }
  return rows;
}

function drawWindows(style: WindowStyle, cells: Cell[][], size: number): ImageData | null {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = style.wall;
  ctx.fillRect(0, 0, size, size);
  const cell = size / GRID;
  // 한 칸 안의 창: 가로 60%, 세로 45% (층고 3m 에 창 높이 약 1.4m)
  const ww = Math.max(1, Math.round(cell * 0.6));
  const wh = Math.max(1, Math.round(cell * 0.45));
  const detail = cell >= 8;
  for (let r = 0; r < GRID; r++) {
    for (let col = 0; col < GRID; col++) {
      const { on, color, level, curtain } = cells[r][col];
      const x = Math.round(col * cell + (cell - ww) / 2);
      const y = Math.round(r * cell + (cell - wh) * 0.4);
      if (!on) {
        ctx.fillStyle = style.dark;
        ctx.fillRect(x, y, ww, wh);
        continue;
      }
      ctx.globalAlpha = level;
      ctx.fillStyle = color;
      ctx.fillRect(x, y, ww, wh);
      if (detail) {
        // 큰 무늬에서만: 창틀 가운데 살, 반쯤 친 커튼
        ctx.globalAlpha = 0.35;
        ctx.fillStyle = style.wall;
        ctx.fillRect(x + Math.floor(ww / 2), y, Math.max(1, Math.round(cell / 16)), wh);
        if (curtain) {
          ctx.globalAlpha = 0.45;
          ctx.fillRect(x, y, ww, Math.round(wh * 0.45));
        }
      }
      ctx.globalAlpha = 1;
    }
  }
  return ctx.getImageData(0, 0, size, size);
}

export function registerWindowPatterns(map: MlMap): void {
  for (const st of WINDOW_STYLES) {
    if (map.hasImage(st.id)) continue;
    const img = drawWindows(st, layout(st), SIZE);
    if (!img) continue;
    map.addImage(st.id, { width: SIZE, height: SIZE, data: new Uint8Array(img.data.buffer) }, { pixelRatio: 2 });
  }
}

/** 건물 높이로 만든 0/1 — 같은 용도라도 이웃 건물끼리 불빛 무늬가 달라 보이게 */
const ALT: ExpressionSpecification = [
  "%",
  ["round", ["*", ["coalesce", ["get", "h"], 9], 7]],
  2,
];

/** 건물 용도(c)별 창 무늬 */
export const NIGHT_WINDOW_PATTERN: ExpressionSpecification = [
  "match",
  ["get", "c"],
  ["a", "r"],
  ["match", ALT, 0, "win-res-a", "win-res-b"],
  "c",
  ["match", ALT, 0, "win-com-a", "win-com-b"],
  ["s", "i"],
  "win-sparse",
  ["match", ALT, 0, "win-mix", "win-res-b"],
];

/** 야경 옥상 색 — 옥상에는 창이 없다. 어두운 슬래브에 용도별로 아주 약한 차이만 */
export const NIGHT_ROOF_COLOR: ExpressionSpecification = [
  "match",
  ["get", "c"],
  "c",
  "#2c3854",
  "a",
  "#27324c",
  "#243047",
];

/** 야경에서 보이는 레이어 */
export const NIGHT_LIGHT_LAYERS = [
  "night-urban-glow",
  "night-bldg-glow",
  "night-city-glow",
  "night-street-glow",
  "night-street-core",
  "night-lakeside-glow",
  "night-lakeside-core",
  "night-bldg-sparkle",
  "night-tower-beacons",
] as const;

/** 노을(일몰) 시간대에도 은은하게 켜지는 수변·고층 항공장애등 레이어 */
export const DUSK_ACCENT_LAYERS = [
  "night-lakeside-glow",
  "night-lakeside-core",
  "night-tower-beacons",
] as const;

/** 건물 불빛 점 소스 — 건물 자료를 받은 뒤 setNightBuildingLights 로 채운다 */
export const NIGHT_BUILDING_LIGHTS_SOURCE = "night-bldg-lights-src";
/** 백운·왕송호수 야간·노을 수변 산책로 조명 소스 */
export const NIGHT_LAKESIDE_SOURCE = "night-lakeside-src";
/** 20층+(58m+) 고층 타워 옥상 항공장애등 소스 */
export const NIGHT_BEACONS_SOURCE = "night-beacons-src";

const M_PER_LNG = 88_650;
const M_PER_LAT = 111_132;

/** 0~1 고른 난수 — 같은 건물은 늘 같은 값 (불빛이 깜빡이며 바뀌지 않게) */
function hash01(x: number, y: number): number {
  const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * 건물 하나를 멀리서 본 불빛 한 점으로 줄인다.
 *   w  연면적(바닥 × 층수)으로 잰 밝기 0.06~1 — 큰 아파트 단지가 가장 환하다
 *   s  0~1 고정 난수 — 반짝이는 점을 고르고 색을 정한다
 * 줌 아웃하면 지도 타일의 건물이 사라져 도시가 꺼져 보이므로, 이 점들이 멀리서도 야경을 만든다.
 */
export function buildingLightPoints(fc: GeoJSON.FeatureCollection): {
  lights: GeoJSON.FeatureCollection;
  beacons: GeoJSON.FeatureCollection;
} {
  const out: GeoJSON.Feature[] = [];
  const beacons: GeoJSON.Feature[] = [];
  for (const f of fc.features) {
    if (f.geometry.type !== "Polygon") continue;
    const ring = f.geometry.coordinates[0];
    const n = ring.length - 1;
    if (n < 3) continue;
    let cx = 0;
    let cy = 0;
    let a2 = 0;
    for (let i = 0; i < n; i++) {
      const [x0, y0] = ring[i];
      const [x1, y1] = ring[i + 1];
      cx += x0;
      cy += y0;
      a2 += x0 * y1 - x1 * y0;
    }
    cx /= n;
    cy /= n;
    const area = (Math.abs(a2) / 2) * M_PER_LNG * M_PER_LAT;
    const props = (f.properties ?? {}) as { h?: number; c?: string };
    const h = props.h ?? 6;
    const floors = Math.max(1, h / 3);
    const w = Math.min(1, Math.max(0.06, (area * floors) / 6000));
    out.push({
      type: "Feature",
      properties: { w, s: hash01(cx * 1000, cy * 1000), c: props.c ?? "" },
      geometry: { type: "Point", coordinates: [cx, cy] },
    });
    // 58m+(약 20층+) 초고층 타워 옥상 항공장애등 포인트
    if (h >= 58) {
      beacons.push({
        type: "Feature",
        properties: { h },
        geometry: { type: "Point", coordinates: [cx, cy] },
      });
    }
  }
  return {
    lights: { type: "FeatureCollection", features: out },
    beacons: { type: "FeatureCollection", features: beacons },
  };
}

/** 건물 불빛 점과 초고층 항공장애등 소스를 채운다 */
export function setNightBuildingLights(map: MlMap, buildings: GeoJSON.FeatureCollection): void {
  const { lights, beacons } = buildingLightPoints(buildings);
  const src = map.getSource(NIGHT_BUILDING_LIGHTS_SOURCE) as
    | { setData: (d: GeoJSON.FeatureCollection) => void }
    | undefined;
  src?.setData(lights);
  const bSrc = map.getSource(NIGHT_BEACONS_SOURCE) as
    | { setData: (d: GeoJSON.FeatureCollection) => void }
    | undefined;
  bSrc?.setData(beacons);
}

/** 의왕시 경계 — 가로등·동네 불빛은 관내만 밝힌다 */
const UIWANG_AREA: GeoJSON.Polygon = {
  type: "Polygon",
  coordinates: [[...UIWANG_BOUNDARY, UIWANG_BOUNDARY[0]].map(([lat, lng]) => [lng, lat])],
};

/**
 * 관내 도로만 — 빛나는 시 경계선이 끝을 잡아 주므로 경계에서 멈춰도 어색하지 않다.
 * (["distance", …] 로 경계 밖을 서서히 끄려 했으나, 경계에서 먼 타일에서 거리가 0 으로 잘못 나와
 *  수원·군포 도로까지 켜졌다. within 은 정확하다.)
 */
const IN_UIWANG: ExpressionSpecification = ["within", UIWANG_AREA];

const MAJOR = ["motorway", "trunk", "primary"];
const MID = ["secondary", "tertiary"];

/**
 * 가로등·도시 광채 레이어를 만든다 (처음엔 숨김).
 * @param within 이 범위 안 시설만 도시 광채로 밝힌다 (가로등·동네 불빛은 의왕 관내만)
 * @param beforeId 이 레이어 아래에 둔다 (건물이 빛을 가리도록)
 */
export function addNightLightLayers(
  map: MlMap,
  within: GeoJSON.Feature<GeoJSON.Polygon>,
  beforeId: string | undefined,
): void {
  const inArea: ExpressionSpecification = ["within", within];

  if (!map.getSource(NIGHT_BUILDING_LIGHTS_SOURCE)) {
    map.addSource(NIGHT_BUILDING_LIGHTS_SOURCE, {
      type: "geojson",
      data: { type: "FeatureCollection", features: [] },
    });
  }
  if (!map.getSource(NIGHT_LAKESIDE_SOURCE)) {
    map.addSource(NIGHT_LAKESIDE_SOURCE, {
      type: "geojson",
      data: buildLakesidePromenadeGeoJSON(),
    });
  }
  if (!map.getSource(NIGHT_BEACONS_SOURCE)) {
    map.addSource(NIGHT_BEACONS_SOURCE, {
      type: "geojson",
      data: { type: "FeatureCollection", features: [] },
    });
  }

  // 0) 동네 불빛 — 골목이 촘촘한 곳(=사람 사는 곳)이 멀리서 주황빛으로 번진다.
  //    지도 타일의 건물은 줌 13 아래에서 사라지지만 골목길은 남아 있다. 관내만 밝힌다.
  if (!map.getLayer("night-urban-glow")) {
    map.addLayer(
      {
        id: "night-urban-glow",
        type: "heatmap",
        source: "openmaptiles",
        "source-layer": "transportation",
        filter: ["all", ["match", ["get", "class"], ["minor", "service", "tertiary"], true, false], IN_UIWANG],
        maxzoom: 16,
        layout: { visibility: "none" },
        paint: {
          "heatmap-weight": ["match", ["get", "class"], "tertiary", 0.5, 0.3],
          "heatmap-intensity": ["interpolate", ["linear"], ["zoom"], 11, 0.7, 13, 0.5, 15, 0.35],
          "heatmap-radius": ["interpolate", ["exponential", 2], ["zoom"], 11, 8, 13, 18, 15, 50],
          "heatmap-color": [
            "interpolate",
            ["linear"],
            ["heatmap-density"],
            0,
            "rgba(255,140,50,0)",
            0.2,
            "rgba(255,135,55,0.16)",
            0.5,
            "rgba(255,160,80,0.34)",
            0.8,
            "rgba(255,185,110,0.48)",
            1,
            "rgba(255,205,140,0.58)",
          ],
          "heatmap-opacity": ["interpolate", ["linear"], ["zoom"], 11, 0.95, 13.5, 0.7, 15, 0.3, 16, 0],
        },
      },
      beforeId,
    );
  }

  // 1) 건물 불빛 번짐 — 아파트 단지·상가가 모인 곳이 멀리서 환하게 달아오른다
  if (!map.getLayer("night-bldg-glow")) {
    map.addLayer(
      {
        id: "night-bldg-glow",
        type: "heatmap",
        source: NIGHT_BUILDING_LIGHTS_SOURCE,
        maxzoom: 17,
        layout: { visibility: "none" },
        paint: {
          "heatmap-weight": ["get", "w"],
          "heatmap-intensity": ["interpolate", ["linear"], ["zoom"], 11, 0.55, 13, 0.75, 15, 0.9],
          "heatmap-radius": ["interpolate", ["exponential", 2], ["zoom"], 11, 7, 13, 16, 15, 48, 17, 140],
          "heatmap-color": [
            "interpolate",
            ["linear"],
            ["heatmap-density"],
            0,
            "rgba(255,170,80,0)",
            0.15,
            "rgba(255,165,80,0.18)",
            0.4,
            "rgba(255,185,105,0.38)",
            0.7,
            "rgba(255,210,145,0.55)",
            1,
            "rgba(255,232,190,0.68)",
          ],
          // 가까이 가면 창문 불빛이 그 자리를 넘겨받는다
          "heatmap-opacity": ["interpolate", ["linear"], ["zoom"], 11, 1, 14, 0.85, 15.5, 0.45, 17, 0],
        },
      },
      beforeId,
    );
  }

  // 3) 도시 광채 — 가게·시설이 모인 곳의 바닥이 달아오른다
  if (!map.getLayer("night-city-glow")) {
    map.addLayer(
      {
        id: "night-city-glow",
        type: "heatmap",
        source: "openmaptiles",
        "source-layer": "poi",
        filter: inArea,
        layout: { visibility: "none" },
        paint: {
          "heatmap-weight": 1,
          "heatmap-intensity": ["interpolate", ["linear"], ["zoom"], 11, 0.5, 15, 1.1],
          "heatmap-radius": ["interpolate", ["exponential", 2], ["zoom"], 11, 14, 14, 42, 17, 160],
          "heatmap-color": [
            "interpolate",
            ["linear"],
            ["heatmap-density"],
            0,
            "rgba(255,150,60,0)",
            0.15,
            "rgba(255,140,60,0.14)",
            0.4,
            "rgba(255,165,85,0.32)",
            0.7,
            "rgba(255,190,120,0.5)",
            1,
            "rgba(255,215,160,0.62)",
          ],
          // 가까이 갈수록 건물 불빛이 주인공 — 바닥 광채는 물러난다
          "heatmap-opacity": ["interpolate", ["linear"], ["zoom"], 11, 0.9, 14.5, 0.7, 17, 0.35],
        },
      },
      beforeId,
    );
  }

  const roadClass: ExpressionSpecification = ["get", "class"];
  const isRoad: ExpressionSpecification = [
    "match",
    roadClass,
    [...MAJOR, ...MID, "minor", "service"],
    true,
    false,
  ];

  // 2) 가로등 빛 번짐 — 넓고 흐린 선
  if (!map.getLayer("night-street-glow")) {
    map.addLayer(
      {
        id: "night-street-glow",
        type: "line",
        source: "openmaptiles",
        "source-layer": "transportation",
        filter: ["all", isRoad, IN_UIWANG],
        layout: { visibility: "none", "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": [
            "match",
            roadClass,
            MAJOR,
            "#ffad5c",
            MID,
            "#ffbf73",
            "#ffd08f",
          ],
          "line-width": [
            "interpolate",
            ["exponential", 1.6],
            ["zoom"],
            11,
            ["match", roadClass, MAJOR, 7, MID, 4, 1.4],
            14,
            ["match", roadClass, MAJOR, 14, MID, 9, 4.5],
            17,
            ["match", roadClass, MAJOR, 34, MID, 24, 14],
          ],
          "line-blur": [
            "interpolate",
            ["exponential", 1.6],
            ["zoom"],
            11,
            ["match", roadClass, MAJOR, 5, MID, 3, 1],
            14,
            ["match", roadClass, MAJOR, 9, MID, 6, 3],
            17,
            ["match", roadClass, MAJOR, 26, MID, 18, 10],
          ],
          // 멀리서는 도로망이 빛의 그물로 보이도록 더 진하게
          "line-opacity": [
            "interpolate",
            ["linear"],
            ["zoom"],
            11,
            ["match", roadClass, MAJOR, 0.75, MID, 0.6, 0.42],
            15,
            ["match", roadClass, MAJOR, 0.55, MID, 0.44, 0.3],
          ],
        },
      },
      beforeId,
    );
  }

  // 가로등 줄 — 가늘고 밝은 선
  if (!map.getLayer("night-street-core")) {
    map.addLayer(
      {
        id: "night-street-core",
        type: "line",
        source: "openmaptiles",
        "source-layer": "transportation",
        filter: ["all", isRoad, IN_UIWANG],
        layout: { visibility: "none", "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": ["match", roadClass, MAJOR, "#ffd9a3", MID, "#ffe1b3", "#ffe8c4"],
          "line-width": [
            "interpolate",
            ["linear"],
            ["zoom"],
            11,
            ["match", roadClass, MAJOR, 1.3, MID, 0.8, 0.3],
            14,
            ["match", roadClass, MAJOR, 1.6, MID, 1.1, 0.6],
            17,
            ["match", roadClass, MAJOR, 3, MID, 2.2, 1.4],
          ],
          "line-opacity": ["match", roadClass, MAJOR, 0.95, MID, 0.82, 0.62],
        },
      },
      beforeId,
    );
  }

  // 2-B) 백운호수 · 왕송호수 수변 산책로(데크길) 따뜻한 경관 조명 (야경·노을 공용)
  if (!map.getLayer("night-lakeside-glow")) {
    map.addLayer(
      {
        id: "night-lakeside-glow",
        type: "line",
        source: NIGHT_LAKESIDE_SOURCE,
        layout: { visibility: "none", "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": "#ffb963",
          "line-width": ["interpolate", ["linear"], ["zoom"], 11.5, 5, 14.5, 11, 17, 22],
          "line-blur": ["interpolate", ["linear"], ["zoom"], 11.5, 4, 14.5, 9, 17, 16],
          "line-opacity": 0.62,
        },
      },
      beforeId,
    );
  }
  if (!map.getLayer("night-lakeside-core")) {
    map.addLayer(
      {
        id: "night-lakeside-core",
        type: "line",
        source: NIGHT_LAKESIDE_SOURCE,
        layout: { visibility: "none", "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": "#ffe5b5",
          "line-width": ["interpolate", ["linear"], ["zoom"], 11.5, 1.1, 14.5, 1.8, 17, 3.0],
          "line-opacity": 0.85,
        },
      },
      beforeId,
    );
  }

  // 4) 반짝이는 불빛 — 멀리서 본 건물마다의 불 켜진 창.
  //    원(circle) 레이어는 3D 건물 깊이에 가려 보이지 않는다. 히트맵은 깊이 검사 없이 그려지므로
  //    아주 작은 반경의 히트맵으로 점을 찍고, 건물 레이어들 위에 둔다.
  //    가까이 가면 창문 무늬가 그 자리를 넘겨받으므로 사라진다.
  if (!map.getLayer("night-bldg-sparkle")) {
    map.addLayer(
      {
        id: "night-bldg-sparkle",
        type: "heatmap",
        source: NIGHT_BUILDING_LIGHTS_SOURCE,
        maxzoom: 15.6,
        // 건물 열 곳 중 일곱 곳쯤 — 학교·공장은 불 꺼진 곳이 많다
        filter: ["<", ["get", "s"], ["match", ["get", "c"], ["s", "i"], 0.3, 0.72]],
        layout: { visibility: "none" },
        paint: {
          "heatmap-weight": ["+", 0.35, ["*", ["get", "w"], 0.65]],
          "heatmap-intensity": ["interpolate", ["linear"], ["zoom"], 11, 2.2, 13, 2, 15, 1.4],
          "heatmap-radius": ["interpolate", ["linear"], ["zoom"], 11, 2.2, 13, 4, 14.5, 5.5, 15.6, 6.5],
          "heatmap-color": [
            "interpolate",
            ["linear"],
            ["heatmap-density"],
            0,
            "rgba(255,190,110,0)",
            0.25,
            "rgba(255,185,105,0.3)",
            0.55,
            "rgba(255,210,145,0.7)",
            0.85,
            "rgba(255,232,190,0.9)",
            1,
            "rgba(255,248,228,1)",
          ],
          "heatmap-opacity": ["interpolate", ["linear"], ["zoom"], 11, 0.95, 13.5, 0.9, 14.6, 0.6, 15.6, 0],
        },
      },
      sparkleBeforeId(map),
    );
  }

  // 5) 20층+(58m+) 초고층 타워 옥상 항공장애등 — 은은한 적색 점광으로 스카이라인 깊이 강조
  if (!map.getLayer("night-tower-beacons")) {
    map.addLayer(
      {
        id: "night-tower-beacons",
        type: "heatmap",
        source: NIGHT_BEACONS_SOURCE,
        minzoom: 12.0,
        layout: { visibility: "none" },
        paint: {
          "heatmap-weight": 1,
          "heatmap-intensity": ["interpolate", ["linear"], ["zoom"], 12, 1.0, 15, 1.35],
          "heatmap-radius": ["interpolate", ["linear"], ["zoom"], 12, 2.6, 14.5, 4.2, 16.5, 5.6],
          "heatmap-color": [
            "interpolate",
            ["linear"],
            ["heatmap-density"],
            0,
            "rgba(255,68,85,0)",
            0.25,
            "rgba(255,68,85,0.28)",
            0.6,
            "rgba(255,82,96,0.72)",
            1,
            "rgba(255,210,214,0.95)",
          ],
          "heatmap-opacity": 0.82,
        },
      },
      sparkleBeforeId(map),
    );
  }
}

/** 반짝이는 불빛을 둘 자리 — 지금까지 쌓인 3D 건물 레이어 바로 위 */
function sparkleBeforeId(map: MlMap): string | undefined {
  const layers = map.getStyle().layers;
  let last = -1;
  layers.forEach((l, i) => {
    if (l.type === "fill-extrusion") last = i;
  });
  return last >= 0 ? layers[last + 1]?.id : undefined;
}

/**
 * 야경·노을 도시 조명 가시성 전환.
 * - `"night"` 또는 `true`: 전체 야간 도시 불빛(가로등·광채·수변·타워 항공장애등) 점등
 * - `"dusk"`: 노을 시간대에 수변 산책로 조명과 고층 타워 항공장애등만 은은하게 점등
 * - `"off"` 또는 `false`: 모두 소등
 */
export function setNightLightsVisible(map: MlMap, mode: boolean | "off" | "dusk" | "night"): void {
  const resolved = mode === true ? "night" : mode === false ? "off" : mode;
  const duskSet = new Set<string>(DUSK_ACCENT_LAYERS);
  for (const id of NIGHT_LIGHT_LAYERS) {
    if (!map.getLayer(id)) continue;
    const on = resolved === "night" || (resolved === "dusk" && duskSet.has(id));
    map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
  }
  if (map.getLayer("night-lakeside-glow")) {
    map.setPaintProperty("night-lakeside-glow", "line-opacity", resolved === "dusk" ? 0.36 : 0.62);
  }
  if (map.getLayer("night-lakeside-core")) {
    map.setPaintProperty("night-lakeside-core", "line-opacity", resolved === "dusk" ? 0.52 : 0.85);
  }
  if (map.getLayer("night-tower-beacons")) {
    map.setPaintProperty("night-tower-beacons", "heatmap-opacity", resolved === "dusk" ? 0.45 : 0.82);
  }
}
