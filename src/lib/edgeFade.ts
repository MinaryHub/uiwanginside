import { UIWANG_BOUNDARY } from "./uiwang-boundary";
import { pointInRing } from "./geo";

/**
 * 관외로 멀어질수록 옅어지게 하는 가중치.
 *
 * 교통 소통선·소통 타일처럼 의왕 바깥까지 이어지는 정보를 칼로 자르듯
 * 끊지 않고, 경계에서 멀어질수록 서서히 사라지게 한다.
 *
 *   경계 안 · 경계에서 FADE_START_M 이내  → 1 (그대로)
 *   FADE_END_M 이상 바깥                   → 0 (보이지 않음)
 *   그 사이                                → smoothstep 으로 부드럽게
 */
export const FADE_START_M = 150;
export const FADE_END_M = 1_800;

// 거리 계산용 경계 — 398점을 다 돌 필요는 없다. 약 1/3 로 솎아도 수십 m 오차.
const RING: [number, number][] = UIWANG_BOUNDARY.filter((_, i) => i % 3 === 0);

const M_PER_DEG_LAT = 111_132;
const M_PER_DEG_LNG = 111_320 * Math.cos((37.36 * Math.PI) / 180);

/** 경계 밖이면 경계까지의 거리(m), 안이면 0 */
export function metresOutsideUiwang(lat: number, lng: number): number {
  if (pointInRing(UIWANG_BOUNDARY, lat, lng)) return 0;
  const px = lng * M_PER_DEG_LNG;
  const py = lat * M_PER_DEG_LAT;
  let best = Infinity;
  for (let i = 0, n = RING.length; i < n; i++) {
    const [aLat, aLng] = RING[i];
    const [bLat, bLng] = RING[(i + 1) % n];
    const ax = aLng * M_PER_DEG_LNG;
    const ay = aLat * M_PER_DEG_LAT;
    const dx = bLng * M_PER_DEG_LNG - ax;
    const dy = bLat * M_PER_DEG_LAT - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
    const ex = ax + t * dx - px;
    const ey = ay + t * dy - py;
    const d2 = ex * ex + ey * ey;
    if (d2 < best) best = d2;
  }
  return Math.sqrt(best);
}

/** 0..1 — 1 은 그대로, 0 은 완전히 사라짐 */
export function edgeFade(lat: number, lng: number): number {
  const d = metresOutsideUiwang(lat, lng);
  if (d <= FADE_START_M) return 1;
  if (d >= FADE_END_M) return 0;
  const t = (d - FADE_START_M) / (FADE_END_M - FADE_START_M);
  return 1 - t * t * (3 - 2 * t);
}

/**
 * 선을 짧은 조각으로 나눠 조각마다 가중치를 매긴다.
 * 긴 도로 구간 하나가 경계를 가로질러도 바깥쪽 끝만 옅어진다.
 * 완전히 사라진 조각(0)은 버린다.
 *
 * @param path [위도, 경도] 점열
 * @param stepM 조각 길이 (m)
 * @returns 조각별 GeoJSON 좌표([경도, 위도])와 가중치
 */
export function fadeSegments(
  path: [number, number][],
  stepM = 160,
): { coords: [number, number][]; fade: number }[] {
  const out: { coords: [number, number][]; fade: number }[] = [];
  if (path.length < 2) return out;

  // 점열을 stepM 간격으로 다시 찍는다
  const pts: [number, number][] = [path[0]];
  let acc = 0;
  let next = stepM;
  for (let i = 1; i < path.length; i++) {
    const [aLat, aLng] = path[i - 1];
    const [bLat, bLng] = path[i];
    const segM = Math.hypot((bLat - aLat) * M_PER_DEG_LAT, (bLng - aLng) * M_PER_DEG_LNG);
    while (segM > 0 && acc + segM > next) {
      const t = (next - acc) / segM;
      pts.push([aLat + (bLat - aLat) * t, aLng + (bLng - aLng) * t]);
      next += stepM;
    }
    acc += segM;
    pts.push([bLat, bLng]);
  }

  // 이웃한 조각의 가중치가 거의 같으면 한 조각으로 합쳐 피처 수를 줄인다
  let cur: { coords: [number, number][]; fade: number } | null = null;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const f = Math.round(edgeFade((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) * 20) / 20;
    if (cur && cur.fade === f) {
      cur.coords.push([b[1], b[0]]);
      continue;
    }
    if (cur && cur.fade > 0) out.push(cur);
    cur = { coords: [[a[1], a[0]], [b[1], b[0]]], fade: f };
  }
  if (cur && cur.fade > 0) out.push(cur);
  return out;
}
