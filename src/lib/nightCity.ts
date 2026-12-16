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

/**
 * 창 무늬 한 장 — 무늬는 건물 벽을 따라 바둑판처럼 반복된다.
 *
 * 무늬 한 칸이 실제 한 층(약 3m)이 되게 줌마다 크기가 다른 무늬를 쓴다.
 * MapLibre 의 벽 무늬는 화면 픽셀 크기가 고정이라, 무늬 하나로는 줌을 당길수록
 * 층이 커지거나(멀리) 잘아진다(가까이). 줌 단계마다 두 배 큰 무늬로 바꾸면
 * 어느 줌에서든 한 칸이 2~4m, 대략 한 층으로 보인다.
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
  { id: "win-res-a", lit: 0.5, colors: ["#ffc978", "#ffd796", "#ffbf66", "#f3ecdc", "#9fbfff"], wall: "#0f1626", dark: "#1a2438", seed: 11 },
  { id: "win-res-b", lit: 0.34, colors: ["#ffc470", "#ffdca6", "#ffd08a", "#eef0f5", "#8fb4ff"], wall: "#0e1524", dark: "#182235", seed: 29 },
  // 상업·오피스 — 흰 형광빛, 층 전체가 켜진 곳이 많다
  { id: "win-com-a", lit: 0.72, colors: ["#e8f0ff", "#f5f7ff", "#dbe7ff", "#fff0cf"], wall: "#0f1728", dark: "#1b2740", seed: 47 },
  { id: "win-com-b", lit: 0.55, colors: ["#fff3d6", "#e9f1ff", "#ffe6b3", "#dce8ff"], wall: "#0f1626", dark: "#1a253c", seed: 83 },
  // 학교·공공·공장 — 야간에는 드문드문
  { id: "win-sparse", lit: 0.12, colors: ["#e4ecfb", "#ffe0a6"], wall: "#0e1422", dark: "#172033", seed: 101 },
  // 그 밖
  { id: "win-mix", lit: 0.4, colors: ["#ffd08a", "#eef3ff", "#ffc673", "#a9c4ff"], wall: "#0f1626", dark: "#19233a", seed: 131 },
];

/** 무늬 한 장의 창 칸 수 (가로·세로) — 8층·8칸마다 반복 */
const GRID = 8;
/**
 * 줌 단계별 무늬 크기(물리 픽셀, pixelRatio 2).
 * 줌 z 에서 벽 1m ≈ 2^z / 65536 화면 픽셀이므로, 한 칸(= 크기/2/GRID 화면 픽셀)은
 *   L0 32px  줌 15~16 → 4~2m
 *   L1 64px  줌 16~17 → 4~2m
 *   L2 128px 줌 17~18 → 4~2m
 *   L3 256px 줌 18~   → 4~2m
 */
const LEVEL_SIZES = [32, 64, 128, 256];
const LEVEL_ZOOMS = [16, 17, 18];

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
      const level = 0.72 + rand() * 0.28;
      for (let k = 0; k < 2; k++) {
        // 켜진 집도 방 하나는 꺼져 있을 수 있고, 꺼진 집도 가끔 작은 불 하나
        const on = home ? rand() < 0.82 : rand() < 0.06;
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
    const cells = layout(st);
    LEVEL_SIZES.forEach((size, lv) => {
      const id = `${st.id}-${lv}`;
      if (map.hasImage(id)) return;
      const img = drawWindows(st, cells, size);
      if (!img) return;
      map.addImage(id, { width: size, height: size, data: new Uint8Array(img.data.buffer) }, { pixelRatio: 2 });
    });
  }
}

/** 건물 높이로 만든 0/1 — 같은 용도라도 이웃 건물끼리 불빛 무늬가 달라 보이게 */
const ALT: ExpressionSpecification = [
  "%",
  ["round", ["*", ["coalesce", ["get", "h"], 9], 7]],
  2,
];

/** 건물 용도(c)별 창 무늬 이름 (크기 접미사 없이) */
const STYLE_BY_USE: ExpressionSpecification = [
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

/** 용도별 무늬 × 줌 단계별 크기 */
export const NIGHT_WINDOW_PATTERN: ExpressionSpecification = [
  "step",
  ["zoom"],
  ["concat", STYLE_BY_USE, "-0"],
  ...LEVEL_ZOOMS.flatMap((z, i) => [z, ["concat", STYLE_BY_USE, `-${i + 1}`] as ExpressionSpecification]),
] as unknown as ExpressionSpecification;

/** 야경 옥상 색 — 옥상에는 창이 없다. 어두운 슬래브에 용도별로 아주 약한 차이만 */
export const NIGHT_ROOF_COLOR: ExpressionSpecification = [
  "match",
  ["get", "c"],
  "c",
  "#1c2436",
  "a",
  "#181f30",
  "#161d2c",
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
