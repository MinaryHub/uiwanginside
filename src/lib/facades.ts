import type { ExpressionSpecification, Map as MlMap } from "maplibre-gl";

/**
 * 낮·노을의 고해상도 모던 건축 외벽 텍스처 시스템 (192×192, pixelRatio 4).
 *
 * MapLibre `fill-extrusion-pattern` 은 방향광(`lightIntensity`)이 곱해져 실제보다
 * 20~30% 어둡게 렌더링된다. 기존 저채도 베이지·벽돌 톤이 누렇게 가라앉던 문제를
 * 해결하기 위해 밝은 포슬린 화이트·쿨 스톤·반사 유리 커튼월·모던 다크 섀시 기반의
 * 고명도 현대 한국 스마트시티 건축 팔레트로 전면 재설계했다.
 *
 *   아파트 5종   포슬린 화이트 / 아키텍처 아이보리 / 쿨 실버 콘크리트 / 파노라마 글래스 타워 / 라이트 스톤
 *   주거·주택    밝은 라임스톤 빌라 / 세련된 모던 테라코타 브릭
 *   상업·업무    스카이블루 반사 커튼월 / 에메랄드 글래스 타워 / 화이트 리테일 띠창
 *   학교·공공    밝은 알라바스터 + 광폭 띠창
 *   산업·물류    브러시드 티타늄 패널 + 채광창
 */

/** 무늬 한 장의 칸 수 (가로·세로) — 8층·8칸마다 반복 */
const GRID = 8;
/** 고해상도 텍스처(192px, pixelRatio 4 → 화면 논리 크기 48px, 줌 17에서 한 칸 ≈ 1층 3m) */
const SIZE = 192;
const CELL = SIZE / GRID; // 24px per floor cell

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

type Ctx = CanvasRenderingContext2D;
type Rand = () => number;

/** 하늘 반사 그라데이션 + 미세 사선 광택이 들어간 건축 유리 */
function glass(
  ctx: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  top: string,
  bottom: string,
  specular = true,
) {
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, top);
  g.addColorStop(0.55, bottom);
  g.addColorStop(1, bottom);
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);

  if (specular && w >= 8 && h >= 6) {
    // 유리 상단 얇은 하늘빛 반사 하이라이트
    ctx.fillStyle = "rgba(255,255,255,0.28)";
    ctx.fillRect(x + 1, y + 1, w - 2, Math.max(1, Math.round(h * 0.16)));
  }
}

/** 미세한 건축 석재·도장 입자감 (단조로운 플라스틱 면 방지) */
function grain(ctx: Ctx, rand: Rand, dark: string, light: string, amount: number) {
  for (let i = 0; i < amount; i++) {
    ctx.fillStyle = rand() < 0.5 ? dark : light;
    ctx.fillRect(
      Math.floor(rand() * SIZE),
      Math.floor(rand() * SIZE),
      1 + Math.floor(rand() * 3),
      1 + Math.floor(rand() * 2),
    );
  }
}

interface FacadeStyle {
  id: string;
  seed: number;
  draw: (ctx: Ctx, rand: Rand) => void;
}

/** 모던 한국 아파트 — 밝은 외벽 + 세대별 광폭 발코니 유리 + 층 슬래브·난간 그림자 */
function apartment(opts: {
  wall: string;
  slab: string;
  slabShadow: string;
  frame: string;
  glassTop: string;
  glassBottom: string;
  accent?: string;
  panoramic?: boolean;
}) {
  return (ctx: Ctx, rand: Rand) => {
    ctx.fillStyle = opts.wall;
    ctx.fillRect(0, 0, SIZE, SIZE);
    grain(ctx, rand, "rgba(15,23,42,0.018)", "rgba(255,255,255,0.06)", 180);

    const unit = CELL * 2; // 48px per unit bay
    for (let r = 0; r < GRID; r++) {
      const y = r * CELL;
      for (let u = 0; u < GRID / 2; u++) {
        const x = u * unit;
        const padX = opts.panoramic ? 3 : 5;
        const gx = x + padX;
        const gw = unit - padX * 2;
        const gy = y + 4;
        const gh = Math.round(CELL * (opts.panoramic ? 0.64 : 0.56));

        // 섀시 외곽 프레임
        ctx.fillStyle = opts.frame;
        ctx.fillRect(gx - 1, gy - 1, gw + 2, gh + 2);

        // 발코니 창 유리
        glass(ctx, gx, gy, gw, gh, opts.glassTop, opts.glassBottom, true);

        // 창 분할 멀리언 (3분할 현대 섀시)
        ctx.fillStyle = "rgba(255,255,255,0.52)";
        const div1 = gx + Math.round(gw * 0.33);
        const div2 = gx + Math.round(gw * 0.67);
        ctx.fillRect(div1, gy, 1, gh);
        ctx.fillRect(div2, gy, 1, gh);

        // 세대별 실내 커튼·블라인드 변화 (과하지 않게 은은한 리듬)
        const t = rand();
        if (t < 0.24) {
          ctx.fillStyle = "rgba(248,247,242,0.72)";
          ctx.fillRect(gx, gy, gw, Math.round(gh * (0.28 + rand() * 0.42)));
        } else if (t < 0.33) {
          ctx.fillStyle = "rgba(30,45,68,0.22)";
          ctx.fillRect(gx, gy, gw, gh);
        }

        // 유리 발코니 난간대 상단 레일
        ctx.fillStyle = "rgba(255,255,255,0.45)";
        ctx.fillRect(gx, gy + gh - 3, gw, 1);
      }

      // 층간 슬래브 + 미세 하부 그림자 (입체 층선 강조)
      ctx.fillStyle = opts.slab;
      ctx.fillRect(0, y + CELL - 4, SIZE, 3);
      ctx.fillStyle = opts.slabShadow;
      ctx.fillRect(0, y + CELL - 1, SIZE, 1);
    }

    if (opts.accent) {
      // 세련된 코어/측벽 수직 포인트 라인
      ctx.fillStyle = opts.accent;
      ctx.fillRect(0, 0, 5, SIZE);
      ctx.fillStyle = "rgba(255,255,255,0.25)";
      ctx.fillRect(5, 0, 1, SIZE);
    }
  };
}

