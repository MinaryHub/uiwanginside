import type { ExpressionSpecification, Map as MlMap } from "maplibre-gl";

/**
 * 낮·노을의 건물 외벽 — 용도별로 자동 생성한 외벽 무늬.
 *
 * 실제 사진을 쓰지 않고, 건물 용도(c)와 높이(h)만으로 한국 도시에서 흔한 외벽을 흉내 낸다.
 *   아파트      흰·베이지 벽에 세대마다 넓은 발코니 유리, 층마다 슬래브 줄
 *   주거·주택   적벽돌 다세대 빌라, 베이지 타일 주택
 *   상업·업무   푸른 유리 커튼월(고층), 띠창이 이어진 상가 건물
 *   학교·공공   아이보리 벽에 길게 이어진 띠창
 *   산업·물류   세로 골이 있는 샌드위치 패널, 위쪽에 좁은 채광창
 *
 * 야경 창문 무늬(nightCity.ts)와 같은 크기·격자를 쓴다 — 한 칸이 줌 17 에서 한 층(약 3m).
 * 무늬는 벽과 옥상에 함께 칠해지므로, 옥상은 Map3D 의 옥상 덮개 레이어가 가린다.
 */

/** 무늬 한 장의 칸 수 (가로·세로) — 8층·8칸마다 반복 */
const GRID = 8;
/** 무늬 크기(물리 픽셀, pixelRatio 2 → 화면 48px, 한 칸 6px) */
const SIZE = 96;
const CELL = SIZE / GRID;

/** 시드가 같으면 늘 같은 배치 */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

type Ctx = CanvasRenderingContext2D;
type Rand = () => number;

/** 유리 한 장 — 위쪽은 하늘이 비쳐 밝고 아래로 갈수록 짙다 */
function glass(ctx: Ctx, x: number, y: number, w: number, h: number, top: string, bottom: string) {
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, top);
  g.addColorStop(1, bottom);
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
}

/** 벽면에 아주 옅은 얼룩 — 단색 판처럼 보이지 않게 */
function grain(ctx: Ctx, rand: Rand, dark: string, light: string, amount: number) {
  for (let i = 0; i < amount; i++) {
    ctx.fillStyle = rand() < 0.5 ? dark : light;
    ctx.fillRect(Math.floor(rand() * SIZE), Math.floor(rand() * SIZE), 1 + Math.floor(rand() * 2), 1);
  }
}

interface FacadeStyle {
  id: string;
  seed: number;
  draw: (ctx: Ctx, rand: Rand) => void;
}

/** 아파트 — 세대(2칸)마다 넓은 발코니 창, 세대 사이에 좁은 벽기둥 */
function apartment(wall: string, slab: string, glassTop: string, glassBottom: string, accent?: string) {
  return (ctx: Ctx, rand: Rand) => {
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, SIZE, SIZE);
    grain(ctx, rand, "rgba(0,0,0,0.025)", "rgba(255,255,255,0.05)", 90);
    const unit = CELL * 2;
    for (let r = 0; r < GRID; r++) {
      const y = r * CELL;
      for (let u = 0; u < GRID / 2; u++) {
        const x = u * unit;
        // 창: 세대 폭의 80%, 층고의 58%
        const gx = x + 2;
        const gw = unit - 4;
        const gy = y + 3;
        const gh = Math.round(CELL * 0.58);
        glass(ctx, gx, gy, gw, gh, glassTop, glassBottom);
        // 창살 — 발코니 섀시 가운데
        ctx.fillStyle = "rgba(255,255,255,0.55)";
        ctx.fillRect(gx + Math.floor(gw / 2), gy, 1, gh);
        // 블라인드·커튼을 친 집
        const t = rand();
        if (t < 0.22) {
          ctx.fillStyle = "rgba(236,228,214,0.75)";
          ctx.fillRect(gx, gy, gw, Math.round(gh * (0.3 + rand() * 0.5)));
        } else if (t < 0.3) {
          ctx.fillStyle = "rgba(60,70,84,0.35)";
          ctx.fillRect(gx, gy, gw, gh);
        }
      }
      // 층 슬래브(발코니 난간 줄)
      ctx.fillStyle = slab;
      ctx.fillRect(0, y + CELL - 2, SIZE, 2);
    }
    if (accent) {
      // 측면 포인트 띠 — 단지마다 색을 넣은 세로 줄
      ctx.fillStyle = accent;
      ctx.fillRect(0, 0, 3, SIZE);
    }
  };
}

