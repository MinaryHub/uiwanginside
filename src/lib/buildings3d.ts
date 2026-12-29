import type { ExpressionSpecification } from "maplibre-gl";
import { registeredHeight, type BuildingFloorsPayload } from "./buildingRegister";
import type { ResolvedMood } from "./map3d";
import type { ApiEnvelope } from "./types";
import type { VworldSupplementPayload } from "./vworldBuildings";

/**
 * 의왕시 Overture Maps 3D 건축물 델타 인코딩 페이로드 디코더 및
 * LoD 1.5 옥상 코어(기계실·옥탑) 기하학 생성기.
 */

export type BuildingCatCode = "a" | "r" | "c" | "s" | "i" | "o";

export const BUILDING_CAT_LABEL: Record<BuildingCatCode, string> = {
  a: "아파트·공동주택",
  r: "주거·주택",
  c: "상업·업무",
  s: "학교·공공",
  i: "산업·물류",
  o: "일반 건축물",
};

type CompactBuildingTuple =
  | [number[], number, BuildingCatCode, number]
  | [number[], number, BuildingCatCode, number, number]
  | [number[], number, BuildingCatCode, number, number, string];

export interface CompactBuildingsPayload {
  v: number;
  release: string;
  origin: [number, number];
  scale: number;
  clip: [number, number][];
  count: number;
  /** 층수가 원본(OSM)에 기록된 건물 순번. 나머지 층수는 추정이다 */
  recorded?: number[];
  buildings: CompactBuildingTuple[];
}

export interface DecodedBuildings3D {
  buildings: GeoJSON.FeatureCollection;
  roofs: GeoJSON.FeatureCollection;
  clipPolygon: GeoJSON.Feature<GeoJSON.Polygon>;
  count: number;
  release: string;
}

const METERS_PER_LNG = 88_650;
const METERS_PER_LAT = 111_132;

/** 볼록하고 일정 면적 이상인 고층 건물에 한해 지붕 안쪽으로 수렴한 옥탑 코어 링을 생성한다 */
function buildRooftopCoreRing(ring: [number, number][]): [number, number][] | null {
  const n = ring.length - 1;
  if (n < 4 || n > 14) return null;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let area2 = 0;
  let cx = 0;
  let cy = 0;

  for (let i = 0; i < n; i++) {
    const [x0, y0] = ring[i];
    const [x1, y1] = ring[i + 1];
    if (x0 < minX) minX = x0;
    if (x0 > maxX) maxX = x0;
    if (y0 < minY) minY = y0;
    if (y0 > maxY) maxY = y0;
    const cross = x0 * y1 - x1 * y0;
    area2 += cross;
    cx += (x0 + x1) * cross;
    cy += (y0 + y1) * cross;
  }

  if (Math.abs(area2) < 1e-12) return null;
  const areaM2 = Math.abs(area2) * 0.5 * METERS_PER_LNG * METERS_PER_LAT;
  if (areaM2 < 210) return null;

  const bboxAreaM2 = (maxX - minX) * METERS_PER_LNG * (maxY - minY) * METERS_PER_LAT;
  if (bboxAreaM2 <= 0 || areaM2 / bboxAreaM2 < 0.62) return null;

  // 볼록성 검사: ㄱ자/ㄷ자 건물에서 옥탑이 지붕 밖으로 튀어나가지 않도록 보장
  let sign = 0;
  for (let i = 0; i < n; i++) {
    const p0 = ring[i];
    const p1 = ring[(i + 1) % n];
    const p2 = ring[(i + 2) % n];
    const z = (p1[0] - p0[0]) * (p2[1] - p1[1]) - (p1[1] - p0[1]) * (p2[0] - p1[0]);
    if (Math.abs(z) < 1e-13) continue;
    const s = z > 0 ? 1 : -1;
    if (sign === 0) sign = s;
    else if (s !== sign) return null;
  }

  const centerX = cx / (3 * area2);
  const centerY = cy / (3 * area2);
  const insetScale = 0.56;

  const core: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const [x, y] = ring[i];
    core.push([
      centerX + (x - centerX) * insetScale,
      centerY + (y - centerY) * insetScale,
    ]);
  }
  core.push(core[0]);
  return core;
}