/** 모던 저층 주거·빌라 — 밝은 라임스톤·정돈된 모던 브릭 + 깔끔한 화이트 창틀 */
function house(
  wall: string,
  mortar: string | null,
  frame: string,
  glassTop: string,
  glassBottom: string,
) {
  return (ctx: Ctx, rand: Rand) => {
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, SIZE, SIZE);
    if (mortar) {
      for (let y = 0; y < SIZE; y += 4) {
        ctx.fillStyle = mortar;
        ctx.fillRect(0, y, SIZE, 1);
        for (let x = (y / 4) % 2 === 0 ? 0 : 4; x < SIZE; x += 8) {
          const v = rand();
          if (v < 0.28) {
            ctx.fillStyle = v < 0.14 ? "rgba(15,23,42,0.06)" : "rgba(255,255,255,0.09)";
            ctx.fillRect(x, y + 1, 6, 2);
          }
        }
      }
    } else {
      grain(ctx, rand, "rgba(15,23,42,0.024)", "rgba(255,255,255,0.07)", 220);
      // 라임스톤 석재 줄눈
      ctx.fillStyle = "rgba(100,116,139,0.08)";
      for (let y = 0; y < SIZE; y += CELL) {
        ctx.fillRect(0, y + CELL - 1, SIZE, 1);
      }
    }

    const cols = Array.from({ length: GRID }, () => {
      const v = rand();
      return v < 0.22 ? "none" : v < 0.58 ? "wide" : "narrow";
    });
    for (let r = 0; r < GRID; r++) {
      const y = r * CELL;
      for (let col = 0; col < GRID; col++) {
        if (cols[col] === "none" || rand() < 0.08) continue;
        const ww = cols[col] === "wide" ? CELL - 6 : Math.round(CELL * 0.48);
        const wh = Math.round(CELL * 0.52);
        const x = col * CELL + Math.round((CELL - ww) / 2);
        const wy = y + 5;
        ctx.fillStyle = frame;
        ctx.fillRect(x - 2, wy - 2, ww + 4, wh + 4);
        glass(ctx, x, wy, ww, wh, glassTop, glassBottom, true);
        // 창문 중앙 섀시
        ctx.fillStyle = "rgba(255,255,255,0.5)";
        ctx.fillRect(x + Math.floor(ww / 2), wy, 1, wh);
      }
    }
  };
}

