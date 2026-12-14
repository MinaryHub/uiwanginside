import {
  asArray,
  isDailyQuotaError,
  mapWithConcurrency,
  normalizeServiceKey,
  parseDataGoKr,
  timedFetch,
} from "./fetcher";
import { isInsideUiwang } from "./geo";
import {
  UIWANG_BORDER_STATIONS,
  UIWANG_BUS_ROUTES,
  UIWANG_BUS_STOPS,
  type UiwangBusRouteMeta,
} from "./uiwangTransitData";
import type { BusFleetPayload, BusPosition, BusPositionsPayload } from "./types";

function bearingDeg(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const rad = Math.PI / 180;
  const dLng = (lng2 - lng1) * rad;
  const f1 = lat1 * rad;
  const f2 = lat2 * rad;
  const y = Math.sin(dLng) * Math.cos(f2);
  const x = Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dLng);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

const GBIS_ARRIVAL_URL =
  "https://apis.data.go.kr/6410000/busarrivalservice/v2/getBusArrivalListv2";

interface RawArrivalItem {
  routeId?: number | string;
  routeName?: number | string;
  staOrder?: number | string;
  plateNo1?: string;
  plateNo2?: string;
  locationNo1?: number | string;
  locationNo2?: number | string;
  stationNm1?: string;
  stationNm2?: string;
  lowPlate1?: number | string;
  lowPlate2?: number | string;
  remainSeatCnt1?: number | string;
  remainSeatCnt2?: number | string;
  crowded1?: number | string;
  crowded2?: number | string;
  stateCd1?: number | string;
  stateCd2?: number | string;
}

interface StopCoord {
  name: string;
  lat: number;
  lng: number;
}

const ROUTE_MAP: ReadonlyMap<string, UiwangBusRouteMeta> = new Map(
  UIWANG_BUS_ROUTES.map((r) => [r.id, r]),
);

const STOP_MAP: ReadonlyMap<string, StopCoord> = (() => {
  const m = new Map<string, StopCoord>();
  for (const s of UIWANG_BUS_STOPS) {
    m.set(s.stationId, { name: s.name, lat: s.lat, lng: s.lng });
  }
  for (const [sid, [lat, lng, name]] of Object.entries(UIWANG_BORDER_STATIONS)) {
    if (!m.has(sid)) m.set(sid, { name, lat, lng });
  }
  return m;
})();

const UIWANG_STOP_SET = new Set(UIWANG_BUS_STOPS.map((s) => s.stationId));

function normStopName(s: string): string {
  return s.replace(/[\s.·()\[\]\-]/g, "").toLowerCase();
}

function namesMatch(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.length >= 3 && b.length >= 3) {
    return a.includes(b) || b.includes(a);
  }
  return false;
}

function numOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * 의왕시 전 노선(시내·마을·광역·공항 107개) 양방향을 최소 호출로 커버하는
 * 탐욕적(greedy set-cover) 허브 정류소 목록(18곳).
 *
 * 고속도로 가상 `(경유)` 노드보다 실제 승객 승하차 정류소(의왕톨게이트·의왕청계영업소·
 * 고천의왕시청·의왕역·포일어울림센터 등)를 우선 선택해 도착정보 응답 성공률을 극대화한다.
 */