/** 저층 주택 — 벽돌·타일 벽에 작은 창이 띄엄띄엄 */
function house(wall: string, mortar: string | null, frame: string, glassTop: string, glassBottom: string) {
  return (ctx: Ctx, rand: Rand) => {
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, SIZE, SIZE);
    if (mortar) {
      // 벽돌 결 — 줄눈과 벽돌마다 다른 색
      for (let y = 0; y < SIZE; y += 2) {
        ctx.fillStyle = mortar;
        ctx.fillRect(0, y, SIZE, 1);
        for (let x = (y / 2) % 2 === 0 ? 0 : 2; x < SIZE; x += 4) {
          const v = rand();
          if (v < 0.3) {
            ctx.fillStyle = v < 0.15 ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.07)";
            ctx.fillRect(x, y + 1, 3, 1);
          }
        }
      }
    } else {
      grain(ctx, rand, "rgba(0,0,0,0.04)", "rgba(255,255,255,0.06)", 140);
    }
    // 창은 세로로 줄을 맞춘다 — 열마다 창 폭이 정해져 있고, 몇 열은 창 없는 벽(계단실·벽체)
    const cols = Array.from({ length: GRID }, () => {
      const v = rand();
      return v < 0.25 ? "none" : v < 0.55 ? "wide" : "narrow";
    });
    for (let r = 0; r < GRID; r++) {
      const y = r * CELL;
      for (let col = 0; col < GRID; col++) {
        if (cols[col] === "none" || rand() < 0.08) continue;
        const ww = cols[col] === "wide" ? CELL - 3 : Math.round(CELL * 0.5);
        const wh = Math.round(CELL * 0.5);
        const x = col * CELL + Math.round((CELL - ww) / 2);
        const wy = y + 3;
        ctx.fillStyle = frame;
        ctx.fillRect(x - 1, wy - 1, ww + 2, wh + 2);
        glass(ctx, x, wy, ww, wh, glassTop, glassBottom);
      }
    }
  };
}

/** 유리 커튼월 — 칸마다 반사가 조금씩 다른 푸른 유리, 가는 멀리언과 층 띠 */
function curtainWall(ctx: Ctx, rand: Rand) {
  ctx.fillStyle = "#7f9fbd";
  ctx.fillRect(0, 0, SIZE, SIZE);
  for (let r = 0; r < GRID; r++) {
    for (let col = 0; col < GRID; col++) {
      const k = rand();
      const top = k < 0.3 ? "#c4d8ea" : k < 0.75 ? "#a9c3dc" : "#93b2cf";
      const bottom = k < 0.3 ? "#86a6c4" : k < 0.75 ? "#7898b8" : "#6888a9";
      glass(ctx, col * CELL, r * CELL, CELL, CELL, top, bottom);
    }
  }
  // 하늘이 비친 대각선 반사
  ctx.globalAlpha = 0.18;
  ctx.fillStyle = "#ffffff";
  for (let i = -SIZE; i < SIZE; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, SIZE);
    ctx.lineTo(i + 14, SIZE);
    ctx.lineTo(i + 14 + SIZE, 0);
    ctx.lineTo(i + SIZE, 0);
    ctx.closePath();
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // 멀리언(세로)과 층 스팬드럴(가로)
  ctx.fillStyle = "rgba(225,233,241,0.75)";
  for (let col = 0; col < GRID; col++) ctx.fillRect(col * CELL, 0, 1, SIZE);
  ctx.fillStyle = "#58708a";
  for (let r = 0; r < GRID; r++) ctx.fillRect(0, r * CELL + CELL - 2, SIZE, 2);
}

/** 띠창 건물 — 층마다 길게 이어진 유리, 사이에 벽 띠 (상가·학교·공공) */
function ribbon(wall: string, glassTop: string, glassBottom: string, mullion: string, ratio: number) {
  return (ctx: Ctx, rand: Rand) => {
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, SIZE, SIZE);
    grain(ctx, rand, "rgba(0,0,0,0.03)", "rgba(255,255,255,0.05)", 80);
    const gh = Math.round(CELL * ratio);
    for (let r = 0; r < GRID; r++) {
      const y = r * CELL + Math.round((CELL - gh) * 0.4);
      glass(ctx, 0, y, SIZE, gh, glassTop, glassBottom);
      ctx.fillStyle = mullion;
      for (let col = 0; col < GRID; col++) {
        ctx.fillRect(col * CELL, y, 2, gh);
        ctx.fillRect(col * CELL + CELL / 2, y, 1, gh);
      }
      // 몇 칸은 블라인드를 내렸다
      for (let col = 0; col < GRID; col++) {
        if (rand() < 0.2) {
          ctx.fillStyle = "rgba(240,236,226,0.7)";
          ctx.fillRect(col * CELL + 2, y, CELL - 2, Math.round(gh * 0.5));
        }
      }
    }
  };
}

