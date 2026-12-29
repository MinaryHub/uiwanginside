import type { ExpressionSpecification } from "maplibre-gl";
import type { ResolvedMood } from "./map3d";
import { UIWANG_PARKS } from "./uiwang-facilities";
import { UIWANG_TRAILS } from "./uiwang-trails";

/**
 * 의왕시 3D 도시 식생(공원 수목·호수 수변 가로수·하천 녹지) 및 수변 경관(호수 윤슬·야간 산책로) 생성기.
 *
 * - 외부 API 없이 의왕시 공식 공원 62곳(면적 비례)·백운/왕송호수·안양천/학의천 녹지대에
 *   결정론적 8각형 3D 입체 수관(fill-extrusion)을 배치한다.
 * - Overture 건물 바운딩 박스와 공간 격자 교차 검사를 거쳐 건물 지붕과 겹치는 나무를 제거한다.
 */

const M_PER_LNG = 88_650;
const M_PER_LAT = 111_132;

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** 중심(lat, lng)과 반경(m)으로 8각형 3D 수관 링 생성 */
function octagonRing(lat: number, lng: number, radiusM: number, rotRad: number): [number, number][] {
  const ring: [number, number][] = [];
  for (let i = 0; i < 8; i++) {
    const a = rotRad + (i * Math.PI) / 4;
    // 살짝 불규칙한 유기적 수관 비율 (0.92~1.08)
    const jitter = 1 + ((i % 2 === 0 ? 1 : -1) * 0.06);
    const r = radiusM * jitter;
    ring.push([
      lng + (Math.cos(a) * r) / M_PER_LNG,
      lat + (Math.sin(a) * r) / M_PER_LAT,
    ]);
  }
  ring.push(ring[0]);
  return ring;
}

interface TreeCandidate {
  lat: number;
  lng: number;
  radiusM: number;
  heightM: number;
  baseM: number;
  tone: number; // 0 | 1 | 2 | 3
  rot: number;
}

/** 의왕 주요 하천(학의천·안양천·왕곡천) 녹지 산책축 */
const RIVERSIDE_CORRIDORS: [number, number][][] = [
  // 학의천 (백운호수 서측 → 포일동·내손동)
  [
    [37.3818, 126.9994],
    [37.3852, 126.9956],
    [37.3894, 126.9912],
    [37.3935, 126.9874],
    [37.3976, 126.9838],
    [37.4008, 126.9806],
  ],
  // 안양천 (왕곡동 → 고천수변공원 → 오전동)
  [
    [37.3385, 126.9735],
    [37.3436, 126.9722],
    [37.3484, 126.9708],
    [37.3542, 126.9686],
    [37.3602, 126.9668],
    [37.3665, 126.9648],
  ],
  // 왕송호수 북측·동측 자연학습공원 수변
  [
    [37.3144, 126.9478],
    [37.3156, 126.9502],
    [37.3148, 126.9532],
    [37.3118, 126.9538],
    [37.3082, 126.9522],
  ],
];

let cachedCandidates: TreeCandidate[] | null = null;

