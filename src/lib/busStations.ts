import { timedFetch } from "./fetcher";
import { fetchWithSharedCache } from "./sharedCache";
import { haversine } from "./geo";
import {
  UIWANG_BUS_STOPS,
  UIWANG_BORDER_STATIONS,
} from "@/lib/uiwangTransitData";

export { haversine };

/**
 * 의왕시 버스정류소 목록.
 *
 * GBIS v2 실측 카탈로그(422곳)를 기본 내장해 GG_DATA_KEY 가 없거나
 * 경기데이터드림이 일시 지연되어도 모든 의왕 정류소와 stationId 를
 * 0ms 로 즉시 제공한다. GG_DATA_KEY 가 있으면 경기데이터드림 최신 목록과 병합한다.
 */

const GG_BUS_STATION = "https://openapi.gg.go.kr/BusStation";

/** 경기데이터드림은 기본 UA 를 차단한다 */
const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0 Safari/537.36";

export interface BusStation {
  /** GBIS 내부 ID — 도착정보 조회에 쓴다 */
  stationId: string;
  name: string;
  /** 정류소 번호(ARS) — 시민이 정류소 표지판에서 보는 숫자 */
  ars: string;
  lat: number;
  lng: number;
  /** 경유 노선 번호 목록 */
  routes?: string[];
}

/** 의왕시 경계 내부 + 직전/직후 인접 경계 정류소 정적 색인 (496곳, 0ms) */
export const UIWANG_STATIC_STATION_MAP: ReadonlyMap<string, BusStation> = (() => {
  const m = new Map<string, BusStation>();
  for (const s of UIWANG_BUS_STOPS) {
    m.set(s.stationId, {
      stationId: s.stationId,
      name: s.name,
      ars: s.ars,
      lat: s.lat,
      lng: s.lng,
      routes: s.routes,
    });
  }
  for (const [sid, [lat, lng, name]] of Object.entries(UIWANG_BORDER_STATIONS)) {
    if (!m.has(sid)) {
      m.set(sid, { stationId: sid, name, ars: "", lat, lng });
    }
  }
  return m;
})();

const STATIC_UIWANG_STATIONS: BusStation[] = UIWANG_BUS_STOPS.map((s) => ({
  stationId: s.stationId,
  name: s.name,
  ars: s.ars,
  lat: s.lat,
  lng: s.lng,
  routes: s.routes,
}));

interface RawRow {
  STATION_NM_INFO?: string;
  STATION_ID?: string | number;
  STATION_MANAGE_NO?: string | number;
  WGS84_LAT?: string | number;
  WGS84_LOGT?: string | number;
}

const PAGE_SIZE = 1000;

/** 시군 단위 정류소 조회 */
async function fetchStations(
  key: string,
  sigun: string,
  page = 1,
): Promise<BusStation[]> {
  const url =
    `${GG_BUS_STATION}?KEY=${encodeURIComponent(key)}&Type=json&pIndex=${page}&pSize=${PAGE_SIZE}` +
    `&SIGUN_NM=${encodeURIComponent(sigun)}`;
  const res = await timedFetch(url, { headers: { "User-Agent": UA } }, 15_000);
  const text = await res.text();

  // 인증/서비스명 오류는 RESULT 봉투로 온다
  if (text.includes("RESULT") && text.includes("ERROR-")) {
    const m = /"CODE":"(ERROR-[^"]+)","MESSAGE":"([^"]*)"/.exec(text);
    throw new Error(m ? `${m[1]}: ${m[2]}` : "경기데이터드림 오류");
  }
  if (text.trimStart().startsWith("<")) {
    throw new Error("경기데이터드림이 요청을 차단했습니다");
  }

  const json = JSON.parse(text) as Record<string, unknown[]>;
  const rootKey = Object.keys(json)[0];
  const blocks = (json[rootKey] ?? []) as Record<string, unknown>[];
  const rowBlock = blocks.find((b) => "row" in b);
  const rows = ((rowBlock?.row ?? []) as RawRow[]) ?? [];

  const stations: BusStation[] = [];
  for (const r of rows) {
    const id = r.STATION_ID != null ? String(r.STATION_ID) : "";
    const lat = Number(r.WGS84_LAT);
    const lng = Number(r.WGS84_LOGT);
    if (!id || !r.STATION_NM_INFO || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      continue;
    }
    stations.push({
      stationId: id,
      name: String(r.STATION_NM_INFO),
      ars: r.STATION_MANAGE_NO != null ? String(r.STATION_MANAGE_NO) : "",
      lat,
      lng,
    });
  }

  return stations;
}