const HUB_STATION_IDS: readonly string[] = (() => {
  const stopToDirs = new Map<string, Set<string>>();

  for (const r of UIWANG_BUS_ROUTES) {
    const n = r.seq.length;
    if (!n) continue;
    const mid = Math.ceil(n / 2);
    const halves = [
      { key: `${r.id}:0`, slice: r.seq.slice(Math.floor(mid * 0.45), mid) },
      ...(n > 4
        ? [{ key: `${r.id}:1`, slice: r.seq.slice(mid + Math.floor((n - mid) * 0.45), n) }]
        : []),
    ];

    for (const h of halves) {
      const insideAll = h.slice.filter((sid) => UIWANG_STOP_SET.has(sid));
      if (!insideAll.length) continue;
      // 실제 정류소(비경유)가 있으면 우선 후보로 등록
      const passengerStops = insideAll.filter((sid) => {
        const nm = STOP_MAP.get(sid)?.name ?? "";
        return !nm.includes("(경유)");
      });
      const candidates = passengerStops.length > 0 ? passengerStops : insideAll;
      for (const sid of candidates) {
        let set = stopToDirs.get(sid);
        if (!set) {
          set = new Set();
          stopToDirs.set(sid, set);
        }
        set.add(h.key);
      }
    }
  }

  const covered = new Set<string>();
  const hubs: string[] = [];
  const MAX_HUBS = 18;
  while (hubs.length < MAX_HUBS) {
    let bestSid = "";
    let bestGain = 0;
    for (const [sid, dirs] of stopToDirs) {
      let gain = 0;
      for (const d of dirs) {
        if (!covered.has(d)) gain++;
      }
      if (gain > bestGain) {
        bestGain = gain;
        bestSid = sid;
      }
    }
    if (!bestSid || bestGain === 0) break;
    for (const d of stopToDirs.get(bestSid)!) covered.add(d);
    hubs.push(bestSid);
  }
  return hubs;
})();

function estimateProgressionByIndex(route: UiwangBusRouteMeta, idx: number) {
  const cur = STOP_MAP.get(route.seq[idx]);
  if (!cur) return { heading: null, nextLat: null, nextLng: null, stopGapM: null };
  const approxM = (a: StopCoord, b: StopCoord) =>
    Math.hypot((a.lat - b.lat) * 111_000, (a.lng - b.lng) * 88_000);

  if (idx + 1 < route.seq.length) {
    const next = STOP_MAP.get(route.seq[idx + 1]);
    if (next) {
      const d = approxM(cur, next);
      if (d >= 15 && d <= 2500) {
        return {
          heading: Math.round(bearingDeg(cur.lat, cur.lng, next.lat, next.lng)),
          nextLat: next.lat,
          nextLng: next.lng,
          stopGapM: Math.round(d),
        };
      }
    }
  }
  if (idx > 0) {
    const prev = STOP_MAP.get(route.seq[idx - 1]);
    if (prev) {
      const d = approxM(prev, cur);
      if (d >= 15 && d <= 2500) {
        return {
          heading: Math.round(bearingDeg(prev.lat, prev.lng, cur.lat, cur.lng)),
          nextLat: null,
          nextLng: null,
          stopGapM: null,
        };
      }
    }
  }
  return { heading: null, nextLat: null, nextLng: null, stopGapM: null };
}

interface ReconstructedBus {
  route: UiwangBusRouteMeta;
  pos: BusPosition;
  locNo: number;
}