function generateTreeCandidates(): TreeCandidate[] {
  if (cachedCandidates) return cachedCandidates;
  const rand = rng(20261221);
  const out: TreeCandidate[] = [];

  // 1) 의왕시 공식 공원 62곳 면적 비례 수목 군락
  for (const park of UIWANG_PARKS) {
    const area = park.area ?? 2000;
    const count =
      area >= 20_000 ? 22 : area >= 10_000 ? 15 : area >= 5_000 ? 10 : area >= 2_500 ? 6 : 3;
    const spreadM = Math.min(95, Math.max(16, Math.sqrt(area) * 0.42));

    for (let i = 0; i < count; i++) {
      // 원반 균등 분포 (sqrt(r))
      const rM = Math.sqrt(rand()) * spreadM;
      const theta = rand() * Math.PI * 2;
      const lat = park.lat + (Math.sin(theta) * rM) / M_PER_LAT;
      const lng = park.lng + (Math.cos(theta) * rM) / M_PER_LNG;
      const radiusM = 4.2 + rand() * 3.4;
      const heightM = 7.4 + rand() * 5.2;
      out.push({
        lat,
        lng,
        radiusM,
        heightM,
        baseM: 2.0 + rand() * 0.8,
        tone: Math.floor(rand() * 4),
        rot: rand() * Math.PI,
      });
    }
  }

  // 2) 백운호수 · 왕송호수 둘레길 수변 가로수
  for (const trail of UIWANG_TRAILS) {
    if (trail.kind !== "lake") continue;
    const pts = trail.path;
    const cLat = trail.anchor.lat;
    const cLng = trail.anchor.lng;
    for (let i = 0; i < pts.length - 1; i++) {
      const [lat0, lng0] = pts[i];
      const [lat1, lng1] = pts[i + 1];
      const segM = Math.hypot((lat1 - lat0) * M_PER_LAT, (lng1 - lng0) * M_PER_LNG);
      if (segM < 22 || segM > 650) continue;
      const steps = Math.min(8, Math.max(1, Math.floor(segM / 46)));
      for (let s = 0; s < steps; s++) {
        const t = (s + 0.5) / steps;
        const bLat = lat0 + (lat1 - lat0) * t;
        const bLng = lng0 + (lng1 - lng0) * t;
        // 호수 중심에서 육지/수변공원 바깥쪽으로 충분히 밀어내어 수상 데크·수면 위에 나무가 놓이지 않게 한다
        const outLat = bLat - cLat;
        const outLng = bLng - cLng;
        const norm = Math.hypot(outLat * M_PER_LAT, outLng * M_PER_LNG) || 1;
        // 백운호수 동북쪽 수면 위 직선 횡단 구간은 제외
        if (trail.id === "baegun-lake" && bLat > 37.3788 && bLng > 127.0038) continue;
        const pushM = 28 + rand() * 24;
        const lat = bLat + ((outLat * M_PER_LAT) / norm) * (pushM / M_PER_LAT);
        const lng = bLng + ((outLng * M_PER_LNG) / norm) * (pushM / M_PER_LNG);
        out.push({
          lat,
          lng,
          radiusM: 4.0 + rand() * 2.8,
          heightM: 7.0 + rand() * 4.5,
          baseM: 2.0 + rand() * 0.6,
          tone: Math.floor(rand() * 4),
          rot: rand() * Math.PI,
        });
      }
    }
  }

  // 3) 학의천·안양천·왕송 수변 가로수 축
  for (const line of RIVERSIDE_CORRIDORS) {
    for (let i = 0; i < line.length - 1; i++) {
      const [lat0, lng0] = line[i];
      const [lat1, lng1] = line[i + 1];
      const segM = Math.hypot((lat1 - lat0) * M_PER_LAT, (lng1 - lng0) * M_PER_LNG);
      const steps = Math.max(2, Math.floor(segM / 58));
      const dx = (lng1 - lng0) * M_PER_LNG;
      const dy = (lat1 - lat0) * M_PER_LAT;
      const len = Math.hypot(dx, dy) || 1;
      const perpX = -dy / len;
      const perpY = dx / len;
      for (let s = 0; s < steps; s++) {
        const t = (s + 0.35 + rand() * 0.3) / steps;
        const side = s % 2 === 0 ? 1 : -1;
        const offM = (16 + rand() * 12) * side;
        const lat = lat0 + (lat1 - lat0) * t + (perpY * offM) / M_PER_LAT;
        const lng = lng0 + (lng1 - lng0) * t + (perpX * offM) / M_PER_LNG;
        out.push({
          lat,
          lng,
          radiusM: 4.0 + rand() * 2.6,
          heightM: 7.2 + rand() * 4.2,
          baseM: 2.1 + rand() * 0.6,
          tone: Math.floor(rand() * 4),
          rot: rand() * Math.PI,
        });
      }
    }
  }

  cachedCandidates = out;
  return out;
}