/** 부호 있는 넓이 — 양수면 반시계 */
function signedArea(pts: readonly (readonly [number, number])[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[(i + 1) % pts.length];
    a += x0 * y1 - x1 * y0;
  }
  return a / 2;
}

/**
 * 지붕 가장자리를 두르는 난간(파라펫) — 바깥 윤곽에서 안쪽으로 insetM 만큼 들인 고리.
 * 들인 윤곽이 뒤집히거나 뾰족한 꼭짓점이 튀면 만들지 않는다.
 */
function buildParapet(ring: [number, number][], insetM: number): [number, number][][] | null {
  const n = ring.length - 1;
  if (n < 4 || n > 24) return null;
  const [ox, oy] = ring[0];
  const pts = ring
    .slice(0, n)
    .map(([x, y]) => [(x - ox) * METERS_PER_LNG, (y - oy) * METERS_PER_LAT] as [number, number]);
  const area = signedArea(pts);
  if (Math.abs(area) < 120) return null;
  const dir = area > 0 ? 1 : -1;
  const inner: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const p = pts[(i + n - 1) % n];
    const c = pts[i];
    const q = pts[(i + 1) % n];
    const l1 = Math.hypot(c[0] - p[0], c[1] - p[1]);
    const l2 = Math.hypot(q[0] - c[0], q[1] - c[1]);
    if (l1 < insetM * 1.5 || l2 < insetM * 1.5) return null;
    const n1 = [(-(c[1] - p[1]) / l1) * dir, ((c[0] - p[0]) / l1) * dir];
    const n2 = [(-(q[1] - c[1]) / l2) * dir, ((q[0] - c[0]) / l2) * dir];
    const k = 1 + n1[0] * n2[0] + n1[1] * n2[1];
    if (k < 0.35) return null;
    inner.push([
      c[0] + ((n1[0] + n2[0]) / k) * insetM,
      c[1] + ((n1[1] + n2[1]) / k) * insetM,
    ]);
  }
  const innerArea = signedArea(inner);
  if (innerArea * area <= 0 || Math.abs(innerArea) < Math.abs(area) * 0.5) return null;
  const back = inner.map(
    ([x, y]) => [ox + x / METERS_PER_LNG, oy + y / METERS_PER_LAT] as [number, number],
  );
  back.push(back[0]);
  return [ring, back.reverse()];
}

