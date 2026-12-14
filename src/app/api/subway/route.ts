import { after } from "next/server";
import { ok, fail } from "@/lib/fetcher";
import { fetchUiwangSubway, UIWANG_STATION } from "@/lib/subway";
import { fetchWithSharedCache } from "@/lib/sharedCache";
import type { SubwayPayload } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 15;

const EMPTY = (): SubwayPayload => ({
  stationName: UIWANG_STATION.name,
  lineName: UIWANG_STATION.lineName,
  lat: UIWANG_STATION.lat,
  lng: UIWANG_STATION.lng,
  up: [],
  down: [],
  source: "seoul-sample",
  updatedAt: new Date().toISOString(),
});

export async function GET() {
  const key = process.env.SEOUL_SUBWAY_KEY;

  // realtimeStationArrival 은 공용 sample 키를 지원하지 않는다(항상 ERROR-336).
  // 키가 없으면 외부 호출 없이 바로 안내한다.
  if (!key) {
    return fail(
      EMPTY(),
      "SEOUL_SUBWAY_KEY 가 설정되지 않았습니다. data.seoul.go.kr 에서 실시간 지하철 도착정보 인증키를 발급(무료·즉시)해 등록해 주세요.",
    );
  }

  try {
    const cached = await fetchWithSharedCache<SubwayPayload>({
      key: "subway:live:v2",
      ttlMs: 15_000,
      staleWhileRevalidateMs: 3 * 60_000,
      scheduleBackground: (task) => after(() => task.then(() => undefined, () => undefined)),
      staleMaxMs: 5 * 60_000,
      failCooldownMs: 25_000,
      provider: "seoul",
      fetcher: async () => {
        const data = await fetchUiwangSubway(key);
        const notice =
          data.source === "seoul-sample"
            ? "서울 열린데이터광장 샘플 키(최대 5건)로 조회 중 — SEOUL_SUBWAY_KEY 등록 시 전체 열차 표시"
            : undefined;
        return { value: data, notice };
      },
    });
    return ok(cached.value, cached.notice, cached.stale ? 10 : 12, 5);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return fail(EMPTY(), `의왕역 1호선 도착정보 조회 실패: ${message}`);
  }
}