/** 건물 바운딩 박스와 겹치는 수목을 걸러낸 경량 3D 수관 GeoJSON 생성 */
export function buildUrbanTreesGeoJSON(
  buildings?: GeoJSON.FeatureCollection | null,
): GeoJSON.FeatureCollection {
  const candidates = generateTreeCandidates();

  // 건물 공간 해시 격자 (약 55m 셀) — O(1) 충돌 검사
  const CELL_DEG = 0.0005;
  const bGrid = new Map<string, [number, number, number, number][]>();
  if (buildings) {
    for (const f of buildings.features) {
      if (f.geometry.type !== "Polygon") continue;
      const ring = f.geometry.coordinates[0];
      if (!ring || ring.length < 4) continue;
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const [x, y] of ring) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      // 건물 외벽 여유 5m
      const padX = 5 / M_PER_LNG;
      const padY = 5 / M_PER_LAT;
      const box: [number, number, number, number] = [
        minX - padX,
        minY - padY,
        maxX + padX,
        maxY + padY,
      ];
      const gx0 = Math.floor(box[0] / CELL_DEG);
      const gx1 = Math.floor(box[2] / CELL_DEG);
      const gy0 = Math.floor(box[1] / CELL_DEG);
      const gy1 = Math.floor(box[3] / CELL_DEG);
      for (let gx = gx0; gx <= gx1; gx++) {
        for (let gy = gy0; gy <= gy1; gy++) {
          const k = `${gx}:${gy}`;
          let list = bGrid.get(k);
          if (!list) {
            list = [];
            bGrid.set(k, list);
          }
          list.push(box);
        }
      }
    }
  }

  const features: GeoJSON.Feature[] = [];
  for (let i = 0; i < candidates.length; i++) {
    const t = candidates[i];
    if (bGrid.size > 0) {
      const k = `${Math.floor(t.lng / CELL_DEG)}:${Math.floor(t.lat / CELL_DEG)}`;
      const boxes = bGrid.get(k);
      if (boxes) {
        let overlaps = false;
        for (const [x0, y0, x1, y1] of boxes) {
          if (t.lng >= x0 && t.lng <= x1 && t.lat >= y0 && t.lat <= y1) {
            overlaps = true;
            break;
          }
        }
        if (overlaps) continue;
      }
    }
    // 줄기 → 넓은 아래 수관 → 중간 → 좁은 우듬지. 원통 하나일 때보다 실루엣이 둥글게 읽힌다
    const canopy = t.heightM - t.baseM;
    const tiers: [radius: number, from: number, to: number, part: string][] = [
      [0.42, 0, t.baseM + 0.4, "trunk"],
      [t.radiusM * 0.86, t.baseM, t.baseM + canopy * 0.42, "low"],
      [t.radiusM * 0.68, t.baseM + canopy * 0.42, t.baseM + canopy * 0.74, "mid"],
      [t.radiusM * 0.4, t.baseM + canopy * 0.74, t.heightM, "top"],
    ];
    for (let j = 0; j < tiers.length; j++) {
      const [radius, from, to, part] = tiers[j];
      features.push({
        type: "Feature",
        properties: { h: Number(to.toFixed(1)), b: Number(from.toFixed(1)), tone: t.tone, part },
        geometry: {
          type: "Polygon",
          coordinates: [octagonRing(t.lat, t.lng, radius, t.rot + j * 0.39)],
        },
      });
    }
  }

  return { type: "FeatureCollection", features };
}

/** 시간대·조명 모드·적설 여부별 3D 수관 색상 팔레트 */
export function buildTreeCanopyColorExpr(
  mood: ResolvedMood,
  snowy = false,
): ExpressionSpecification {
  const palette = snowy ? SNOW_TREE_COLORS[mood] : TREE_COLORS[mood];
  const { trunk, low, mid, top } = palette;
  const tones = ([a, b, c, d]: Tones): ExpressionSpecification => [
    "match",
    ["get", "tone"],
    0,
    a,
    1,
    b,
    2,
    c,
    d,
  ];
  return ["match", ["get", "part"], "trunk", trunk, "low", tones(low), "mid", tones(mid), tones(top)];
}