function ingestArrivalItems(
  hubStationId: string,
  items: RawArrivalItem[],
  seen: Map<string, ReconstructedBus>,
  onlyRouteId?: string,
) {
  for (const it of items) {
    const routeId = String(it.routeId ?? "").trim();
    if (!routeId || (onlyRouteId && routeId !== onlyRouteId)) continue;
    const route = ROUTE_MAP.get(routeId);
    if (!route || route.seq.length === 0) continue;

    const hubIndices: number[] = [];
    for (let i = 0; i < route.seq.length; i++) {
      if (route.seq[i] === hubStationId) hubIndices.push(i);
    }
    if (hubIndices.length === 0) continue;

    const staOrder = numOrNull(it.staOrder);

    for (const slot of [1, 2] as const) {
      const plateNo = String(slot === 1 ? (it.plateNo1 ?? "") : (it.plateNo2 ?? "")).trim();
      const locNo = numOrNull(slot === 1 ? it.locationNo1 : it.locationNo2);
      const apiStationNm = String(
        slot === 1 ? (it.stationNm1 ?? "") : (it.stationNm2 ?? ""),
      ).trim();
      const apiNmNorm = normStopName(apiStationNm);

      if (!plateNo || locNo === null || locNo < 0) continue;

      // 1) hubIdx - locNo 정밀 매칭 (+ stationNm 교차 검증)
      let matchedIdx = -1;
      for (const hIdx of hubIndices) {
        const idx = hIdx - locNo;
        if (idx >= 0 && idx < route.seq.length) {
          const st = STOP_MAP.get(route.seq[idx]);
          if (st && (!apiNmNorm || namesMatch(normStopName(st.name), apiNmNorm))) {
            matchedIdx = idx;
            break;
          }
        }
      }

      // 2) route.seq 에 관외 정류소가 생략되어 인덱스가 약간 어긋난 경우 stationNm 으로 직전 구간 탐색
      if (matchedIdx < 0 && apiNmNorm) {
        let bestDist = Infinity;
        for (const hIdx of hubIndices) {
          const lo = Math.max(0, hIdx - Math.max(locNo + 6, 16));
          for (let i = lo; i <= hIdx; i++) {
            const st = STOP_MAP.get(route.seq[i]);
            if (!st) continue;
            if (namesMatch(normStopName(st.name), apiNmNorm)) {
              const dist = Math.abs(hIdx - i - locNo);
              if (dist < bestDist) {
                bestDist = dist;
                matchedIdx = i;
              }
            }
          }
        }
        // stationNm 이 의왕 정류소 시퀀스에 전혀 없으면 관외 주행 차량이므로 제외
        if (matchedIdx < 0) continue;
      } else if (matchedIdx < 0) {
        // stationNm 이 비어 있는 경우 근거리(4정거장 이내)만 허용
        if (locNo <= 4 && hubIndices[0] - locNo >= 0) {
          matchedIdx = hubIndices[0] - locNo;
        } else {
          continue;
        }
      }

      const st = STOP_MAP.get(route.seq[matchedIdx]);
      if (!st || !isInsideUiwang(st.lat, st.lng)) continue;

      const prog = estimateProgressionByIndex(route, matchedIdx);
      const lowRaw = numOrNull(slot === 1 ? it.lowPlate1 : it.lowPlate2);
      const remainRaw = numOrNull(slot === 1 ? it.remainSeatCnt1 : it.remainSeatCnt2);
      const crowdedRaw = numOrNull(slot === 1 ? it.crowded1 : it.crowded2);
      const stateRaw = numOrNull(slot === 1 ? it.stateCd1 : it.stateCd2);

      const pos: BusPosition = {
        vehicleNo: plateNo,
        nodeName: st.name,
        nodeOrder: staOrder !== null && staOrder > locNo ? staOrder - locNo : matchedIdx + 1,
        lat: st.lat,
        lng: st.lng,
        heading: prog.heading,
        stateCd: stateRaw,
        nextLat: prog.nextLat,
        nextLng: prog.nextLng,
        stopGapM: prog.stopGapM,
        crowded: crowdedRaw && crowdedRaw > 0 ? crowdedRaw : null,
        remainSeats: remainRaw !== null && remainRaw >= 0 ? remainRaw : null,
        lowPlate: lowRaw === 1,
      };

      const dedupeKey = `${routeId}:${plateNo}`;
      const prev = seen.get(dedupeKey);
      // 허브 정류소와 더 가까운 관측값(locNo 가 작은 쪽)을 우선 채택해 위치 정밀도를 높인다
      if (!prev || locNo < prev.locNo) {
        seen.set(dedupeKey, { route, pos, locNo });
      }
    }
  }
}

async function fetchStopArrivals(
  dataKey: string,
  stationId: string,
): Promise<{ items: RawArrivalItem[]; quotaExceeded: boolean }> {
  const url =
    `${GBIS_ARRIVAL_URL}?serviceKey=${normalizeServiceKey(dataKey)}` +
    `&stationId=${encodeURIComponent(stationId)}&format=json`;
  try {
    const res = await timedFetch(url, {}, 5_000);
    const json = parseDataGoKr(await res.text()) as {
      response?: {
        msgHeader?: { resultCode?: number | string; resultMessage?: string };
        msgBody?: { busArrivalList?: RawArrivalItem | RawArrivalItem[] };
      };
    };
    const code = Number(json?.response?.msgHeader?.resultCode ?? 0);
    if (code === 4) return { items: [], quotaExceeded: false }; // 도착 예정 없음
    if (code === 22) return { items: [], quotaExceeded: true };
    const items = asArray<RawArrivalItem>(json?.response?.msgBody?.busArrivalList);
    return { items, quotaExceeded: false };
  } catch (e) {
    if (isDailyQuotaError(e)) {
      return { items: [], quotaExceeded: true };
    }
    return { items: [], quotaExceeded: false };
  }
}

