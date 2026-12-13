import { createInFlight, createTtlCache, timedFetch } from "./fetcher";
import type { SubwayArrival, SubwayPayload } from "./types";

/**
 * 의왕역 (수도권 전철 1호선 · 경부선) 실시간 열차 도착 정보.
 *
 * 서울 열린데이터광장 실시간 지하철 도착정보 API(`realtimeStationArrival`)를 사용한다.
 * - `SEOUL_SUBWAY_KEY` 가 있어야만 조회된다(최대 16건).
 * - 이 API 는 공용 `sample` 키를 받지 않는다. 샘플 키로 호출하면 요청 건수와
 *   무관하게 항상 `ERROR-336` 을 돌려주므로(다른 열린데이터광장 API 와 다름),
 *   키가 없으면 호출하지 않고 즉시 MISSING_KEY 로 끊어 /status 에
 *   "오류" 가 아닌 "키 없음" 으로 표시되게 한다.
 */
export const UIWANG_STATION = {
  name: "의왕역",
  query: "의왕",
  lineName: "1호선",
  lat: 37.32083,
  lng: 126.94825,
} as const;

const cache = createTtlCache<SubwayPayload>(25_000, 2);
const inFlight = createInFlight<SubwayPayload>();

interface RawArrival {
  subwayId?: string;
  updnLine?: string;
  trainLineNm?: string;
  arvlMsg2?: string;
  arvlMsg3?: string;
  barvlDt?: string;
  btrainSttus?: string;
  lstcarAt?: string;
  recptnDt?: string;
  ordkey?: string;
  btrainNo?: string;
}

interface SeoulSubwayResponse {
  errorMessage?: {
    status?: number;
    code?: string;
    message?: string;
  };
  status?: number;
  code?: string;
  message?: string;
  realtimeArrivalList?: RawArrival[];
}

/** SEOUL_SUBWAY_KEY 가 없을 때 던지는 고정 메시지 (호출부에서 "키 없음" 판별용) */
export const SUBWAY_MISSING_KEY = "SEOUL_SUBWAY_KEY 미설정";

export function hasSubwayKey(rawKey?: string): boolean {
  return !!rawKey?.trim();
}

export async function fetchUiwangSubway(rawKey?: string): Promise<SubwayPayload> {
  const key = rawKey?.trim();
  if (!key) throw new Error(SUBWAY_MISSING_KEY);
  const cacheKey = "live";

  const hit = cache.get(cacheKey);
  if (hit) return hit;

  return inFlight(cacheKey, async () => {
    const url = `http://swopenAPI.seoul.go.kr/api/subway/${encodeURIComponent(key)}/json/realtimeStationArrival/0/16/${encodeURIComponent(UIWANG_STATION.query)}`;
    const res = await timedFetch(url, {}, 8_000);
    if (!res.ok) throw new Error(`지하철 API HTTP ${res.status}`);

    const json = (await res.json()) as SeoulSubwayResponse;
    const code = json.errorMessage?.code ?? json.code;
    // INFO-200 = 막차 종료 등 현재 운행 열차 없음 (정상 빈 상태)
    if (code && code !== "INFO-000" && code !== "INFO-200") {
      throw new Error(`${code}: ${json.errorMessage?.message ?? json.message ?? "조회 오류"}`);
    }

    const rows = (json.realtimeArrivalList ?? []).filter(
      (r) => !r.subwayId || r.subwayId === "1001", // 1001 = 1호선
    );

    const up: SubwayArrival[] = [];
    const down: SubwayArrival[] = [];

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const updn = String(r.updnLine ?? "");
      const direction: "up" | "down" = updn.includes("상행") || updn.includes("내선") ? "up" : "down";
      const sec = Number(r.barvlDt);
      const item: SubwayArrival = {
        id: `${direction}:${r.btrainNo ?? i}:${r.ordkey ?? i}`,
        direction,
        trainLineNm: String(r.trainLineNm ?? "").trim() || (direction === "up" ? "상행" : "하행"),
        arvlMsg: String(r.arvlMsg2 ?? r.arvlMsg3 ?? "").trim(),
        etaSec: Number.isFinite(sec) && sec >= 0 ? sec : null,
        trainType: String(r.btrainSttus ?? "일반").trim() || "일반",
        isLast: String(r.lstcarAt ?? "") === "1",
        receivedAt: String(r.recptnDt ?? "").trim(),
      };
      if (direction === "up") up.push(item);
      else down.push(item);
    }

    const sortByEta = (a: SubwayArrival, b: SubwayArrival) =>
      (a.etaSec ?? 99999) - (b.etaSec ?? 99999);
    up.sort(sortByEta);
    down.sort(sortByEta);

    const payload: SubwayPayload = {
      stationName: UIWANG_STATION.name,
      lineName: UIWANG_STATION.lineName,
      lat: UIWANG_STATION.lat,
      lng: UIWANG_STATION.lng,
      up: up.slice(0, 4),
      down: down.slice(0, 4),
      source: "seoul-live",
      updatedAt: new Date().toISOString(),
    };
    cache.set(cacheKey, payload);
    return payload;
  });
}