/** 강설 시 상고대·적설이 얹힌 3D 수관 팔레트 (우듬지로 갈수록 하얀 눈이 두껍다) */
const SNOW_TREE_COLORS: Record<ResolvedMood, { trunk: string; low: Tones; mid: Tones; top: Tones }> = {
  day: {
    trunk: "#7b6c61",
    low: ["#b7cde0", "#c3d7e8", "#abbfd4", "#cee0ee"],
    mid: ["#d5e4f2", "#e1edf7", "#c9dbed", "#ebf4fb"],
    top: ["#edf5fc", "#f5fafe", "#e3eef8", "#ffffff"],
  },
  sunset: {
    trunk: "#6a5a50",
    low: ["#c8bdc7", "#d3c8d1", "#bdb2bd", "#dcd2da"],
    mid: ["#dfd5de", "#e9dfe7", "#d5cbd5", "#f0e7ee"],
    top: ["#f2eaf0", "#f8f1f5", "#eae1e8", "#fcf7fa"],
  },
  night: {
    trunk: "#282b38",
    low: ["#3c5574", "#486384", "#324966", "#547194"],
    mid: ["#506e91", "#607fa3", "#435e80", "#6f8fb3"],
    top: ["#6d8db3", "#7e9ec4", "#5e7da3", "#90afd4"],
  },
  twin: {
    trunk: "#113344",
    low: ["#395b78", "#456a88", "#2f4e6a", "#527898"],
    mid: ["#4e7496", "#5e86a8", "#426586", "#6f98ba"],
    top: ["#6d96ba", "#7fa8cc", "#5e86aa", "#93badc"],
  },
};

type Tones = readonly [string, string, string, string];

/** 우듬지로 갈수록 햇빛을 받아 밝다 */
const TREE_COLORS: Record<ResolvedMood, { trunk: string; low: Tones; mid: Tones; top: Tones }> = {
  day: {
    trunk: "#8a7461",
    low: ["#4c9063", "#5aa06f", "#418058", "#69ab79"],
    mid: ["#5da874", "#6cb581", "#529769", "#7cbf8a"],
    top: ["#79c08d", "#88cb99", "#6db183", "#98d3a3"],
  },
  sunset: {
    trunk: "#75604f",
    low: ["#557a52", "#648758", "#496b4b", "#72905e"],
    mid: ["#6b9260", "#7b9f67", "#5e8459", "#8aa86d"],
    top: ["#95ad70", "#a5b878", "#869f69", "#b2c07f"],
  },
  night: {
    trunk: "#2b2a35",
    low: ["#143329", "#1a3f32", "#112b23", "#1f493a"],
    mid: ["#1a4034", "#204c3d", "#17372d", "#265746"],
    top: ["#225041", "#295d4c", "#1d4538", "#306855"],
  },
  twin: {
    trunk: "#0b3340",
    low: ["#0d4d4e", "#105d59", "#0b4144", "#146b62"],
    mid: ["#11645f", "#15756c", "#0f5555", "#1a8576"],
    top: ["#1a8779", "#1f9a88", "#17766c", "#27ab95"],
  },
};

/** 백운호수 · 왕송호수 야간·노을 수변 산책로 경관 조명용 GeoJSON */
export function buildLakesidePromenadeGeoJSON(): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = [];
  for (const t of UIWANG_TRAILS) {
    if (t.kind !== "lake") continue;
    // 이상치 스파이크 세그먼트(> 600m)를 분리해 호수를 가로지르는 직선 방지
    let cur: [number, number][] = [];
    for (let i = 0; i < t.path.length; i++) {
      const [lat, lng] = t.path[i];
      if (cur.length > 0) {
        const [pLng, pLat] = cur[cur.length - 1];
        const segM = Math.hypot((lat - pLat) * M_PER_LAT, (lng - pLng) * M_PER_LNG);
        if (segM > 420) {
          if (cur.length >= 2) {
            features.push({
              type: "Feature",
              properties: { id: t.id, name: t.shortName },
              geometry: { type: "LineString", coordinates: cur },
            });
          }
          cur = [[lng, lat]];
          continue;
        }
      }
      cur.push([lng, lat]);
    }
    if (cur.length >= 2) {
      features.push({
        type: "Feature",
        properties: { id: t.id, name: t.shortName },
        geometry: { type: "LineString", coordinates: cur },
      });
    }
  }
  return { type: "FeatureCollection", features };
}

/** 백운호수 · 왕송호수 수면 윤슬(태양·달 반사 광택) 영역 */
export const UIWANG_LAKE_SHIMMER_ZONES = [
  { id: "baegun", lat: 37.3792, lng: 127.0026, rxDeg: 0.0022, ryDeg: 0.0017 },
  { id: "wangsong", lat: 37.3092, lng: 126.9486, rxDeg: 0.0031, ryDeg: 0.0026 },
] as const;
