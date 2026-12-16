import type { ExpressionSpecification, Map as MlMap } from "maplibre-gl";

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
 *
 * 레이어는 모두 처음부터 만들어 두고 야경일 때만 보이게 한다.
 */

/** 창 무늬 한 장 — 무늬는 건물 벽을 따라 바둑판처럼 반복된다 */
interface WindowStyle {
  id: string;
  /** 켜진 창의 비율 */
  lit: number;
  /** 켜진 창 색 후보 (앞쪽일수록 자주) */
  colors: string[];
  /** 벽 바탕 */
  wall: string;
  /** 꺼진 창 */
  dark: string;
  seed: number;
}

const WINDOW_STYLES: WindowStyle[] = [
  // 아파트 — 전구색 위주, 가끔 TV 빛
  { id: "win-res-a", lit: 0.58, colors: ["#ffd08a", "#ffc46e", "#ffe2b0", "#bcd7ff"], wall: "#16223a", dark: "#22324f", seed: 11 },
  { id: "win-res-b", lit: 0.4, colors: ["#ffc56f", "#ffdba0", "#ffcf88", "#a9c8ff"], wall: "#141f35", dark: "#1f2e4a", seed: 29 },
  // 상업·오피스 — 밝은 흰빛, 켜진 창이 많다
  { id: "win-com-a", lit: 0.78, colors: ["#eef5ff", "#d9e9ff", "#fff3d6", "#c9e2ff"], wall: "#13213a", dark: "#203352", seed: 47 },
  { id: "win-com-b", lit: 0.62, colors: ["#fff1d0", "#e6f0ff", "#ffe2a8", "#d0e4ff"], wall: "#142139", dark: "#21324f", seed: 83 },
  // 학교·공공·공장 — 드문드문
  { id: "win-sparse", lit: 0.18, colors: ["#e6efff", "#ffe0a6"], wall: "#131d31", dark: "#1c2a44", seed: 101 },
  // 그 밖
  { id: "win-mix", lit: 0.46, colors: ["#ffd796", "#eaf2ff", "#ffc673", "#bcd6ff"], wall: "#151f35", dark: "#20304b", seed: 131 },
];

/** 무늬 크기(물리 픽셀). pixelRatio 2 라 화면에서는 절반 */
const TILE = 96;
const COLS = 4;
const ROWS = 6;

/** 시드가 같으면 늘 같은 창 배치 — 새로고침마다 불이 바뀌지 않게 */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function drawWindows(style: WindowStyle): ImageData | null {
  const c = document.createElement("canvas");
  c.width = TILE;
  c.height = TILE;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  const rand = rng(style.seed);
  ctx.fillStyle = style.wall;
  ctx.fillRect(0, 0, TILE, TILE);
  const cw = TILE / COLS;
  const ch = TILE / ROWS;
  const ww = Math.round(cw * 0.56);
  const wh = Math.round(ch * 0.5);
  for (let r = 0; r < ROWS; r++) {
    for (let col = 0; col < COLS; col++) {
      const x = Math.round(col * cw + (cw - ww) / 2);
      const y = Math.round(r * ch + (ch - wh) / 2);
      if (rand() < style.lit) {
        const pick = rand();
        // 앞쪽 색일수록 자주 고른다
        const idx = Math.min(style.colors.length - 1, Math.floor(pick * pick * style.colors.length));
        ctx.fillStyle = style.colors[idx];
        ctx.fillRect(x, y, ww, wh);
        // 창 가장자리 번짐 — 빛이 벽에 살짝 묻어난다
        ctx.globalAlpha = 0.22;
        ctx.fillRect(x - 1, y - 1, ww + 2, wh + 2);
        ctx.globalAlpha = 1;
      } else {
        ctx.fillStyle = style.dark;
        ctx.fillRect(x, y, ww, wh);
      }
    }
  }
  return ctx.getImageData(0, 0, TILE, TILE);
}

export function registerWindowPatterns(map: MlMap): void {
  for (const st of WINDOW_STYLES) {
    if (map.hasImage(st.id)) continue;
    const img = drawWindows(st);
    if (!img) continue;
    map.addImage(
      st.id,
      { width: TILE, height: TILE, data: new Uint8Array(img.data.buffer) },
      { pixelRatio: 2 },
    );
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

/** 야경에서 보이는 레이어 */
export const NIGHT_LIGHT_LAYERS = ["night-city-glow", "night-street-glow", "night-street-core"] as const;

const MAJOR = ["motorway", "trunk", "primary"];
const MID = ["secondary", "tertiary"];

/**
 * 가로등·도시 광채 레이어를 만든다 (처음엔 숨김).
 * @param within 이 범위 안 도로·시설만 밝힌다
 * @param beforeId 이 레이어 아래에 둔다 (건물이 빛을 가리도록)
 */
export function addNightLightLayers(
  map: MlMap,
  within: GeoJSON.Feature<GeoJSON.Polygon>,
  beforeId: string | undefined,
): void {
  const inArea: ExpressionSpecification = ["within", within];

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
            "rgba(255,140,60,0.08)",
            0.4,
            "rgba(255,165,85,0.2)",
            0.7,
            "rgba(255,190,120,0.32)",
            1,
            "rgba(255,215,160,0.42)",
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
        filter: ["all", isRoad, inArea],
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
            ["match", roadClass, MAJOR, 4, MID, 2.4, 0.8],
            14,
            ["match", roadClass, MAJOR, 12, MID, 8, 4],
            17,
            ["match", roadClass, MAJOR, 34, MID, 24, 14],
          ],
          "line-blur": [
            "interpolate",
            ["exponential", 1.6],
            ["zoom"],
            11,
            ["match", roadClass, MAJOR, 3, MID, 2, 0.6],
            14,
            ["match", roadClass, MAJOR, 9, MID, 6, 3],
            17,
            ["match", roadClass, MAJOR, 26, MID, 18, 10],
          ],
          "line-opacity": ["match", roadClass, MAJOR, 0.34, MID, 0.26, 0.17],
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
        filter: ["all", isRoad, inArea],
        layout: { visibility: "none", "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": ["match", roadClass, MAJOR, "#ffd9a3", MID, "#ffe1b3", "#ffe8c4"],
          "line-width": [
            "interpolate",
            ["linear"],
            ["zoom"],
            11,
            ["match", roadClass, MAJOR, 0.8, MID, 0.4, 0],
            14,
            ["match", roadClass, MAJOR, 1.6, MID, 1.1, 0.6],
            17,
            ["match", roadClass, MAJOR, 3, MID, 2.2, 1.4],
          ],
          "line-opacity": ["match", roadClass, MAJOR, 0.8, MID, 0.62, 0.42],
        },
      },
      beforeId,
    );
  }
}

/** 야경일 때만 빛 레이어를 보인다 */
export function setNightLightsVisible(map: MlMap, on: boolean): void {
  for (const id of NIGHT_LIGHT_LAYERS) {
    if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
  }
}
