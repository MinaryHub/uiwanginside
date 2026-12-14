/**
 * 의왕시 전체 107개 버스 노선의 실제 도로 선형(OSM/OSRM 기반) 정적 카탈로그 생성기.
 *
 * GBIS getBusRouteLineListv2 가 data.go.kr 일일 한도(code 22)나 동시 호출 제한(429)에
 * 걸려도 의왕시 모든 버스가 건물 위를 사선(직선)으로 가로지르지 않고 실제 OpenStreetMap
 * 도로 차선 위를 정확히 주행하도록 `public/geo/uiwang-bus-routes.json` 을 생성한다.
 *
 * 실행: npx tsx scripts/fetch-bus-routes.ts
 */

import fs from "node:fs";
import path from "node:path";
import { UIWANG_BUS_ROUTES } from "../src/lib/uiwangTransitData";
import { UIWANG_STATIC_STATION_MAP, type BusStation } from "../src/lib/busStations";
import { isInsideUiwang, flatMetres } from "../src/lib/geo";
import { bearingDeg, distM, type LatLng } from "../src/lib/busPath";

const OSRM_BASE = "https://router.project-osrm.org/route/v1/driving";
const MARGIN_M = 1_200;
const SIMPLIFY_TOL_M = 2.5;
const BATCH_MAX_WAYPOINTS = 38;
const OUT_FILE = path.resolve(process.cwd(), "public/geo/uiwang-bus-routes.json");

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

function round5(n: number): number {
  return Math.round(n * 1e5) / 1e5;
}

/** Douglas-Peucker 단순화 (평면 m 기준, 곡선 오차 <= tolM 보장) */
function perpDistM(p: LatLng, a: LatLng, b: LatLng): number {
  const ax = (b[1] - a[1]) * 88_000;
  const ay = (b[0] - a[0]) * 111_000;
  const px = (p[1] - a[1]) * 88_000;
  const py = (p[0] - a[0]) * 111_000;
  const l2 = ax * ax + ay * ay;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, (px * ax + py * ay) / l2));
  return Math.hypot(px - ax * t, py - ay * t);
}

function simplifyDP(pts: LatLng[], tolM: number): LatLng[] {
  if (pts.length <= 2) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = 1;
  keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length > 0) {
    const [s, e] = stack.pop()!;
    let maxD = -1;
    let idx = -1;
    for (let i = s + 1; i < e; i++) {
      const d = perpDistM(pts[i], pts[s], pts[e]);
      if (d > maxD) {
        maxD = d;
        idx = i;
      }
    }
    if (maxD > tolM && idx > s && idx < e) {
      keep[idx] = 1;
      stack.push([s, idx], [idx, e]);
    }
  }
  const out: LatLng[] = [];
  for (let i = 0; i < pts.length; i++) {
    if (!keep[i]) continue;
    const nextPt: LatLng = [round5(pts[i][0]), round5(pts[i][1])];
    const prevPt = out[out.length - 1];
    if (prevPt) {
      const segD = distM(prevPt, nextPt);
      if (segD > 220) {
        const steps = Math.ceil(segD / 180);
        for (let k = 1; k < steps; k++) {
          const r = k / steps;
          out.push([
            round5(prevPt[0] + (nextPt[0] - prevPt[0]) * r),
            round5(prevPt[1] + (nextPt[1] - prevPt[1]) * r),
          ]);
        }
      }
    }
    out.push(nextPt);
  }
  return out;
}

/**
 * 연속 정류소 시퀀스를 의왕 경계 내부·통과 구간별 연속 run 으로 분리한다.
 * 의왕 밖(안양·수원·서울 등)으로 나갔다가 반대 방향 경계 정류소로 재진입하는
 * 구간은 별도 run 으로 끊어 엉뚱한 시외 우회선이 생기지 않게 한다.
 */
function splitStopRuns(stops: BusStation[]): BusStation[][] {
  if (stops.length < 2) return [];
  const runs: BusStation[][] = [];
  let cur: BusStation[] = [stops[0]];

  for (let i = 1; i < stops.length; i++) {
    const a = stops[i - 1];
    const b = stops[i];
    const d = distM([a.lat, a.lng], [b.lat, b.lng]);
    // 완전히 동일한 좌표 중복 정류소는 스킵
    if (d < 4) continue;

    const inA = isInsideUiwang(a.lat, a.lng);
    const inB = isInsideUiwang(b.lat, b.lng);
    const midLat = (a.lat + b.lat) * 0.5;
    const midLng = (a.lng + b.lng) * 0.5;
    const inMid = isInsideUiwang(midLat, midLng);

    if (!inA && !inB && !inMid) {
      if (cur.length >= 2) runs.push(cur);
      cur = [b];
      continue;
    }
    cur.push(b);
  }
  if (cur.length >= 2) runs.push(cur);
  return runs;
}

interface OsrmRouteResp {
  code?: string;
  routes?: Array<{
    distance: number;
    geometry?: { type: string; coordinates: [number, number][] };
    legs?: Array<{ distance: number }>;
  }>;
}