export interface ArrivalFleetResult {
  payload: BusFleetPayload;
  activeIds: string[];
  quotaExceeded: boolean;
}

/**
 * GBIS 위치 API(`buslocationservice/v2`)와 TAGO(`BusLcInfoInqireService`)가 모두
 * 일일 한도(code 22) 또는 장애일 때, 별도 할당량을 쓰는 `busarrivalservice/v2`로
 * 의왕 주요 허브 정류소 18곳만 조회해 의왕 전역 실시간 버스를 복원한다.
 */
export async function fetchFleetViaGbisArrivals(
  dataKey: string,
): Promise<ArrivalFleetResult> {
  const seen = new Map<string, ReconstructedBus>();
  let quotaExceeded = false;

  await mapWithConcurrency(HUB_STATION_IDS, 5, async (hub) => {
    if (quotaExceeded) return;
    const res = await fetchStopArrivals(dataKey, hub);
    if (res.quotaExceeded) {
      quotaExceeded = true;
      return;
    }
    if (res.items.length > 0) {
      ingestArrivalItems(hub, res.items, seen);
    }
  });

  const observedAt = Date.now();
  const updatedAt = new Date(observedAt).toISOString();
  const grouped = new Map<string, { route: UiwangBusRouteMeta; positions: BusPosition[] }>();

  for (const entry of seen.values()) {
    let bucket = grouped.get(entry.route.id);
    if (!bucket) {
      bucket = { route: entry.route, positions: [] };
      grouped.set(entry.route.id, bucket);
    }
    bucket.positions.push(entry.pos);
  }

  const routes: BusPositionsPayload[] = [];
  let totalBuses = 0;
  const activeIds: string[] = [];

  for (const { route, positions } of grouped.values()) {
    if (positions.length === 0) continue;
    totalBuses += positions.length;
    activeIds.push(route.id);
    routes.push({
      routeId: route.id,
      routeName: route.name,
      category: route.category,
      positions,
      cityName: "",
      source: "gbis",
      unresolved: 0,
      observedAt,
      updatedAt,
    });
  }

  routes.sort((a, b) => a.routeName.localeCompare(b.routeName, "ko", { numeric: true }));

  return {
    payload: {
      routes,
      totalRoutes: UIWANG_BUS_ROUTES.length,
      totalBuses,
      observedAt,
      updatedAt,
    },
    activeIds,
    quotaExceeded,
  };
}

/** 단일 노선 조회 폴백: 해당 노선의 의왕 내 대표 정류소 최대 3곳에서 실시간 버스를 복원한다 */
export async function fetchSingleRouteViaGbisArrivals(
  dataKey: string,
  routeId: string,
): Promise<{ positions: BusPosition[]; observedAt: number; quotaExceeded: boolean } | null> {
  const route = ROUTE_MAP.get(routeId);
  if (!route || route.seq.length === 0) return null;

  const inside = route.seq.filter((sid) => UIWANG_STOP_SET.has(sid));
  if (inside.length === 0) return null;

  // 전반부 말단·후반부 말단·중앙 대표 정류소 최대 3곳 선택
  const picks = new Set<string>();
  const nonWay = inside.filter((sid) => !(STOP_MAP.get(sid)?.name ?? "").includes("(경유)"));
  const pool = nonWay.length > 0 ? nonWay : inside;
  if (pool.length <= 3) {
    pool.forEach((s) => picks.add(s));
  } else {
    picks.add(pool[Math.floor(pool.length * 0.45)]);
    picks.add(pool[Math.floor(pool.length * 0.78)]);
    picks.add(pool[pool.length - 1]);
  }

  const seen = new Map<string, ReconstructedBus>();
  let quotaExceeded = false;
  await mapWithConcurrency([...picks], 3, async (sid) => {
    if (quotaExceeded) return;
    const res = await fetchStopArrivals(dataKey, sid);
    if (res.quotaExceeded) {
      quotaExceeded = true;
      return;
    }
    if (res.items.length > 0) {
      ingestArrivalItems(sid, res.items, seen, routeId);
    }
  });

  const positions = [...seen.values()].map((e) => e.pos);
  return {
    positions,
    observedAt: Date.now(),
    quotaExceeded,
  };
}
