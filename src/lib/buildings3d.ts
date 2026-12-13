import type { ExpressionSpecification } from "maplibre-gl";
import type { ResolvedMood } from "./map3d";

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

export function decodeBuildings3D(payload: CompactBuildingsPayload): DecodedBuildings3D {
  const [ox, oy] = payload.origin;
  const invScale = 1 / payload.scale;
  const buildings: GeoJSON.Feature[] = [];
  const roofs: GeoJSON.Feature[] = [];

  for (let idx = 0; idx < payload.buildings.length; idx++) {
    const tuple = payload.buildings[idx];
    const flat = tuple[0];
    const h = tuple[1];
    const c = tuple[2];
    const f = tuple[3];
    const mh = tuple.length >= 5 ? (tuple[4] as number) : 0;
    const n = tuple.length >= 6 ? (tuple[5] as string) : "";

    if (!flat || flat.length < 6) continue;
    const ring: [number, number][] = [];
    let x = flat[0];
    let y = flat[1];
    ring.push([ox + x * invScale, oy + y * invScale]);
    for (let i = 2; i < flat.length; i += 2) {
      x += flat[i];
      y += flat[i + 1];
      ring.push([ox + x * invScale, oy + y * invScale]);
    }
    ring.push(ring[0]);

    buildings.push({
      type: "Feature",
      id: idx + 1,
      properties: {
        h,
        mh,
        c,
        f,
        n,
      },
      geometry: {
        type: "Polygon",
        coordinates: [ring],
      },
    });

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
          },
          geometry: {
            type: "Polygon",
            coordinates: [coreRing],
          },
        });
      }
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

export function loadUiwangBuildings3D(): Promise<DecodedBuildings3D> {
  if (!cachedBuildingsPromise) {
    cachedBuildingsPromise = fetch("/geo/uiwang-buildings.json")
      .then((res) => {
        if (!res.ok) throw new Error(`건축물 데이터 로드 실패 (${res.status})`);
        return res.json() as Promise<CompactBuildingsPayload>;
      })
      .then(decodeBuildings3D)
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
  if (mood === "night") {
    return [
      "match",
      ["get", "c"],
      "a",
      ["interpolate", ["linear"], ["get", "h"], 15, "#233c63", 45, "#366199", 80, "#518cd1"],
      "r",
      ["interpolate", ["linear"], ["get", "h"], 4, "#1b2c47", 18, "#263f63"],
      "c",
      ["interpolate", ["linear"], ["get", "h"], 8, "#1b4d6e", 35, "#2878a8", 70, "#41aee3"],
      "s",
      ["interpolate", ["linear"], ["get", "h"], 6, "#1f4754", 24, "#2d6878"],
      "i",
      ["interpolate", ["linear"], ["get", "h"], 5, "#192638", 20, "#243750"],
      ["interpolate", ["linear"], ["get", "h"], 4, "#1b2e4a", 22, "#2d4c78", 60, "#4a7db8"],
    ];
  }

  if (mood === "sunset") {
    return [
      "match",
      ["get", "c"],
      "a",
      ["interpolate", ["linear"], ["get", "h"], 15, "#ece4e2", 40, "#dbe0ed", 75, "#b3c9ea"],
      "r",
      ["interpolate", ["linear"], ["get", "h"], 4, "#f0e3dc", 18, "#e3d6d4"],
      "c",
      ["interpolate", ["linear"], ["get", "h"], 8, "#cfe2f2", 35, "#a4c8e8", 70, "#7ab0e0"],
      "s",
      ["interpolate", ["linear"], ["get", "h"], 6, "#ddece8", 24, "#c5ded9"],
      "i",
      ["interpolate", ["linear"], ["get", "h"], 5, "#d2dae3", 20, "#bcc9d9"],
      ["interpolate", ["linear"], ["get", "h"], 4, "#ede5e0", 22, "#d8dfeb", 60, "#a8c1e3"],
    ];
  }

  // 낮(day): 미래형 스마트시티 건축 팔레트 (쿨 알라바스터 · 글래스 시안 · 에코 민트스톤)
  return [
    "match",
    ["get", "c"],
    // 아파트: 깔끔한 쿨 알라바스터~실버 콘크리트, 초고층일수록 글래스 블루
    "a",
    ["interpolate", ["linear"], ["get", "h"], 15, "#edf2f7", 35, "#dce8f5", 65, "#b3d4f2"],
    // 일반 주거·빌라·단독: 정제된 라이트 플래티넘 스톤
    "r",
    ["interpolate", ["linear"], ["get", "h"], 4, "#f1f4f8", 14, "#e6ecf3", 26, "#dae3ee"],
    // 상업·오피스·테크노파크: 미래형 글래스 시안-코발트
    "c",
    ["interpolate", ["linear"], ["get", "h"], 8, "#d4eaf8", 28, "#a2d2f2", 60, "#6ab7eb"],
    // 학교·도서관·공공청사: 차분한 에코 민트-스톤
    "s",
    ["interpolate", ["linear"], ["get", "h"], 6, "#e1f2ee", 24, "#c5e6de"],
    // 산업·공장·물류창고: 매트 티타늄 슬레이트
    "i",
    ["interpolate", ["linear"], ["get", "h"], 5, "#d6dfe9", 20, "#bfcdda"],
    // 기타 일반 건축물
    ["interpolate", ["linear"], ["get", "h"], 4, "#eef3f8", 20, "#dfe9f4", 55, "#b5d3ef"],
  ];
}

export function buildRoofColorExpr(mood: ResolvedMood): ExpressionSpecification {
  if (mood === "night") {
    return [
      "match",
      ["get", "c"],
      "c",
      "#5cd4f7",
      "a",
      "#5588c7",
      "s",
      "#3ea6b5",
      "#3e6596",
    ];
  }
  if (mood === "sunset") {
    return [
      "match",
      ["get", "c"],
      "c",
      "#94bee6",
      "a",
      "#cfd9eb",
      "#dce0e8",
    ];
  }
  return [
    "match",
    ["get", "c"],
    "c",
    "#7ec0eb",
    "a",
    "#c9dceb",
    "s",
    "#b0dbd1",
    "#c6d6e6",
  ];
}