async function fetchOsrm(
  coords: LatLng[],
  opts: { bearings?: Array<[number, number] | null>; continueStraight?: boolean } = {},
): Promise<OsrmRouteResp | null> {
  const coordStr = coords.map(([lat, lng]) => `${lng.toFixed(6)},${lat.toFixed(6)}`).join(";");
  const params = new URLSearchParams({
    overview: "full",
    geometries: "geojson",
    steps: "false",
  });
  if (opts.continueStraight) params.set("continue_straight", "true");
  if (opts.bearings) {
    params.set(
      "bearings",
      opts.bearings.map((b) => (b ? `${Math.round(b[0])},${Math.round(b[1])}` : "")).join(";"),
    );
  }
  const url = `${OSRM_BASE}/${coordStr}?${params.toString()}`;

  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 15_000);
      const res = await fetch(url, {
        signal: ctrl.signal,
        headers: { "User-Agent": "uiwanginside-bus-route-builder/1.0" },
      });
      clearTimeout(timer);
      if (res.status === 429 || res.status >= 500) {
        await sleep(600 * (attempt + 1));
        continue;
      }
      const json = (await res.json()) as OsrmRouteResp;
      if (json.code === "Ok" && json.routes?.[0]?.geometry?.coordinates?.length) {
        return json;
      }
      return null;
    } catch {
      await sleep(500 * (attempt + 1));
    }
  }
  return null;
}

function buildBearings(stops: BusStation[], toleranceDeg: number): Array<[number, number] | null> {
  return stops.map((s, i) => {
    const cur: LatLng = [s.lat, s.lng];
    const next = i + 1 < stops.length ? ([stops[i + 1].lat, stops[i + 1].lng] as LatLng) : null;
    const prev = i > 0 ? ([stops[i - 1].lat, stops[i - 1].lng] as LatLng) : null;
    if (next && distM(cur, next) >= 20) {
      return [bearingDeg(cur, next), toleranceDeg];
    }
    if (prev && distM(prev, cur) >= 20) {
      return [bearingDeg(prev, cur), toleranceDeg];
    }
    return null;
  });
}

/**
 * 단일 정류소 쌍 (a → b) 을 OSRM 으로 도로 매칭한다.
 * 일방·중앙분리 도로에서 반대 차선 스냅으로 거대한 U턴이 생기면 방향 힌트를 조정해 재시도한다.
 */
async function routePair(a: BusStation, b: BusStation): Promise<LatLng[] | null> {
  const pa: LatLng = [a.lat, a.lng];
  const pb: LatLng = [b.lat, b.lng];
  const direct = distM(pa, pb);
  const h = bearingDeg(pa, pb);

  // 1차: 진행 방위각 ±65° 힌트로 정방향 차선에 우선 스냅
  let best = await fetchOsrm([pa, pb], {
    bearings: [
      [h, 65],
      [h, 65],
    ],
    continueStraight: true,
  });

  // 실패하거나 비정상 U턴 우회(> max(1100m, direct*3.8))면 힌트 없이 재시도해 더 짧은 도로 채택
  const bestDist = best?.routes?.[0]?.distance ?? Infinity;
  if (!best || (direct < 900 && bestDist > Math.max(1_100, direct * 3.8))) {
    const alt = await fetchOsrm([pa, pb], { continueStraight: false });
    const altDist = alt?.routes?.[0]?.distance ?? Infinity;
    if (alt && altDist < bestDist) {
      best = alt;
    }
  }
  if (!best?.routes?.[0]?.geometry?.coordinates) return null;
  return best.routes[0].geometry.coordinates.map(([lng, lat]) => [lat, lng] as LatLng);
}

/**
 * 연속 정류소 run 을 OSRM 배치로 도로 선형화하고,
 * 비정상 우회(U턴 루프) 구간이 탐지된 leg 만 쌍별 재라우팅으로 정교 보정한다.
 */