/** 프리미엄 유리 커튼월 (스카이블루 / 에메랄드 변주) */
function curtainWall(palette: {
  base: string;
  tops: [string, string, string];
  bottoms: [string, string, string];
  mullion: string;
  spandrel: string;
}) {
  return (ctx: Ctx, rand: Rand) => {
    ctx.fillStyle = palette.base;
    ctx.fillRect(0, 0, SIZE, SIZE);
    for (let r = 0; r < GRID; r++) {
      for (let col = 0; col < GRID; col++) {
        const k = rand();
        const idx = k < 0.32 ? 0 : k < 0.74 ? 1 : 2;
        glass(
          ctx,
          col * CELL,
          r * CELL,
          CELL,
          CELL,
          palette.tops[idx],
          palette.bottoms[idx],
          false,
        );
      }
    }
    // 유리 외벽을 가로지르는 하늘 사선 광택 리플렉션
    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = "#ffffff";
    for (let i = -SIZE; i < SIZE; i += 56) {
      ctx.beginPath();
      ctx.moveTo(i, SIZE);
      ctx.lineTo(i + 22, SIZE);
      ctx.lineTo(i + 22 + SIZE, 0);
      ctx.lineTo(i + SIZE, 0);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // 슬림 알루미늄 수직 멀리언 + 층 스팬드럴
    ctx.fillStyle = palette.mullion;
    for (let col = 0; col < GRID; col++) {
      ctx.fillRect(col * CELL, 0, 2, SIZE);
    }
    ctx.fillStyle = palette.spandrel;
    for (let r = 0; r < GRID; r++) {
      ctx.fillRect(0, r * CELL + CELL - 4, SIZE, 4);
      ctx.fillStyle = "rgba(255,255,255,0.3)";
      ctx.fillRect(0, r * CELL + CELL - 5, SIZE, 1);
      ctx.fillStyle = palette.spandrel;
    }
  };
}

/** 모던 띠창 건물 (상가·공공청사·학교) */
function ribbon(
  wall: string,
  glassTop: string,
  glassBottom: string,
  mullion: string,
  ratio: number,
) {
  return (ctx: Ctx, rand: Rand) => {
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, SIZE, SIZE);
    grain(ctx, rand, "rgba(15,23,42,0.02)", "rgba(255,255,255,0.06)", 160);
    const gh = Math.round(CELL * ratio);
    for (let r = 0; r < GRID; r++) {
      const y = r * CELL + Math.round((CELL - gh) * 0.42);
      glass(ctx, 0, y, SIZE, gh, glassTop, glassBottom, true);
      ctx.fillStyle = mullion;
      for (let col = 0; col < GRID; col++) {
        ctx.fillRect(col * CELL, y, 3, gh);
        ctx.fillRect(col * CELL + Math.floor(CELL / 2), y, 1, gh);
      }
      for (let col = 0; col < GRID; col++) {
        if (rand() < 0.18) {
          ctx.fillStyle = "rgba(248,250,252,0.68)";
          ctx.fillRect(col * CELL + 3, y, CELL - 4, Math.round(gh * 0.48));
        }
      }
      // 층 경계 얇은 음영
      ctx.fillStyle = "rgba(100,116,139,0.16)";
      ctx.fillRect(0, r * CELL + CELL - 1, SIZE, 1);
    }
  };
}

/** 현대식 지식산업센터·물류·첨단 산단 (브러시드 실버-티타늄 패널 + 채광창) */
function industrial(ctx: Ctx, rand: Rand) {
  ctx.fillStyle = "#edf1f6";
  ctx.fillRect(0, 0, SIZE, SIZE);
  for (let x = 0; x < SIZE; x += 6) {
    ctx.fillStyle = "rgba(100,116,139,0.12)";
    ctx.fillRect(x, 0, 1, SIZE);
    ctx.fillStyle = "rgba(255,255,255,0.35)";
    ctx.fillRect(x + 1, 0, 1, SIZE);
  }
  grain(ctx, rand, "rgba(15,23,42,0.022)", "rgba(255,255,255,0.05)", 120);
  for (let r = 0; r < GRID; r++) {
    const y = r * CELL;
    ctx.fillStyle = "rgba(71,85,105,0.18)";
    ctx.fillRect(0, y + CELL - 2, SIZE, 2);
    if (r % 3 === 1) {
      glass(ctx, 0, y + 4, SIZE, 6, "#c6dcf0", "#8fb3d4", true);
    }
  }
}

