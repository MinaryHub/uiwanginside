/**
 * 의왕시 5,826개 Overture 3D 건축물 실시간 태양광 투사 그림자 기하학 엔진.
 *
 * 기존 고정 픽셀 `fill-translate` 방식의 한계(높이 무시·건물 바닥과 그림자 분리·줌별 스케일 왜곡)를 해결하고,
 * 각 건물의 실측 높이(m)와 실시간 태양 방위각·고도각을 이용해 지표면 위 실제 미터 단위 투사 그림자를 계산한다.
 *
 * - 볼록 건물(~80%): 태양광 직교 좌표계(u, v)에서 O(N) 정확 실루엣 스윕(자기 겹침 0).
 * - 비볼록 건물(~20%, ㄱ·ㄷ·ㅁ자 아파트/학교 등): 태양 축 스캔라인 구간 병합으로
 *   중정·안마당 채광을 유지하면서 내부 이중 음영을 제거한다.
 */

const METERS_PER_LNG = 88_650;
const METERS_PER_LAT = 111_132;
const RAD = Math.PI / 180;
const EPS_V = 0.05; // 5cm 이내 동일 스캔라인 병합

export interface SolarShadowOptions {
  /** 그림자가 뻗어 나가는 방위각 (정북 0° 시계방향 = 태양 방위각 + 180°) */
  shadowBearingDeg: number;
  /** 건물 높이 1m당 그림자 길이 비율 (1 / tan(alt), 지평선 부근 완화 적용) */
  lengthRatio: number;
  /** 개별 초고층 건물 그림자 최대 길이(m) */
  maxShadowMeters?: number;
  /** 최소 그림자 대상 건물 높이(m) */
  minHeightMeters?: number;
}

interface UVPoint {
  u: number;
  v: number;
}

interface StripInterval {
  u0L: number;
  u0R: number;
  u1L: number;
  u1R: number;
}

function isConvexRingUV(pts: UVPoint[]): { convex: boolean; area2: number } {
  const n = pts.length;
  let area2 = 0;
  let sign = 0;
  let convex = true;
  for (let i = 0; i < n; i++) {
    const p0 = pts[i];
    const p1 = pts[(i + 1) % n];
    area2 += p0.u * p1.v - p1.u * p0.v;
    if (convex) {
      const p2 = pts[(i + 2) % n];
      const z = (p1.u - p0.u) * (p2.v - p1.v) - (p1.v - p0.v) * (p2.u - p1.u);
      if (Math.abs(z) > 1e-4) {
        const s = z > 0 ? 1 : -1;
        if (sign === 0) sign = s;
        else if (s !== sign) convex = false;
      }
    }
  }
  return { convex, area2 };
}

/**
 * 볼록 다각형(CCW)의 +u 방향 길이 L 스윕 실루엣.
 * 바닥 sun-facing 체인과 +L 이동한 지붕 sun-away 체인을 이음새 없이 단일 닫힌 링으로 생성한다.
 */
function sweepConvexUV(ccw: UVPoint[], L: number): UVPoint[] {
  const n = ccw.length;
  let iMinR = 0;
  let iMinL = 0;
  let iMaxR = 0;
  let iMaxL = 0;

  for (let i = 1; i < n; i++) {
    const p = ccw[i];
    if (p.v < ccw[iMinR].v - 1e-6 || (Math.abs(p.v - ccw[iMinR].v) <= 1e-6 && p.u > ccw[iMinR].u)) {
      iMinR = i;
    }
    if (p.v < ccw[iMinL].v - 1e-6 || (Math.abs(p.v - ccw[iMinL].v) <= 1e-6 && p.u < ccw[iMinL].u)) {
      iMinL = i;
    }
    if (p.v > ccw[iMaxR].v + 1e-6 || (Math.abs(p.v - ccw[iMaxR].v) <= 1e-6 && p.u > ccw[iMaxR].u)) {
      iMaxR = i;
    }
    if (p.v > ccw[iMaxL].v + 1e-6 || (Math.abs(p.v - ccw[iMaxL].v) <= 1e-6 && p.u < ccw[iMaxL].u)) {
      iMaxL = i;
    }
  }

  const out: UVPoint[] = [];
  // 1) 오른쪽(그림자 방향) 체인: iMinR -> iMaxR (CCW), u + L 이동
  let idx = iMinR;
  for (let step = 0; step <= n; step++) {
    const p = ccw[idx];
    out.push({ u: p.u + L, v: p.v });
    if (idx === iMaxR) break;
    idx = (idx + 1) % n;
  }
  // 2) 왼쪽(태양 쪽 바닥) 체인: iMaxL -> iMinL (CCW), 원래 바닥 좌표 유지
  idx = iMaxL;
  for (let step = 0; step <= n; step++) {
    const p = ccw[idx];
    out.push({ u: p.u, v: p.v });
    if (idx === iMinL) break;
    idx = (idx + 1) % n;
  }
  return out;
}