async function routeRun(stops: BusStation[]): Promise<LatLng[][]> {
  const fullCoords: LatLng[] = [];

  for (let start = 0; start < stops.length - 1; start += BATCH_MAX_WAYPOINTS - 1) {
    const slice = stops.slice(start, Math.min(stops.length, start + BATCH_MAX_WAYPOINTS));
    if (slice.length < 2) break;
    const pts: LatLng[] = slice.map((s) => [s.lat, s.lng]);

    // 1차: 방위각 ±70° 힌트 + continue_straight=true 로 양방향 차선 혼동 방지
    let resp = await fetchOsrm(pts, {
      bearings: buildBearings(slice, 70),
      continueStraight: true,
    });
    if (!resp) {
      resp = await fetchOsrm(pts, { continueStraight: true });
    }
    if (!resp) {
      resp = await fetchOsrm(pts, { continueStraight: false });
    }

    // 배치 전체 중 U턴 이상치 leg 가 있는지 검사
    let hasBadLeg = false;
    const legs = resp?.routes?.[0]?.legs ?? [];
    if (legs.length === slice.length - 1) {
      for (let i = 0; i < legs.length; i++) {
        const direct = distM(pts[i], pts[i + 1]);
        const roadLen = legs[i].distance;
        if (direct < 800 && roadLen > Math.max(1_250, direct * 4.2)) {
          hasBadLeg = true;
          break;
        }
      }
    } else {
      hasBadLeg = true;
    }

    let chunkCoords: LatLng[] = [];
    if (!hasBadLeg && resp?.routes?.[0]?.geometry?.coordinates) {
      chunkCoords = resp.routes[0].geometry.coordinates.map(([lng, lat]) => [lat, lng] as LatLng);
    } else {
      // 이상치가 있는 배치는 정류소 쌍별로 깔끔하게 보정
      for (let i = 0; i < slice.length - 1; i++) {
        const pairCoords = await routePair(slice[i], slice[i + 1]);
        await sleep(90);
        if (pairCoords && pairCoords.length >= 2) {
          for (const p of pairCoords) {
            const last = chunkCoords[chunkCoords.length - 1];
            if (!last || distM(last, p) > 1.5) chunkCoords.push(p);
          }
        }
      }
    }

    for (const p of chunkCoords) {
      const last = fullCoords[fullCoords.length - 1];
      if (!last || distM(last, p) > 1.5) fullCoords.push(p);
    }
    await sleep(160);
  }

  return clipToUiwangMargin(fullCoords);
}

/** 의왕 경계 내부 + 1,200m 여유 구간만 남기고 불연속 지점은 별도 구간으로 분리한다 */
function clipToUiwangMargin(ordered: LatLng[]): LatLng[][] {
  if (ordered.length < 2) return [];
  const keepIdx = new Set<number>();
  ordered.forEach((p, i) => {
    if (isInsideUiwang(p[0], p[1])) keepIdx.add(i);
  });
  const near = new Set(keepIdx);
  for (const i of keepIdx) {
    for (let j = i - 1; j >= 0; j--) {
      if (flatMetres(ordered[i][0], ordered[i][1], ordered[j][0], ordered[j][1]) > MARGIN_M) break;
      near.add(j);
    }
    for (let j = i + 1; j < ordered.length; j++) {
      if (flatMetres(ordered[i][0], ordered[i][1], ordered[j][0], ordered[j][1]) > MARGIN_M) break;
      near.add(j);
    }
  }

  const segments: LatLng[][] = [];
  let cur: LatLng[] = [];
  let prevKept = -1;
  const flush = () => {
    if (cur.length >= 2) {
      const simp = simplifyDP(cur, SIMPLIFY_TOL_M);
      if (simp.length >= 2) segments.push(simp);
    }
    cur = [];
  };

  for (let i = 0; i < ordered.length; i++) {
    if (!near.has(i)) {
      flush();
      prevKept = -1;
      continue;
    }
    if (prevKept >= 0 && i !== prevKept + 1) {
      flush();
    }
    const p = ordered[i];
    const prev = cur[cur.length - 1];
    if (prev && flatMetres(prev[0], prev[1], p[0], p[1]) > 450) {
      flush();
    }
    cur.push(p);
    prevKept = i;
  }
  flush();
  return segments;
}

async function main() {
  const routesOut: Record<string, LatLng[][]> = {};
  let okCount = 0;
  let failCount = 0;
  let totalVertices = 0;

  // 동시성 3으로 예의 바르게 요청
  let cursor = 0;
  const concurrency = 3;

  async function worker() {
    while (cursor < UIWANG_BUS_ROUTES.length) {
      const idx = cursor++;
      const r = UIWANG_BUS_ROUTES[idx];
      const stops = r.seq
        .map((id) => UIWANG_STATIC_STATION_MAP.get(id))
        .filter((s): s is BusStation => Boolean(s));
      const runs = splitStopRuns(stops);
      const segs: LatLng[][] = [];
      for (const run of runs) {
        const parts = await routeRun(run);
        segs.push(...parts);
      }
      if (segs.length > 0) {
        routesOut[r.id] = segs;
        okCount++;
        const vCount = segs.reduce((s, c) => s + c.length, 0);
        totalVertices += vCount;
      } else {
        failCount++;
        console.warn(`[WARN] route ${r.name} (${r.id}) produced 0 segments`);
      }
      if ((okCount + failCount) % 15 === 0 || okCount + failCount === UIWANG_BUS_ROUTES.length) {
        console.log(
          `Progress: ${okCount + failCount}/${UIWANG_BUS_ROUTES.length} (ok=${okCount}, fail=${failCount}, vertices=${totalVertices})`,
        );
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));

  const payload = {
    v: 1,
    generatedAt: new Date().toISOString(),
    routeCount: okCount,
    routes: routesOut,
  };
  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, JSON.stringify(payload));
  const kb = (fs.statSync(OUT_FILE).size / 1024).toFixed(1);
  console.log(`Done! Saved ${OUT_FILE} (${kb} KB, ${okCount}/${UIWANG_BUS_ROUTES.length} routes, ${totalVertices} vertices)`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
