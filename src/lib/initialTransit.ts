import { isInsideUiwang } from "./geo";
import { peekSharedCache } from "./sharedCache";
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
 * 첫 화면 SSR 단계에서 대중교통 초기 스냅샷을 0~280ms 안에 준비한다.
 *
 * - 422개 의왕 정류소는 정적 카탈로그에서 0ms 즉시 공급
 * - 실시간 버스·1호선 전동차는 L1/Neon L2 공용 캐시만 상류 호출 없이 빠르게 조회
 *   (상류 API 대기나 HTML TTFB 지연 없이 첫 프레임부터 바로 대중교통을 렌더링)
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

  const [fleetHit, subwayHit] = await Promise.all([
    withTimeout(peekSharedCache<BusFleetPayload>("uiwang:fleet:all:v2", 15 * 60_000), 280),
    withTimeout(peekSharedCache<SubwayPayload>("subway:live:v4", 3 * 60_000), 280),
  ]);

  const result: InitialTransitData = { busStops };
  if (fleetHit?.value?.routes?.length) {
    result.busFleet = {
      ok: true,
      data: fleetHit.value,
    };
  }
  if (subwayHit?.value) {
    result.subway = {
      ok: true,
      data: subwayHit.value,
    };
  }
  return result;
}