const FACADE_STYLES: FacadeStyle[] = [
  // 아파트 5종 (밝은 포슬린 화이트 · 웜 아이보리 · 쿨 실버 · 파노라마 글래스 · 모던 라이트스톤)
  {
    id: "fac-apt-1",
    seed: 7,
    draw: apartment({
      wall: "#fbfcfe",
      slab: "#e7edf4",
      slabShadow: "rgba(71,85,105,0.14)",
      frame: "#c6d1de",
      glassTop: "#cbe2f5",
      glassBottom: "#8bb1d2",
    }),
  },
  {
    id: "fac-apt-2",
    seed: 19,
    draw: apartment({
      wall: "#f8f6f2",
      slab: "#e6e2da",
      slabShadow: "rgba(71,85,105,0.14)",
      frame: "#b8c3cf",
      glassTop: "#c8dfef",
      glassBottom: "#85a8c9",
      accent: "#9eb2c7",
    }),
  },
  {
    id: "fac-apt-3",
    seed: 37,
    draw: apartment({
      wall: "#f1f5fa",
      slab: "#dde5ef",
      slabShadow: "rgba(51,65,85,0.16)",
      frame: "#7b8ea3",
      glassTop: "#bdd9f0",
      glassBottom: "#739bc2",
      accent: "#647c96",
    }),
  },
  {
    id: "fac-apt-4",
    seed: 53,
    draw: apartment({
      wall: "#f5f8fc",
      slab: "#e0e8f2",
      slabShadow: "rgba(51,65,85,0.15)",
      frame: "#90a4ba",
      glassTop: "#c4e2f7",
      glassBottom: "#7da8cf",
      panoramic: true,
    }),
  },
  {
    id: "fac-apt-5",
    seed: 71,
    draw: apartment({
      wall: "#f6f4ef",
      slab: "#e5e0d8",
      slabShadow: "rgba(71,85,105,0.13)",
      frame: "#a39c93",
      glassTop: "#c5dceb",
      glassBottom: "#82a4c2",
    }),
  },
  // 저층 주거 2종 (밝은 라임스톤 빌라 / 세련된 모던 브릭)
  {
    id: "fac-res-limestone",
    seed: 43,
    draw: house("#f4f2ed", null, "#c5bfb4", "#c6dced", "#82a4c2"),
  },
  {
    id: "fac-res-brick",
    seed: 31,
    draw: house("#cfa08c", "rgba(246,242,236,0.45)", "#f5f2ec", "#c4d8e8", "#7d9db8"),
  },
  // 상업·오피스 3종 (스카이블루 커튼월 / 에메랄드 글래스 타워 / 모던 화이트 상가)
  {
    id: "fac-com-glass",
    seed: 59,
    draw: curtainWall({
      base: "#95b9db",
      tops: ["#d6eaf9", "#bddbf3", "#a7cde9"],
      bottoms: ["#8bb4d8", "#75a2ca", "#6390ba"],
      mullion: "rgba(240,247,255,0.82)",
      spandrel: "#6483a3",
    }),
  },
  {
    id: "fac-com-emerald",
    seed: 61,
    draw: curtainWall({
      base: "#8dbcc2",
      tops: ["#cfe9ec", "#b4dce0", "#9dcdd3"],
      bottoms: ["#7fb0b8", "#699ea8", "#588b96"],
      mullion: "rgba(238,249,250,0.8)",
      spandrel: "#557d88",
    }),
  },
  {
    id: "fac-com-shop",
    seed: 67,
    draw: ribbon("#f4f7fb", "#bed9ee", "#7ca4c8", "rgba(235,241,247,0.92)", 0.62),
  },
  // 학교·공공청사
  {
    id: "fac-public",
    seed: 79,
    draw: ribbon("#f7f5f0", "#c9e0f0", "#86acc9", "rgba(255,255,255,0.9)", 0.52),
  },
  // 지식산업센터·물류·첨단산단
  { id: "fac-ind", seed: 97, draw: industrial },
  // 일반 건축물
  {
    id: "fac-mix",
    seed: 109,
    draw: house("#f1f3f6", null, "#bfc7d1", "#c5dced", "#83a5c4"),
  },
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
    map.addImage(
      st.id,
      { width: SIZE, height: SIZE, data: new Uint8Array(img.data.buffer) },
      { pixelRatio: 4 },
    );
  }
}

/** 건물 번호 기반 0~4 / 0~1 분배 — 이웃 건물끼리 단조롭지 않은 건축 리듬 생성 */
const MOD5: ExpressionSpecification = ["%", ["to-number", ["id"], 0], 5];
const MOD2: ExpressionSpecification = ["%", ["to-number", ["id"], 0], 2];

/** 건물 용도(c)·높이(h)별 모던 외벽 무늬 */
export const FACADE_PATTERN: ExpressionSpecification = [
  "match",
  ["get", "c"],
  "a",
  [
    "match",
    MOD5,
    0,
    "fac-apt-1",
    1,
    "fac-apt-2",
    2,
    "fac-apt-3",
    3,
    "fac-apt-4",
    "fac-apt-5",
  ],
  "r",
  ["match", MOD2, 0, "fac-res-limestone", "fac-res-brick"],
  // 고층 상업·업무는 스카이블루/에메랄드 커튼월 교차, 저층은 밝은 리테일 띠창과 조화
  "c",
  [
    "case",
    [">=", ["coalesce", ["get", "h"], 0], 28],
    ["match", MOD2, 0, "fac-com-glass", "fac-com-emerald"],
    ["match", MOD2, 0, "fac-com-shop", "fac-com-glass"],
  ],
  "s",
  "fac-public",
  "i",
  "fac-ind",
  "fac-mix",
];
