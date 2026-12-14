import type { BusPosition } from "./types";
import {
  timedFetch,
  parseDataGoKr,
  retryTransient,
  normalizeServiceKey,
  asArray,
  mapWithConcurrency,
} from "./fetcher";
import { fetchWithSharedCache } from "./sharedCache";
import { UIWANG_STATIC_STATION_MAP } from "./busStations";
import { UIWANG_BUS_ROUTES } from "@/lib/uiwangTransitData";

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

function normStopName(name: string): string {
  return name.replace(/[\s.·\-()]/g, "");
}

function estimateTagoProgression(
  routeId: string,
  lat: number,
  lng: number,
  nodeName?: string,
  nodeOrder?: number | null,
) {
  const seq = ROUTE_SEQ_MAP.get(routeId);
  if (!seq || seq.length < 2) return null;
  const wantName = nodeName ? normStopName(nodeName) : "";
  let bestIdx = -1;
  let bestScore = Infinity;
  for (let i = 0; i < seq.length; i++) {
    const st = UIWANG_STATIC_STATION_MAP.get(seq[i]);
    if (!st) continue;
    const d = Math.hypot((lat - st.lat) * 111_000, (lng - st.lng) * 88_000);
    if (d > 160) continue;
    let score = d;
    if (wantName) {
      const candName = normStopName(st.name);
      if (candName === wantName) score -= 45;
      else if (candName.includes(wantName) || wantName.includes(candName)) score -= 20;
    }
    if (nodeOrder != null && nodeOrder > 0) {
      score += Math.min(30, Math.abs(i + 1 - nodeOrder) * 0.4);
    }
    if (score < bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  if (bestIdx < 0) return null;
  const cur = UIWANG_STATIC_STATION_MAP.get(seq[bestIdx]);
  if (!cur) return null;
  const next = bestIdx + 1 < seq.length ? UIWANG_STATIC_STATION_MAP.get(seq[bestIdx + 1]) : null;
  if (next) {
    const d = Math.hypot((cur.lat - next.lat) * 111_000, (cur.lng - next.lng) * 88_000);
    if (d >= 15 && d <= 2500) {
      return {
        heading: Math.round(bearingDeg(cur.lat, cur.lng, next.lat, next.lng)),
        nextLat: next.lat,
        nextLng: next.lng,
        stopGapM: Math.round(d),
      };
    }
  }
  const prev = bestIdx > 0 ? UIWANG_STATIC_STATION_MAP.get(seq[bestIdx - 1]) : null;
  if (prev) {
    const d = Math.hypot((prev.lat - cur.lat) * 111_000, (prev.lng - cur.lng) * 88_000);
    if (d >= 15 && d <= 2500) {
      return {
        heading: Math.round(bearingDeg(prev.lat, prev.lng, cur.lat, cur.lng)),
        nextLat: null,
        nextLng: null,
        stopGapM: null,
      };
    }
  }
  return null;
}

/**
 * TAGO(국가대중교통정보센터) 버스 위치정보.
 * 문서: 공공데이터 오픈API 활용가이드 — BusLcInfoInqireService v1.0
 */

const TAGO = "https://apis.data.go.kr/1613000";

/** 의왕과 의왕을 지나는 버스의 소속 도시들 */
const CITIES: Record<number, string> = {
  31170: "의왕시",
  31040: "안양시",
  31160: "군포시",
  31010: "수원시",
  31110: "과천시",
  31020: "성남시",
};

/**
 * GBIS 노선ID 앞 3자리 → TAGO 도시코드 즉시 매핑.
 * 콜드 스타트 시 6개 도시 노선 색인을 순차 조회(최대 20초+ 지연)하지 않고
 * 즉시 위치 API 를 호출할 수 있게 한다.
 */
const PREFIX_CITY: Record<string, number> = {
  "226": 31170, // 의왕시
  "208": 31040, // 안양시
  "216": 31040, // 안양시(광역/시외)
  "225": 31160, // 군포시
  "200": 31010, // 수원시
  "233": 31010, // 수원시(화성·수원권)
  "234": 31010, // 경기 광역
  "220": 31110, // 과천시
  "204": 31020, // 성남시
  "228": 31020, // 성남시
};

interface RawRoute {
  routeid?: string;
  routeno?: string | number;
}

interface RawPos {
  vehicleno?: string;
  nodenm?: string;
  nodeord?: number | string;
  gpslati?: number | string;
  gpslong?: number | string;
}

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** GBIS 노선ID → TAGO 도시코드. L2 Neon 캐시에 저장해 콜드 스타트 재호출을 막는다. */
async function buildRouteCityIndex(key: string): Promise<Record<string, number>> {
  const cached = await fetchWithSharedCache<Record<string, number>>({
    key: "tago:route-city-idx:v1",
    ttlMs: 24 * 3600_000,
    staleMaxMs: 7 * 24 * 3600_000,
    failCooldownMs: 90_000,
    provider: "tago-index",
    fetcher: async () => {
      const encodedKey = normalizeServiceKey(key);
      const index: Record<string, number> = {};
      let count = 0;
      let failed = 0;
      await mapWithConcurrency(Object.keys(CITIES), 2, async (code) => {
        try {
          const url =
            `${TAGO}/BusRouteInfoInqireService/getRouteNoList` +
            `?serviceKey=${encodedKey}&cityCode=${code}&_type=json&numOfRows=1000&pageNo=1`;
          const json = await retryTransient(async () => {
            const res = await timedFetch(url, {}, 7_000);
            return parseDataGoKr(await res.text()) as {
              response?: { body?: { items?: { item?: RawRoute | RawRoute[] } } };
            };
          }, `tago:index:${code}`);
          for (const r of asArray<RawRoute>(json?.response?.body?.items?.item)) {
            const id = String(r.routeid ?? "");
            if (id.startsWith("GGB")) {
              index[id.slice(3)] = Number(code);
              count++;
            }
          }
        } catch (e) {
          failed++;
          console.error("[tago:index]", code, e);
        }
      });
      if (count === 0) throw new Error("노선 색인을 만들지 못했습니다");
      return { value: index, customTtlMs: failed > 0 ? 15 * 60_000 : undefined };
    },
  });
  return cached.value;
}

export interface BusPositionResult {
  positions: BusPosition[];
  /** 조회에 쓴 도시 */
  cityName: string;
  /** 상류 TAGO 에서 실제 응답을 수신한 시각 (Unix ms) */
  observedAt: number;
}

/**
 * GBIS 노선ID 로 현재 운행 중인 버스 위치를 조회한다.
 * 앞 3자리로 소속 도시를 즉시 판별하고, 예외 노선만 전체 색인을 조회한다.
 * 색인에도 없으면(서울 노선 등) null 을 돌려 호출부가 안내하게 한다.
 */
export async function fetchBusPositions(
  key: string,
  gbisRouteId: string,
  opts?: { useDb?: boolean; ttlMs?: number },
): Promise<BusPositionResult | null> {
  let cityCode: number | undefined = PREFIX_CITY[gbisRouteId.slice(0, 3)];
  if (!cityCode) {
    const index = await buildRouteCityIndex(key);
    cityCode = index[gbisRouteId];
  }
  if (!cityCode) return null;

  const cached = await fetchWithSharedCache<BusPositionResult>({
    key: `tago:pos:${gbisRouteId}`,
    ttlMs: opts?.ttlMs ?? 18_000,
    staleMaxMs: 3 * 60_000,
    failCooldownMs: 15_000,
    providerCooldownMs: 25_000,
    provider: "tago-bus",
    useDb: opts?.useDb ?? true,
    fetcher: async () => {
      const url =
        `${TAGO}/BusLcInfoInqireService/getRouteAcctoBusLcList` +
        `?serviceKey=${normalizeServiceKey(key)}&cityCode=${cityCode}&routeId=GGB${gbisRouteId}` +
        `&_type=json&numOfRows=100&pageNo=1`;
      const json = await retryTransient(async () => {
        const res = await timedFetch(url, {}, 6_500);
        return parseDataGoKr(await res.text()) as {
          response?: { body?: { items?: { item?: RawPos | RawPos[] } } };
        };
      }, "tago:positions");

      const observedAt = Date.now();
      const positions: BusPosition[] = [];
      for (const p of asArray<RawPos>(json?.response?.body?.items?.item)) {
        const lat = num(p.gpslati);
        const lng = num(p.gpslong);
        if (lat === null || lng === null) continue;
        const nodeName = String(p.nodenm ?? "");
        const nodeOrder = num(p.nodeord);
        const prog = estimateTagoProgression(gbisRouteId, lat, lng, nodeName, nodeOrder);
        positions.push({
          vehicleNo: String(p.vehicleno ?? ""),
          nodeName,
          nodeOrder,
          lat,
          lng,
          heading: prog?.heading ?? null,
          nextLat: prog?.nextLat ?? null,
          nextLng: prog?.nextLng ?? null,
          stopGapM: prog?.stopGapM ?? null,
        });
      }
      return {
        value: {
          positions,
          cityName: CITIES[cityCode] ?? String(cityCode),
          observedAt,
        },
      };
    },
  });
  return cached.value;
}
