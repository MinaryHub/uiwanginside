import {
  timedFetch,
  parseDataGoKr,
  retryTransient,
  normalizeServiceKey,
  asArray,
} from "./fetcher";
import { fetchWithSharedCache } from "./sharedCache";
import { fetchStationIndex, UIWANG_STATIC_STATION_MAP } from "./busStations";
import { UIWANG_BUS_ROUTES } from "@/lib/uiwangTransitData";
import type { BusPosition } from "./types";

/**
 * 경기버스(GBIS) 실시간 위치.
 *
 * TAGO 와의 차이
 * - GBIS 는 GPS 좌표를 주지 않는다. stationId 와 정류소 순번만 준다.
 *   의왕 경계 내·인접 496개 정류소 좌표 카탈로그로 즉시 변환하므로
 *   GG_DATA_KEY 없이도 의왕 시내 모든 버스(마을·시내·광역·공항) 위치를 구한다.
 * - 혼잡도·저상·남은좌석을 함께 주고, 정류소 순번으로 주행 방위각도 계산한다.
 */

const GBIS_LOCATION =
  "https://apis.data.go.kr/6410000/buslocationservice/v2/getBusLocationListv2";

const ROUTE_SEQ_MAP = new Map<string, readonly string[]>(
  UIWANG_BUS_ROUTES.map((r) => [r.id, r.seq]),
);

function bearingDeg(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const cosLat = Math.cos(((lat1 + lat2) * 0.5 * Math.PI) / 180);
  const dx = (lng2 - lng1) * cosLat;
  const dy = lat2 - lat1;
  if (dx * dx + dy * dy < 1e-12) return 0;
  return ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
}

interface StopProgression {
  heading: number | null;
  nextLat: number | null;
  nextLng: number | null;
  stopGapM: number | null;
}

function resolveStopProgression(
  routeId: string,
  stationId: string,
  stationIndex: ReadonlyMap<string, { lat: number; lng: number }>,
  stationSeq?: number | null,
): StopProgression {
  const empty: StopProgression = {
    heading: null,
    nextLat: null,
    nextLng: null,
    stopGapM: null,
  };
  const seq = ROUTE_SEQ_MAP.get(routeId);
  if (!seq || seq.length < 2) return empty;
  const matches: number[] = [];
  for (let i = 0; i < seq.length; i++) {
    if (seq[i] === stationId) matches.push(i);
  }
  if (matches.length === 0) return empty;
  let idx = matches[0];
  if (matches.length > 1 && stationSeq != null && stationSeq > 0) {
    // 왕복·순환 노선에서 같은 정류소를 두 번 지나는 경우 stationSeq(순번)가 후반부이면 뒤쪽 출현을 선택
    let bestDelta = Infinity;
    for (const m of matches) {
      const d = Math.abs(m + 1 - stationSeq);
      if (d < bestDelta) {
        bestDelta = d;
        idx = m;
      }
    }
  }
  const cur = stationIndex.get(stationId) ?? UIWANG_STATIC_STATION_MAP.get(stationId);
  if (!cur) return empty;
  const approxM = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) =>
    Math.hypot((a.lat - b.lat) * 111_000, (a.lng - b.lng) * 88_000);
  const nextId = idx + 1 < seq.length ? seq[idx + 1] : null;
  const prevId = idx > 0 ? seq[idx - 1] : null;
  const next = nextId ? (stationIndex.get(nextId) ?? UIWANG_STATIC_STATION_MAP.get(nextId)) : null;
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
  const prev = prevId ? (stationIndex.get(prevId) ?? UIWANG_STATIC_STATION_MAP.get(prevId)) : null;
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
  return empty;
}

interface RawLoc {
  plateNo?: string;
  stationId?: number | string;
  stationSeq?: number | string;
  crowded?: number | string;
  lowPlate?: number | string;
  remainSeatCnt?: number | string;
  stateCd?: number | string;
}

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export interface GbisLocationResult {
  positions: BusPosition[];
  /** 운행 중이지만 좌표를 못 구한 대수 (의왕·인접 권역 외 구간) */
  unresolved: number;
  /** 전체 노선에서 현재 운행 중인 총 대수 (빈 노선 쿨다운 판별용) */
  totalRaw?: number;
  /** 상류 GBIS 에서 실제 응답을 수신한 시각 (Unix ms) */
  observedAt: number;
}

export async function fetchGbisPositions(
  serviceKey: string,
  ggKey: string | undefined,
  routeId: string,
  opts?: { uiwangOnlyMap?: boolean; ttlMs?: number },
): Promise<GbisLocationResult> {
  const useStaticOnly = !!opts?.uiwangOnlyMap;
  const cached = await fetchWithSharedCache<GbisLocationResult>({
    key: useStaticOnly ? `gbis:pos:u:${routeId}` : `gbis:pos:${routeId}`,
    ttlMs: opts?.ttlMs ?? 15_000,
    staleMaxMs: 10 * 60_000,
    failCooldownMs: 18_000,
    providerCooldownMs: 25_000,
    provider: "gbis-bus",
    // 전체 통합 스냅샷(uiwang:fleet:all:v2)이 이미 Neon L2 1건으로 저장되므로 노선별 107회 DB 왕복을 생략
    useDb: !useStaticOnly,
    fetcher: async () => {
      const url = `${GBIS_LOCATION}?serviceKey=${normalizeServiceKey(serviceKey)}&routeId=${routeId}&format=json`;
      const [json, stationIndex] = await Promise.all([
        retryTransient(async () => {
          const res = await timedFetch(url, {}, 6_500);
          return parseDataGoKr(await res.text()) as {
            response?: {
              msgHeader?: { resultCode?: number };
              msgBody?: { busLocationList?: RawLoc | RawLoc[] };
            };
          };
        }, "gbis:positions"),
        useStaticOnly ? Promise.resolve(UIWANG_STATIC_STATION_MAP) : fetchStationIndex(ggKey),
      ]);

      const observedAt = Date.now();
      const code = json?.response?.msgHeader?.resultCode;
      // 0 정상, 4 데이터 없음(운행 종료 등)
      if (code != null && Number(code) !== 0 && Number(code) !== 4) {
        throw new Error(`GBIS resultCode ${code}`);
      }

      const rawList = asArray<RawLoc>(json?.response?.msgBody?.busLocationList);
      const positions: BusPosition[] = [];
      let unresolved = 0;

      for (const b of rawList) {
        const sid = String(b.stationId ?? "");
        const st = stationIndex.get(sid);
        if (!st) {
          unresolved++;
          continue;
        }
        const seats = num(b.remainSeatCnt);
        const crowd = num(b.crowded);
        const stationSeq = num(b.stationSeq);
        const prog = resolveStopProgression(routeId, sid, stationIndex, stationSeq);
        positions.push({
          vehicleNo: String(b.plateNo ?? ""),
          nodeName: st.name,
          nodeOrder: stationSeq,
          lat: st.lat,
          lng: st.lng,
          heading: prog.heading,
          stateCd: num(b.stateCd),
          nextLat: prog.nextLat,
          nextLng: prog.nextLng,
          stopGapM: prog.stopGapM,
          crowded: crowd === null || crowd <= 0 ? null : crowd,
          remainSeats: seats === null || seats < 0 ? null : seats,
          lowPlate: Number(b.lowPlate) === 1,
        });
      }

      positions.sort((a, b) => (a.nodeOrder ?? 0) - (b.nodeOrder ?? 0));
      return { value: { positions, unresolved, totalRaw: rawList.length, observedAt } };
    },
  });
  return cached.value;
}