function pointInRing(x: number, y: number, pts: readonly (readonly [number, number])[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/**
 * 평지붕에 가장 긴 변과 나란한 패널 줄(태양광 또는 옥상정원 화단)을 놓는다.
 * 실제 설치 여부를 조사한 자료가 아니라 스마트시티 연출이다.
 */
function buildRoofStrips(
  ring: [number, number][],
  rowM: number,
  gapM: number,
  marginM: number,
  maxRows: number,
): [number, number][][] {
  const n = ring.length - 1;
  const [ox, oy] = ring[0];
  const pts = ring
    .slice(0, n)
    .map(([x, y]) => [(x - ox) * METERS_PER_LNG, (y - oy) * METERS_PER_LAT] as [number, number]);
  let best = 0;
  let ux = 1;
  let uy = 0;
  for (let i = 0; i < n; i++) {
    const dx = pts[(i + 1) % n][0] - pts[i][0];
    const dy = pts[(i + 1) % n][1] - pts[i][1];
    const len = Math.hypot(dx, dy);
    if (len > best) {
      best = len;
      ux = dx / len;
      uy = dy / len;
    }
  }
  if (best < 12) return [];
  const uv = pts.map(([x, y]) => [x * ux + y * uy, -x * uy + y * ux] as [number, number]);
  const us = uv.map((p) => p[0]);
  const vs = uv.map((p) => p[1]);
  const u0 = Math.min(...us) + marginM;
  const u1 = Math.max(...us) - marginM;
  const v0 = Math.min(...vs) + marginM;
  const v1 = Math.max(...vs) - marginM;
  const pitch = Math.max(rowM + gapM, (v1 - v0) / maxRows);
  const strips: [number, number][][] = [];
  for (let v = v0; v + rowM <= v1; v += pitch) {
    // 줄을 따라가며 지붕 안에 온전히 들어가는 가장 긴 구간만 쓴다
    let runStart: number | null = null;
    let from = 0;
    let to = 0;
    const STEP = 2;
    for (let u = u0; u <= u1 + 0.01; u += STEP) {
      const ok =
        pointInRing(u, v - marginM * 0.6, uv) && pointInRing(u, v + rowM + marginM * 0.6, uv);
      if (ok) {
        runStart ??= u;
        if (u - runStart > to - from) {
          from = runStart;
          to = u;
        }
      } else {
        runStart = null;
      }
    }
    if (to - from < 6) continue;
    const quad = (
      [
        [from, v],
        [to, v],
        [to, v + rowM],
        [from, v + rowM],
      ] as const
    ).map(
      ([a, b]) =>
        [
          ox + (a * ux - b * uy) / METERS_PER_LNG,
          oy + (a * uy + b * ux) / METERS_PER_LAT,
        ] as [number, number],
    );
    quad.push(quad[0]);
    strips.push(quad);
  }
  return strips;
}

/** 델타로 줄인 좌표열을 닫힌 [lng, lat] 고리로 푼다 */
export function decodeRing(
  { origin: [ox, oy], scale }: Pick<CompactBuildingsPayload, "origin" | "scale">,
  flat: readonly number[],
): [number, number][] {
  const invScale = 1 / scale;
  let x = flat[0];
  let y = flat[1];
  const ring: [number, number][] = [[ox + x * invScale, oy + y * invScale]];
  for (let i = 2; i < flat.length; i += 2) {
    x += flat[i];
    y += flat[i + 1];
    ring.push([ox + x * invScale, oy + y * invScale]);
  }
  ring.push(ring[0]);
  return ring;
}

/**
 * @param register 건축물대장 층수 — 있으면 추정 층수·높이 대신 쓴다
 * @param vworld 브이월드 GIS건물통합정보 보강분 — Overture·OSM 에 누락된 신축 건물을 추가한다
 */
export function decodeBuildings3D(
  payload: CompactBuildingsPayload,
  register: BuildingFloorsPayload | null = null,
  vworld: VworldSupplementPayload | null = null,
): DecodedBuildings3D {
  // 건물 순번으로 이어져 있어 자료의 판이 다르면 엉뚱한 건물에 붙는다
  const registered =
    register?.release === payload.release && register.count === payload.buildings.length
      ? register.floors
      : {};
  const buildings: GeoJSON.Feature[] = [];
  const roofs: GeoJSON.Feature[] = [];

  const appendRoofDetails = (ring: [number, number][], h: number, c: BuildingCatCode, idx: number) => {
    // 22m 이상(약 7층+) 중·고층 아파트/타워/공공건물에 입체 옥상 기계실(코어) 디테일 추가
    if (h >= 22) {
      const coreRing = buildRooftopCoreRing(ring);
      if (coreRing) {
        const capAdd = Math.min(3.4, Math.max(2.0, Math.round(h * 0.055 * 10) / 10));
        roofs.push({
          type: "Feature",
          properties: {
            base: h,
            h: h + capAdd,
            c,
            k: "core",
          },
          geometry: {
            type: "Polygon",
            coordinates: [coreRing],
          },
        });
      }
    }

    // 지붕 난간 — 판 하나로 끝나던 옥상에 두께와 그림자를 준다
    if (h >= 12) {
      const parapet = buildParapet(ring, 0.7);
      if (parapet) {
        roofs.push({
          type: "Feature",
          properties: { base: h, h: h + 1.2, c, k: "rim" },
          geometry: { type: "Polygon", coordinates: parapet },
        });
      }
    }

    // 스마트시티 옥상 — 공장·물류·학교·상가의 넓은 평지붕에 태양광 줄, 일부에는 옥상정원
    if ((c === "i" || c === "s" || c === "c") && h < 60) {
      const garden = c !== "i" && idx % 3 === 0;
      const strips = garden
        ? buildRoofStrips(ring, 3.4, 2.2, 2.6, 5)
        : buildRoofStrips(ring, 2.4, 1.7, 2.6, 9);
      for (const strip of strips) {
        roofs.push({
          type: "Feature",
          properties: { base: h, h: h + (garden ? 0.9 : 0.7), c, k: garden ? "green" : "solar" },
          geometry: { type: "Polygon", coordinates: [strip] },
        });
      }
    }
  };

  for (let idx = 0; idx < payload.buildings.length; idx++) {
    const tuple = payload.buildings[idx];
    const flat = tuple[0];
    const c = tuple[2];
    const reg = registered[idx];
    const f = reg ? reg[0] : tuple[3];
    const h = reg ? registeredHeight(reg, c, { h: tuple[1], f: tuple[3] }) : tuple[1];
    const mh = tuple.length >= 5 ? (tuple[4] as number) : 0;
    const n = tuple.length >= 6 ? (tuple[5] as string) : "";

    if (!flat || flat.length < 6) continue;
    const ring = decodeRing(payload, flat);

    buildings.push({
      type: "Feature",
      id: idx + 1,
      properties: {
        h,
        mh,
        c,
        f,
        n,
        // 건축물대장에서 온 값 — 지하층수와 사용승인 연도(0 = 기재 없음)
        ...(reg ? { ug: reg[2], yr: reg[3] } : {}),
      },
      geometry: {
        type: "Polygon",
        coordinates: [ring],
      },
    });
    appendRoofDetails(ring, h, c, idx);
  }

  // 브이월드 GIS건물통합정보 보강 건물 병합 (Overture·OSM 누락 신축 단지 등)
  if (vworld && vworld.buildings.length > 0 && vworld.release === payload.release) {
    const baseOffset = payload.buildings.length;
    for (let i = 0; i < vworld.buildings.length; i++) {
      const tuple = vworld.buildings[i];
      const flat = tuple[0];
      if (!flat || flat.length < 6) continue;
      const ring = decodeRing(vworld, flat);
      const h = tuple[1];
      const c = tuple[2];
      const f = tuple[3];
      const ug = tuple[4] ?? 0;
      const yr = tuple[5] ?? 0;
      const n = tuple.length >= 7 ? (tuple[6] as string) : "";

      buildings.push({
        type: "Feature",
        id: baseOffset + i + 1,
        properties: {
          h,
          mh: 0,
          c,
          f,
          n,
          ...(ug > 0 || yr > 0 ? { ug, yr } : {}),
        },
        geometry: {
          type: "Polygon",
          coordinates: [ring],
        },
      });
      appendRoofDetails(ring, h, c, baseOffset + i);
    }
  }

  return {
    buildings: { type: "FeatureCollection", features: buildings },
    roofs: { type: "FeatureCollection", features: roofs },
    clipPolygon: {
      type: "Feature",
      properties: {},
      geometry: {
        type: "Polygon",
        coordinates: [payload.clip],
      },
    },
    count: buildings.length,
    release: payload.release,
  };
}

let cachedBuildingsPromise: Promise<DecodedBuildings3D> | null = null;

/** 건축물대장 층수. 늦거나 실패하면 추정 층수로 그린다 — 건물이 늦게 뜨는 것보다 낫다 */
async function loadRegisteredFloors(): Promise<BuildingFloorsPayload | null> {
  try {
    const res = await fetch("/api/building-floors", { signal: AbortSignal.timeout(4_000) });
    const json = (await res.json()) as ApiEnvelope<BuildingFloorsPayload>;
    return json.ok ? json.data : null;
  } catch {
    return null;
  }
}

/** 브이월드 누락 건물 보강 데이터. 키 미설정·타임아웃 시 빈 결과로 폴백한다 */
async function loadVworldSupplement(): Promise<VworldSupplementPayload | null> {
  try {
    const res = await fetch("/api/vworld-buildings", { signal: AbortSignal.timeout(3_500) });
    const json = (await res.json()) as ApiEnvelope<VworldSupplementPayload>;
    return json.ok ? json.data : null;
  } catch {
    return null;
  }
}

export function loadUiwangBuildings3D(): Promise<DecodedBuildings3D> {
  if (!cachedBuildingsPromise) {
    const buildVer = process.env.NEXT_PUBLIC_APP_VERSION;
    const geoUrl = buildVer
      ? `/geo/uiwang-buildings.json?v=${encodeURIComponent(buildVer)}`
      : "/geo/uiwang-buildings.json";
    cachedBuildingsPromise = Promise.all([
      fetch(geoUrl).then((res) => {
        if (!res.ok) throw new Error(`건축물 데이터 로드 실패 (${res.status})`);
        return res.json() as Promise<CompactBuildingsPayload>;
      }),
      loadRegisteredFloors(),
      loadVworldSupplement(),
    ])
      .then(([payload, register, vworld]) => decodeBuildings3D(payload, register, vworld))
      .catch((err) => {
        cachedBuildingsPromise = null;
        throw err;
      });
  }
  return cachedBuildingsPromise;
}

/**
 * 건축 용도(c: 아파트·주거·상업·학교/공공·산업·일반)와 높이(h)를 결합한
 * 시간대별(낮·노을·야경) 고디테일 3D 건축 자재 팔레트 표현식.
 */
export function buildArchitecturalColorExpr(mood: ResolvedMood): ExpressionSpecification {
  if (mood === "twin") {
    // 디지털 트윈: 짙은 유리 매스. 높을수록 시안이 차오른다. 용도 차이는 아주 약하게만 둔다
    return [
      "match",
      ["get", "c"],
      "a",
      ["interpolate", ["linear"], ["get", "h"], 15, "#0b2236", 45, "#0f3a5a", 90, "#1a6b96"],
      "r",
      ["interpolate", ["linear"], ["get", "h"], 4, "#081a2a", 18, "#0c2638"],
      "c",
      ["interpolate", ["linear"], ["get", "h"], 8, "#0b2a40", 35, "#0f4c70", 70, "#1b86b8"],
      "s",
      ["interpolate", ["linear"], ["get", "h"], 6, "#0a2a33", 24, "#0e4250"],
      "i",
      ["interpolate", ["linear"], ["get", "h"], 5, "#091a26", 20, "#0d2534"],
      ["interpolate", ["linear"], ["get", "h"], 4, "#0a1d2e", 22, "#0f3350", 60, "#1a5f8a"],
    ];
  }

  if (mood === "night") {
    return [
      "match",
      ["get", "c"],
      "a",
      ["interpolate", ["linear"], ["get", "h"], 15, "#324d78", 45, "#4572ab", 80, "#619ee0"],
      "r",
      ["interpolate", ["linear"], ["get", "h"], 4, "#293c5c", 18, "#355078"],
      "c",
      ["interpolate", ["linear"], ["get", "h"], 8, "#295e82", 35, "#368abb", 70, "#52bff0"],
      "s",
      ["interpolate", ["linear"], ["get", "h"], 6, "#2d5866", 24, "#3b7a8a"],
      "i",
      ["interpolate", ["linear"], ["get", "h"], 5, "#26354c", 20, "#324865"],
      ["interpolate", ["linear"], ["get", "h"], 4, "#293f5f", 22, "#3b5e8c", 60, "#5a8fca"],
    ];
  }

  if (mood === "sunset") {
    return [
      "match",
      ["get", "c"],
      "a",
      ["interpolate", ["linear"], ["get", "h"], 15, "#f5efec", 40, "#e7ebf4", 75, "#c4d7f0"],
      "r",
      ["interpolate", ["linear"], ["get", "h"], 4, "#f7eee8", 18, "#ece2df"],
      "c",
      ["interpolate", ["linear"], ["get", "h"], 8, "#d9eaf7", 35, "#b3d3ee", 70, "#8abbe6"],
      "s",
      ["interpolate", ["linear"], ["get", "h"], 6, "#e6f2ed", 24, "#cfe5df"],
      "i",
      ["interpolate", ["linear"], ["get", "h"], 5, "#dde4ec", 20, "#c8d4e3"],
      ["interpolate", ["linear"], ["get", "h"], 4, "#f4eee9", 22, "#e4eaf4", 60, "#b8cee9"],
    ];
  }

  // 낮(day): 밝은 포슬린 화이트 + 고층 쿨 아이스블루 + 공공·학교 은은한 에코 쿨루프
  return [
    "match",
    ["get", "c"],
    "a",
    ["interpolate", ["linear"], ["get", "h"], 15, "#ffffff", 42, "#f3f7fc", 80, "#dceaf7"],
    "r",
    ["interpolate", ["linear"], ["get", "h"], 4, "#fcfdff", 20, "#f3f6fa"],
    // 상업·오피스: 하늘빛 유리 옥상·외장
    "c",
    ["interpolate", ["linear"], ["get", "h"], 8, "#f0f7fd", 30, "#d8ebfa", 70, "#b4d6f4"],
    // 학교·공공청사: 밝은 친환경 옥상녹화(세이지 민트) 포인트
    "s",
    ["interpolate", ["linear"], ["get", "h"], 6, "#eaf5ef", 24, "#dceee4"],
    "i",
    ["interpolate", ["linear"], ["get", "h"], 5, "#f2f5f9", 20, "#e5ebf2"],
    ["interpolate", ["linear"], ["get", "h"], 4, "#fafcfe", 25, "#eff4fa", 60, "#dae7f5"],
  ];
}

/** 옥상 구조물 색 — 난간·태양광·옥상정원·옥탑(기계실) */
export function buildRoofColorExpr(mood: ResolvedMood): ExpressionSpecification {
  const [rim, solar, green] = ROOF_DETAIL_COLORS[mood];
  return ["match", ["get", "k"], "rim", rim, "solar", solar, "green", green, roofCoreColor(mood)];
}

const ROOF_DETAIL_COLORS: Record<ResolvedMood, [rim: string, solar: string, green: string]> = {
  day: ["#ffffff", "#2f5f9e", "#6fb583"],
  sunset: ["#fbf3ee", "#3d5288", "#7d9e6c"],
  night: ["#33436a", "#1d3f78", "#1f4a3c"],
  twin: ["#0f4a6b", "#0b6c9c", "#0f6d62"],
};

function roofCoreColor(mood: ResolvedMood): ExpressionSpecification {
  if (mood === "twin") {
    // 옥탑은 발광 포인트 — 트윈 장면에서 도시의 높낮이를 빛점으로 읽게 한다
    return ["match", ["get", "c"], "c", "#67e8f9", "a", "#38bdf8", "s", "#2dd4bf", "#22d3ee"];
  }
  if (mood === "night") {
    // 옥탑(계단실·기계실)은 밤에 어둡다 — 밝은 하늘색 상자로 튀지 않게 옥상 판보다 한 톤 밝게만
    return ["match", ["get", "c"], "c", "#3a4968", "a", "#34415e", "#2f3b56"];
  }
  if (mood === "sunset") {
    return [
      "match",
      ["get", "c"],
      "c",
      "#9ec6eb",
      "a",
      "#dce4f2",
      "s",
      "#d5e6df",
      "#e8ecf2",
    ];
  }
  return ["match", ["get", "c"], "c", "#cfe5f8", "a", "#f8fbff", "s", "#d8ede2", "#f2f6fb"];
}