/** 의왕시 전체 정류소 (422곳+) — GBIS 정적 카탈로그 기반 + GG_DATA_KEY 시 경기데이터드림 병합 */
export async function fetchUiwangStations(key?: string): Promise<BusStation[]> {
  if (!key) return STATIC_UIWANG_STATIONS;
  try {
    const cached = await fetchWithSharedCache<BusStation[]>({
      key: "gg:stations:uiwang:v2",
      ttlMs: 24 * 3600_000,
      staleMaxMs: 7 * 24 * 3600_000,
      failCooldownMs: 60_000,
      provider: "gg",
      fetcher: async () => {
        const live = await fetchStations(key, "의왕시");
        const merged = new Map<string, BusStation>();
        for (const s of STATIC_UIWANG_STATIONS) merged.set(s.stationId, s);
        for (const s of live) {
          const prev = merged.get(s.stationId);
          merged.set(s.stationId, prev ? { ...s, routes: prev.routes } : s);
        }
        return { value: [...merged.values()] };
      },
    });
    return cached.value.length > 0 ? cached.value : STATIC_UIWANG_STATIONS;
  } catch {
    return STATIC_UIWANG_STATIONS;
  }
}

/**
 * 의왕과 인접 시의 정류소 좌표 색인 (stationId → 정류소).
 *
 * GBIS 버스위치 API 는 GPS 좌표 없이 stationId 만 준다.
 * 의왕시 경계 내부 + 경계 직전/직후 정류소 496곳은 정적 카탈로그에 내장돼 있어
 * GG_DATA_KEY 없이도 의왕 시내 모든 버스 좌표를 즉시 변환할 수 있다.
 */
const NEARBY_SIGUN = ["의왕시", "안양시", "군포시", "수원시", "과천시", "성남시"];

let memoIndexMap: { ref: Record<string, BusStation>; map: Map<string, BusStation> } | null = null;

export async function fetchStationIndex(key?: string): Promise<Map<string, BusStation>> {
  if (!key) {
    return new Map(UIWANG_STATIC_STATION_MAP);
  }
  try {
    const cached = await fetchWithSharedCache<Record<string, BusStation>>({
      key: "gg:stations:index:v1",
      ttlMs: 24 * 3600_000,
      staleMaxMs: 7 * 24 * 3600_000,
      failCooldownMs: 90_000,
      provider: "gg",
      fetcher: async () => {
        const obj: Record<string, BusStation> = {};
        for (const [id, st] of UIWANG_STATIC_STATION_MAP) obj[id] = st;
        let count = 0;
        let failed = 0;
        for (const sigun of NEARBY_SIGUN) {
          try {
            for (let page = 1; page <= 4; page++) {
              const list = await fetchStations(key, sigun, page);
              for (const st of list) {
                const prev = obj[st.stationId];
                obj[st.stationId] = prev ? { ...st, routes: prev.routes } : st;
                count++;
              }
              if (list.length < PAGE_SIZE) break;
            }
          } catch (e) {
            failed++;
            console.error("[busStations:index]", sigun, e);
          }
        }
        if (count === 0) throw new Error("정류소 색인을 만들지 못했습니다");
        return { value: obj, customTtlMs: failed > 0 ? 15 * 60_000 : undefined };
      },
    });

    if (memoIndexMap && memoIndexMap.ref === cached.value) {
      return memoIndexMap.map;
    }
    const map = new Map<string, BusStation>(UIWANG_STATIC_STATION_MAP);
    for (const [id, st] of Object.entries(cached.value)) {
      if (!map.has(id)) map.set(id, st);
    }
    memoIndexMap = { ref: cached.value, map };
    return map;
  } catch {
    return new Map(UIWANG_STATIC_STATION_MAP);
  }
}

/** 좌표에서 가까운 정류소 */
export function nearestStations(
  all: BusStation[],
  lat: number,
  lng: number,
  limit: number,
): (BusStation & { distance: number })[] {
  const safeLimit = Math.max(1, Math.min(Math.floor(limit), 50));
  return all
    .map((s) => ({ ...s, distance: haversine(lat, lng, s.lat, s.lng) }))
    .sort((a, b) => a.distance - b.distance)
    .slice(0, safeLimit);
}