/** Andrew's Monotone Chain 볼록 껍질 (비정상/극복잡 다각형 안전 폴백용) */
function convexHullSweptUV(pts: UVPoint[], L: number): UVPoint[] {
  const all: UVPoint[] = new Array(pts.length * 2);
  for (let i = 0; i < pts.length; i++) {
    all[i * 2] = pts[i];
    all[i * 2 + 1] = { u: pts[i].u + L, v: pts[i].v };
  }
  all.sort((a, b) => (a.u !== b.u ? a.u - b.u : a.v - b.v));

  const cross = (o: UVPoint, a: UVPoint, b: UVPoint) =>
    (a.u - o.u) * (b.v - o.v) - (a.v - o.v) * (b.u - o.u);

  const lower: UVPoint[] = [];
  for (const p of all) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }
  const upper: UVPoint[] = [];
  for (let i = all.length - 1; i >= 0; i--) {
    const p = all[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

/** 스트립 내 스윕 구간을 비중첩 구간으로 병합 */
function mergeStripIntervals(
  v0: number,
  v1: number,
  raw: StripInterval[],
): { v0: number; v1: number; intervals: StripInterval[] }[] {
  if (raw.length <= 1) {
    return [{ v0, v1, intervals: raw }];
  }
  // 인접한 두 스윕 구간이 스트립 도중에 교차(한쪽 끝에서만 겹침)하는지 확인해 필요 시 분할
  for (let i = 0; i < raw.length - 1; i++) {
    const a = raw[i];
    const b = raw[i + 1];
    const d0 = b.u0L - a.u0R;
    const d1 = b.u1L - a.u1R;
    if ((d0 < -1e-4 && d1 > 1e-4) || (d0 > 1e-4 && d1 < -1e-4)) {
      const t = d0 / (d0 - d1);
      if (t > 0.02 && t < 0.98) {
        const vm = v0 + (v1 - v0) * t;
        const lower: StripInterval[] = raw.map((iv) => ({
          u0L: iv.u0L,
          u0R: iv.u0R,
          u1L: iv.u0L + (iv.u1L - iv.u0L) * t,
          u1R: iv.u0R + (iv.u1R - iv.u0R) * t,
        }));
        const upper: StripInterval[] = raw.map((iv) => ({
          u0L: iv.u0L + (iv.u1L - iv.u0L) * t,
          u0R: iv.u0R + (iv.u1R - iv.u0R) * t,
          u1L: iv.u1L,
          u1R: iv.u1R,
        }));
        return [
          ...mergeStripIntervals(v0, vm, lower),
          ...mergeStripIntervals(vm, v1, upper),
        ];
      }
    }
  }

  const merged: StripInterval[] = [raw[0]];
  for (let i = 1; i < raw.length; i++) {
    const cur = raw[i];
    const last = merged[merged.length - 1];
    if (cur.u0L <= last.u0R + 1e-3 && cur.u1L <= last.u1R + 1e-3) {
      if (cur.u0R > last.u0R) last.u0R = cur.u0R;
      if (cur.u1R > last.u1R) last.u1R = cur.u1R;
    } else {
      merged.push(cur);
    }
  }
  return [{ v0, v1, intervals: merged }];
}

/**
 * 비볼록 단순 다각형의 +u 방향 길이 L 정확 그림자 합집합.
 * 연속된 단일 구간 스트립은 하나의 매끄러운 닫힌 링으로 합쳐 내부 수평 이음선을 제거한다.
 */
function sweepNonConvexUV(pts: UVPoint[], L: number): UVPoint[][] {
  const n = pts.length;
  if (n > 72) {
    return [convexHullSweptUV(pts, L)];
  }

  const rawVs = pts.map((p) => p.v).sort((a, b) => a - b);
  const vs: number[] = [rawVs[0]];
  for (let i = 1; i < rawVs.length; i++) {
    if (rawVs[i] - vs[vs.length - 1] > EPS_V) {
      vs.push(rawVs[i]);
    }
  }
  if (vs.length < 2) return [];

  interface Slice {
    v0: number;
    v1: number;
    intervals: StripInterval[];
  }
  const slices: Slice[] = [];

  for (let k = 0; k < vs.length - 1; k++) {
    const v0 = vs[k];
    const v1 = vs[k + 1];
    if (v1 - v0 < EPS_V) continue;
    const vMid = (v0 + v1) * 0.5;

    const hits: { uMid: number; u0: number; u1: number }[] = [];
    for (let i = 0; i < n; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      const lo = a.v < b.v ? a : b;
      const hi = a.v < b.v ? b : a;
      if (lo.v <= vMid && hi.v > vMid) {
        const dv = hi.v - lo.v;
        if (dv < 1e-7) continue;
        const slope = (hi.u - lo.u) / dv;
        hits.push({
          uMid: lo.u + (vMid - lo.v) * slope,
          u0: lo.u + (v0 - lo.v) * slope,
          u1: lo.u + (v1 - lo.v) * slope,
        });
      }
    }

    if (hits.length < 2) continue;
    hits.sort((a, b) => a.uMid - b.uMid);

    const raw: StripInterval[] = [];
    for (let j = 0; j + 1 < hits.length; j += 2) {
      const left = hits[j];
      const right = hits[j + 1];
      raw.push({
        u0L: left.u0,
        u0R: right.u0 + L,
        u1L: left.u1,
        u1R: right.u1 + L,
      });
    }
    if (raw.length === 0) continue;

    const subSlices = mergeStripIntervals(v0, v1, raw);
    for (const s of subSlices) {
      if (s.intervals.length > 0) slices.push(s);
    }
  }

  if (slices.length === 0) {
    return [convexHullSweptUV(pts, L)];
  }

  // 연속된 단일 구간 슬라이스들을 하나의 매끄러운 다각형 링으로 병합
  const rings: UVPoint[][] = [];
  let chainRight: UVPoint[] = [];
  let chainLeft: UVPoint[] = [];
  let lastV1 = -Infinity;

  const flushChain = () => {
    if (chainRight.length >= 2 && chainLeft.length >= 2) {
      const poly: UVPoint[] = [];
      for (const p of chainRight) poly.push(p);
      for (let i = chainLeft.length - 1; i >= 0; i--) poly.push(chainLeft[i]);
      rings.push(poly);
    }
    chainRight = [];
    chainLeft = [];
    lastV1 = -Infinity;
  };

  for (const s of slices) {
    if (s.intervals.length === 1) {
      const iv = s.intervals[0];
      if (chainRight.length > 0 && Math.abs(s.v0 - lastV1) <= EPS_V * 1.5) {
        const prevR = chainRight[chainRight.length - 1];
        const prevL = chainLeft[chainLeft.length - 1];
        if (Math.abs(prevR.u - iv.u0R) > 0.08) {
          chainRight.push({ u: iv.u0R, v: s.v0 });
        }
        chainRight.push({ u: iv.u1R, v: s.v1 });
        if (Math.abs(prevL.u - iv.u0L) > 0.08) {
          chainLeft.push({ u: iv.u0L, v: s.v0 });
        }
        chainLeft.push({ u: iv.u1L, v: s.v1 });
        lastV1 = s.v1;
      } else {
        flushChain();
        chainRight = [
          { u: iv.u0R, v: s.v0 },
          { u: iv.u1R, v: s.v1 },
        ];
        chainLeft = [
          { u: iv.u0L, v: s.v0 },
          { u: iv.u1L, v: s.v1 },
        ];
        lastV1 = s.v1;
      }
    } else {
      flushChain();
      for (const iv of s.intervals) {
        rings.push([
          { u: iv.u0L, v: s.v0 },
          { u: iv.u0R, v: s.v0 },
          { u: iv.u1R, v: s.v1 },
          { u: iv.u1L, v: s.v1 },
        ]);
      }
    }
  }
  flushChain();

  return rings.length > 0 ? rings : [convexHullSweptUV(pts, L)];
}

function uvRingToLngLat(
  ringUV: UVPoint[],
  lng0: number,
  lat0: number,
  sx: number,
  sy: number,
  nx: number,
  ny: number,
): [number, number][] | null {
  if (ringUV.length < 3) return null;
  const coords: [number, number][] = [];
  for (let i = 0; i < ringUV.length; i++) {
    const { u, v } = ringUV[i];
    const xM = u * sx + v * nx;
    const yM = u * sy + v * ny;
    const lng = lng0 + xM / METERS_PER_LNG;
    const lat = lat0 + yM / METERS_PER_LAT;
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
    if (
      coords.length === 0 ||
      Math.abs(lng - coords[coords.length - 1][0]) > 1e-8 ||
      Math.abs(lat - coords[coords.length - 1][1]) > 1e-8
    ) {
      coords.push([lng, lat]);
    }
  }
  if (coords.length < 3) return null;
  const first = coords[0];
  const last = coords[coords.length - 1];
  if (Math.abs(first[0] - last[0]) > 1e-8 || Math.abs(first[1] - last[1]) > 1e-8) {
    coords.push([first[0], first[1]]);
  }
  return coords.length >= 4 ? coords : null;
}

/**
 * 디코딩된 의왕 Overture 3D 건축물 전체에 대해 실시간 태양광 투사 그림자 GeoJSON을 생성한다.
 */
export function buildSolarShadowsGeoJSON(
  buildings: GeoJSON.FeatureCollection,
  options: SolarShadowOptions,
): GeoJSON.FeatureCollection {
  const {
    shadowBearingDeg,
    lengthRatio,
    maxShadowMeters = 175,
    minHeightMeters = 3,
  } = options;

  if (!Number.isFinite(lengthRatio) || lengthRatio <= 0.04) {
    return { type: "FeatureCollection", features: [] };
  }

  const phiRad = shadowBearingDeg * RAD;
  const sx = Math.sin(phiRad);
  const sy = Math.cos(phiRad);
  const nx = -sy;
  const ny = sx;

  const features: GeoJSON.Feature[] = [];

  for (let idx = 0; idx < buildings.features.length; idx++) {
    const feat = buildings.features[idx];
    if (feat.geometry.type !== "Polygon") continue;
    const rawRing = feat.geometry.coordinates[0];
    if (!rawRing || rawRing.length < 4) continue;

    const h = Number((feat.properties as Record<string, unknown> | null)?.h ?? 9);
    if (!Number.isFinite(h) || h < minHeightMeters) continue;

    const L = Math.min(h * lengthRatio, maxShadowMeters);
    if (L < 0.8) continue;

    // 닫힘 꼭짓점 제거 후 원점(P0) 기준 미터 -> (u, v) 변환
    const count =
      rawRing[0][0] === rawRing[rawRing.length - 1][0] &&
      rawRing[0][1] === rawRing[rawRing.length - 1][1]
        ? rawRing.length - 1
        : rawRing.length;
    if (count < 3) continue;

    const lng0 = rawRing[0][0];
    const lat0 = rawRing[0][1];
    const uvPts: UVPoint[] = new Array(count);
    for (let i = 0; i < count; i++) {
      const xM = (rawRing[i][0] - lng0) * METERS_PER_LNG;
      const yM = (rawRing[i][1] - lat0) * METERS_PER_LAT;
      uvPts[i] = {
        u: xM * sx + yM * sy,
        v: xM * nx + yM * ny,
      };
    }

    const { convex, area2 } = isConvexRingUV(uvPts);
    if (Math.abs(area2) < 1) continue;

    if (convex) {
      const ccw = area2 < 0 ? uvPts.slice().reverse() : uvPts;
      const swept = sweepConvexUV(ccw, L);
      const ringCoords = uvRingToLngLat(swept, lng0, lat0, sx, sy, nx, ny);
      if (ringCoords) {
        features.push({
          type: "Feature",
          properties: { h },
          geometry: { type: "Polygon", coordinates: [ringCoords] },
        });
      }
    } else {
      const sweptRings = sweepNonConvexUV(uvPts, L);
      const polys: [number, number][][][] = [];
      for (const rUV of sweptRings) {
        const ringCoords = uvRingToLngLat(rUV, lng0, lat0, sx, sy, nx, ny);
        if (ringCoords) polys.push([ringCoords]);
      }
      if (polys.length === 1) {
        features.push({
          type: "Feature",
          properties: { h },
          geometry: { type: "Polygon", coordinates: polys[0] },
        });
      } else if (polys.length > 1) {
        features.push({
          type: "Feature",
          properties: { h },
          geometry: { type: "MultiPolygon", coordinates: polys },
        });
      }
    }
  }

  return { type: "FeatureCollection", features };
}
