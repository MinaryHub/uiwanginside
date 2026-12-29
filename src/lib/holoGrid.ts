import { UIWANG_BOUNDARY } from "./uiwang-boundary";

/** 격자 간격(m) — 다섯 칸마다 굵은 선 */
const CELL_M = 100;
const M_PER_LNG = 88_650;
const M_PER_LAT = 111_132;

/**
 * 디지털 트윈 바닥 격자. 시 경계 안에서만 그어지도록 줄마다 경계와의 교점으로 자른다.
 */
export function buildHoloGridGeoJSON(): GeoJSON.FeatureCollection {
  const ring = UIWANG_BOUNDARY.map(([lat, lng]) => [lng, lat] as const);
  const features: GeoJSON.Feature[] = [];

  /** axis 0 = 세로줄(경도 고정), 1 = 가로줄(위도 고정) */
  const sweep = (axis: 0 | 1, step: number) => {
    const other = axis === 0 ? 1 : 0;
    const values = ring.map((p) => p[axis]);
    const min = Math.min(...values);
    const max = Math.max(...values);
    for (let k = 1; min + k * step < max; k++) {
      const at = min + k * step;
      const hits: number[] = [];
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i];
        const b = ring[(i + 1) % ring.length];
        if (a[axis] > at === b[axis] > at) continue;
        hits.push(a[other] + ((at - a[axis]) / (b[axis] - a[axis])) * (b[other] - a[other]));
      }
      hits.sort((x, y) => x - y);
      for (let i = 0; i + 1 < hits.length; i += 2) {
        const ends = [hits[i], hits[i + 1]].map((v) => (axis === 0 ? [at, v] : [v, at]));
        features.push({
          type: "Feature",
          properties: { major: k % 5 === 0 ? 1 : 0 },
          geometry: { type: "LineString", coordinates: ends },
        });
      }
    }
  };
  sweep(0, CELL_M / M_PER_LNG);
  sweep(1, CELL_M / M_PER_LAT);
  return { type: "FeatureCollection", features };
}
