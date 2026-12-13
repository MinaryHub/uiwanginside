import type { BusPosition } from "./types";
import {
  timedFetch,
  parseDataGoKr,
  retryTransient,
  normalizeServiceKey,
  asArray,
} from "./fetcher";
import { fetchWithSharedCache } from "./sharedCache";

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
    provider: "data.go.kr",
    fetcher: async () => {
      const encodedKey = normalizeServiceKey(key);
      const index: Record<string, number> = {};
      let count = 0;
      let failed = 0;
      for (const code of Object.keys(CITIES)) {
        try {
          const url =
            `${TAGO}/BusRouteInfoInqireService/getRouteNoList` +
            `?serviceKey=${encodedKey}&cityCode=${code}&_type=json&numOfRows=1000&pageNo=1`;
          const json = await retryTransient(async () => {
            const res = await timedFetch(url, {}, 12_000);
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
      }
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
}

/**
 * GBIS 노선ID 로 현재 운행 중인 버스 위치를 조회한다.
 * 색인에 없으면(서울 노선 등) null 을 돌려 호출부가 안내하게 한다.
 */
export async function fetchBusPositions(
  key: string,
  gbisRouteId: string,
): Promise<BusPositionResult | null> {
  const index = await buildRouteCityIndex(key);
  const cityCode = index[gbisRouteId];
  if (!cityCode) return null;

  const cached = await fetchWithSharedCache<BusPositionResult>({
    key: `tago:pos:${gbisRouteId}`,
    ttlMs: 18_000,
    staleMaxMs: 3 * 60_000,
    failCooldownMs: 25_000,
    provider: "data.go.kr",
    fetcher: async () => {
      const url =
        `${TAGO}/BusLcInfoInqireService/getRouteAcctoBusLcList` +
        `?serviceKey=${normalizeServiceKey(key)}&cityCode=${cityCode}&routeId=GGB${gbisRouteId}` +
        `&_type=json&numOfRows=100&pageNo=1`;
      const json = await retryTransient(async () => {
        const res = await timedFetch(url, {}, 12_000);
        return parseDataGoKr(await res.text()) as {
          response?: { body?: { items?: { item?: RawPos | RawPos[] } } };
        };
      }, "tago:positions");

      const positions: BusPosition[] = [];
      for (const p of asArray<RawPos>(json?.response?.body?.items?.item)) {
        const lat = num(p.gpslati);
        const lng = num(p.gpslong);
        if (lat === null || lng === null) continue;
        positions.push({
          vehicleNo: String(p.vehicleno ?? ""),
          nodeName: String(p.nodenm ?? ""),
          nodeOrder: num(p.nodeord),
          lat,
          lng,
        });
      }
      return {
        value: {
          positions,
          cityName: CITIES[cityCode] ?? String(cityCode),
        },
      };
    },
  });
  return cached.value;
}
