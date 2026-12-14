import { isInsideUiwang } from "./geo";
import { peekSharedCacheMany } from "./sharedCache";
import { UIWANG_BUS_STOPS } from "./uiwangTransitData";
import type {
  ApiEnvelope,
  BusFleetPayload,
  BusStop,
  SubwayPayload,
} from "./types";

export interface BusStopsPayload {
  stops: BusStop[];
  total: number;
  updatedAt: string;
}

export interface InitialTransitData {
  busStops: ApiEnvelope<BusStopsPayload>;
  busFleet?: ApiEnvelope<BusFleetPayload>;
  subway?: ApiEnvelope<SubwayPayload>;
}

const STATIC_STOPS: BusStop[] = UIWANG_BUS_STOPS.filter((s) =>
  isInsideUiwang(s.lat, s.lng),
).map((s) => ({
  stationId: s.stationId,
  mobileNo: s.ars,
  name: s.name,
  lat: s.lat,
  lng: s.lng,
  distance: null,
  routes: s.routes,
}));

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), ms);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch(() => {
        clearTimeout(timer);
        resolve(null);
      });
  });
}

/**
 * 첫 화면 SSR 단계에서 대중교통 초기 스냅샷을 단일 SQL 1회(~50ms)로 즉시 주입한다.
 *
 * - 422개 의왕 정류소는 정적 카탈로그에서 0ms 즉시 공급
 * - 실시간 버스·1호선 전동차는 DDL 선행 없는 단일 SELECT(최대 750ms 가드)로 가져와
 *   새로고침(F5) 직후 첫 프레임부터 버스와 열차가 즉시 표시되게 한다.
 */
export async function getInitialTransit(): Promise<InitialTransitData> {
  const nowIso = new Date().toISOString();
  const busStops: ApiEnvelope<BusStopsPayload> = {
    ok: true,
    data: {
      stops: STATIC_STOPS,
      total: STATIC_STOPS.length,
      updatedAt: nowIso,
    },
  };

  const hits = await withTimeout(
    peekSharedCacheMany([
      { key: "uiwang:fleet:all:v2", maxAgeMs: 60 * 60_000 },
      { key: "subway:live:v4", maxAgeMs: 5 * 60_000 },
    ]),
    750,
  );

  const result: InitialTransitData = { busStops };
  const fleetVal = hits?.get("uiwang:fleet:all:v2")?.value as BusFleetPayload | undefined;
  if (fleetVal?.routes?.length) {
    result.busFleet = {
      ok: true,
      data: fleetVal,
    };
  }
  const subwayVal = hits?.get("subway:live:v4")?.value as SubwayPayload | undefined;
  if (subwayVal) {
    result.subway = {
      ok: true,
      data: subwayVal,
    };
  }
  return result;
}
