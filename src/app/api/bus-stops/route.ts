import { ok, nowISO } from "@/lib/fetcher";
import { fetchUiwangStations } from "@/lib/busStations";
import { isInsideUiwang } from "@/lib/geo";
import type { BusStop } from "@/lib/types";

export const dynamic = "force-dynamic";

/** 의왕시 전체 정류소 목록은 하루 단위로 변하므로 24시간 CDN 캐시 */
const CACHE_SEC = 24 * 60 * 60;

/**
 * 의왕시 경계 내부 전체 버스정류소(422곳+) 조회.
 *
 * GBIS v2 실측 정적 카탈로그를 기본으로 제공하고, GG_DATA_KEY 가 설정되어 있으면
 * 경기데이터드림 최신 목록과 병합해 지도 초기 로딩 시 의왕시 전 구역의 모든 정류소를
 * 상류 호출 부하 없이 즉시 표시한다.
 */
export async function GET() {
  const all = await fetchUiwangStations(process.env.GG_DATA_KEY);
  const stops: BusStop[] = all
    .filter((s) => isInsideUiwang(s.lat, s.lng))
    .map((s) => ({
      stationId: s.stationId,
      mobileNo: s.ars,
      name: s.name,
      lat: s.lat,
      lng: s.lng,
      distance: null,
      routes: s.routes,
    }));

  return ok(
    {
      stops,
      total: stops.length,
      updatedAt: nowISO(),
    },
    undefined,
    CACHE_SEC,
    CACHE_SEC,
  );
}