/** 공장·창고 — 세로 골 샌드위치 패널, 위쪽에 좁은 채광창 */
function industrial(ctx: Ctx, rand: Rand) {
  ctx.fillStyle = "#dde2e7";
  ctx.fillRect(0, 0, SIZE, SIZE);
  for (let x = 0; x < SIZE; x += 3) {
    ctx.fillStyle = "rgba(90,104,120,0.16)";
    ctx.fillRect(x, 0, 1, SIZE);
  }
  grain(ctx, rand, "rgba(0,0,0,0.035)", "rgba(255,255,255,0.05)", 60);
  // 네 층마다 한 번 채광창 띠, 패널 이음 줄
  for (let r = 0; r < GRID; r++) {
    const y = r * CELL;
    ctx.fillStyle = "rgba(80,94,110,0.22)";
    ctx.fillRect(0, y + CELL - 1, SIZE, 1);
    if (r % 4 === 1) glass(ctx, 0, y + 2, SIZE, 3, "#b6c8d8", "#8ba3ba");
  }
}

const FACADE_STYLES: FacadeStyle[] = [
  { id: "fac-apt-a", seed: 7, draw: apartment("#f5f2eb", "#ddd7cc", "#c9d8e4", "#8fa6ba") },
  { id: "fac-apt-b", seed: 19, draw: apartment("#ede5d7", "#d6ccbb", "#c3d3e0", "#879eb3", "#b9a487") },
  { id: "fac-res-brick", seed: 31, draw: house("#a8644d", "rgba(214,196,180,0.35)", "#efe9e0", "#b9c9d6", "#6f8597") },
  { id: "fac-res-beige", seed: 43, draw: house("#dccfb9", null, "#8a7d6c", "#c2d1dd", "#7b90a3") },
  { id: "fac-com-glass", seed: 59, draw: curtainWall },
  { id: "fac-com-shop", seed: 67, draw: ribbon("#e2e4e7", "#a8bfd3", "#6f8ca8", "rgba(214,221,228,0.9)", 0.62) },
  { id: "fac-public", seed: 79, draw: ribbon("#efe7d6", "#c3d4e1", "#8099ae", "rgba(255,255,255,0.85)", 0.5) },
  { id: "fac-ind", seed: 97, draw: industrial },
  { id: "fac-mix", seed: 109, draw: house("#e6e3dd", null, "#b4aea4", "#c4d3df", "#8297aa") },
];

export function registerFacadePatterns(map: MlMap): void {
  for (const st of FACADE_STYLES) {
    if (map.hasImage(st.id)) continue;
    const c = document.createElement("canvas");
    c.width = SIZE;
    c.height = SIZE;
    const ctx = c.getContext("2d");
    if (!ctx) continue;
    st.draw(ctx, rng(st.seed));
    const img = ctx.getImageData(0, 0, SIZE, SIZE);
    map.addImage(st.id, { width: SIZE, height: SIZE, data: new Uint8Array(img.data.buffer) }, { pixelRatio: 2 });
  }
}

/** 건물 번호로 만든 0/1 — 같은 용도라도 이웃 건물끼리 외벽이 달라 보이게 */
const ALT: ExpressionSpecification = ["%", ["to-number", ["id"], 0], 2];

/** 건물 용도(c)·높이(h)별 외벽 무늬 */
export const FACADE_PATTERN: ExpressionSpecification = [
  "match",
  ["get", "c"],
  "a",
  ["match", ALT, 0, "fac-apt-a", "fac-apt-b"],
  "r",
  ["match", ALT, 0, "fac-res-brick", "fac-res-beige"],
  // 고층 상업·업무는 유리 커튼월, 저층은 띠창 상가와 섞는다
  "c",
  ["case", [">=", ["coalesce", ["get", "h"], 0], 30], "fac-com-glass", ["match", ALT, 0, "fac-com-shop", "fac-com-glass"]],
  "s",
  "fac-public",
  "i",
  "fac-ind",
  ["match", ALT, 0, "fac-mix", "fac-res-beige"],
];
