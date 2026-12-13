import {
  timedFetch,
  ok,
  fail,
  nowISO,
  parseDataGoKr,
  normalizeServiceKey,
  createTtlCache,
  createInFlight,
  mapWithConcurrency,
} from "@/lib/fetcher";
import { fetchWithSharedCache } from "@/lib/sharedCache";
import { fetchOverpassBusStops } from "@/lib/overpass";
import { fetchUiwangStations, nearestStations } from "@/lib/busStations";
import { UIWANG } from "@/lib/uiwang";
import type { TransitPayload, BusStop, BusArrival } from "@/lib/types";

export const dynamic = "force-dynamic";

/** 도착정보는 수십 초 단위로 바뀐다 */
const CACHE_SEC = 25;
const transitCache = createTtlCache<{ payload: TransitPayload; notice?: string }>(25_000, 100);
const transitInFlight = createInFlight<{ payload: TransitPayload; notice?: string; allFailed: boolean }>();

/** 경기버스 도착정보 (공공데이터포털 6410000) */
const ARRIVAL =
  "https://apis.data.go.kr/6410000/busarrivalservice/v2/getBusArrivalListv2";

interface RawArrival {
  routeId?: number | string;
  routeName?: string | number;
  routeDestName?: string;
  predictTime1?: number | string;
  predictTime2?: number | string;
  predictTimeSec1?: number | string;
  predictTimeSec2?: number | string;
  remainSeatCnt1?: number | string;
  crowded1?: number | string;
  locationNo1?: number | string;
  plateNo1?: string;
  lowPlate1?: number | string;
}

function num(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  if (typeof v === "string" && v.trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function seconds(sec: unknown, min: unknown): number | null {
  const s = num(sec);
  if (s !== null && s > 0) return s;
  const m = num(min);
  return m !== null && m > 0 ? m * 60 : null;
}

const EMPTY: TransitPayload = { stops: [], source: "gbis", updatedAt: "" };

/** 정류소 단위 L1+L2 공용 캐시 — 서버리스 인스턴스가 여러 개여도 25초에 1회만 GBIS 를 호출한다 */
async function fetchArrivals(key: string, stationId: string): Promise<BusArrival[]> {
  const cached = await fetchWithSharedCache<BusArrival[]>({
    key: `gbis:arr:${stationId}`,
    ttlMs: 25_000,
    staleMaxMs: 3 * 60_000,
    failCooldownMs: 25_000,
    provider: "gbis",
    fetcher: async () => {
      const res = await timedFetch(
        `${ARRIVAL}?serviceKey=${normalizeServiceKey(key)}&stationId=${stationId}`,
        {},
        10_000,
      );
      const json = parseDataGoKr(await res.text()) as {
        response?: {
          msgHeader?: { resultCode?: number };
          msgBody?: { busArrivalList?: unknown };
        };
      };
      const code = json?.response?.msgHeader?.resultCode;
      // 0 정상, 4 데이터 없음(운행 종료 등)
      if (code != null && Number(code) !== 0 && Number(code) !== 4) {
        throw new Error(`GBIS resultCode ${code}`);
      }
      const raw = json?.response?.msgBody?.busArrivalList;
      const rows: RawArrival[] = Array.isArray(raw) ? raw : raw ? [raw as RawArrival] : [];

      const arrivals = rows
        .map((a): BusArrival => {
          const seats = num(a.remainSeatCnt1);
          const crowd = num(a.crowded1);
          return {
            routeId: String(a.routeId ?? ""),
            routeName: String(a.routeName ?? a.routeId ?? ""),
            destName: a.routeDestName ? String(a.routeDestName) : "",
            predictSec: seconds(a.predictTimeSec1, a.predictTime1),
            predictSec2: seconds(a.predictTimeSec2, a.predictTime2),
            remainSeats: seats === null || seats < 0 ? null : seats,
            crowded: crowd === null || crowd <= 0 ? null : crowd,
            stationsLeft: num(a.locationNo1),
            plateNo: String(a.plateNo1 ?? ""),
            lowPlate: Number(a.lowPlate1) === 1,
          };
        })
        .filter((a) => a.routeName)
        .sort((x, y) => (x.predictSec ?? 9e9) - (y.predictSec ?? 9e9));

      return { value: arrivals };
    },
  });
  return cached.value;
}

async function osmOnly(lat: number, lng: number, limit: number, reason: string) {
  const osm = await fetchOverpassBusStops(lat, lng, 1200, limit);
  return ok(
    {
      stops: osm.map((s) => ({
        stationId: s.id,
        mobileNo: s.ref,
        name: s.name,
        lat: s.lat,
        lng: s.lng,
        distance: s.distance,
        arrivals: [],
      })),
      source: "osm" as const,
      updatedAt: nowISO(),
    } satisfies TransitPayload,
    `정류소 위치는 OpenStreetMap 실제 데이터입니다. 도착 시간은 표시할 수 없습니다. (${reason})`,
  );
}

export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const arrivalKey = process.env.GBIS_SERVICE_KEY;
  const stationKey = process.env.GG_DATA_KEY;

  // 단일 정류소 온디맨드 도착 조회 (지도에서 422곳 중 아무 정류소나 클릭 시 1건만 조회)
  const singleStationId = (sp.get("stationId") ?? "").replace(/[^0-9]/g, "").slice(0, 15);
  if (singleStationId) {
    const all = await fetchUiwangStations(stationKey);
    const st = all.find((s) => s.stationId === singleStationId);
    if (!st) return fail(EMPTY, "의왕시 정류소 목록에서 해당 정류소를 찾지 못했습니다.");
    let arrivals: BusArrival[] = [];
    let failed = false;
    if (arrivalKey) {
      try {
        arrivals = await fetchArrivals(arrivalKey, st.stationId);
      } catch (e) {
        failed = true;
        console.error("[transit:single]", st.stationId, e);
      }
    } else {
      failed = true;
    }
    const stop: BusStop = {
      stationId: st.stationId,
      mobileNo: st.ars,
      name: st.name,
      lat: st.lat,
      lng: st.lng,
      distance: null,
      arrivals: arrivals.slice(0, 12),
      routes: st.routes,
    };
    return ok(
      {
        stops: [stop],
        source: failed ? "osm" : "gbis",
        updatedAt: nowISO(),
      } satisfies TransitPayload,
      failed ? "실시간 도착정보를 일시적으로 불러오지 못해 경유 노선 정보만 표시합니다." : undefined,
      failed ? undefined : CACHE_SEC,
    );
  }

  const rawLat = Number(sp.get("lat") ?? UIWANG.center.lat);
  const rawLng = Number(sp.get("lng") ?? UIWANG.center.lng);
  const lat = Number.isFinite(rawLat) && rawLat >= 33 && rawLat <= 39 ? rawLat : UIWANG.center.lat;
  const lng = Number.isFinite(rawLng) && rawLng >= 124 && rawLng <= 132 ? rawLng : UIWANG.center.lng;
  const rawLimit = Number(sp.get("limit") ?? 6);
  const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(12, Math.floor(rawLimit))) : 6;

  const cacheKey = `${lat.toFixed(3)},${lng.toFixed(3)}|${limit}`;
  const hit = transitCache.get(cacheKey);
  if (hit) return ok(hit.payload, hit.notice, hit.notice ? undefined : CACHE_SEC);

  // 1단계: stationId 를 포함한 의왕시 정류소 목록 확보 (GG_DATA_KEY 없어도 정적 422곳 즉시 제공)
  let near: Awaited<ReturnType<typeof nearestStations>>;
  try {
    const all = await fetchUiwangStations(stationKey);
    near = nearestStations(all, lat, lng, limit);
  } catch (e) {
    console.error("[transit:stations]", e);
    const reason = e instanceof Error ? e.message : String(e);
    try {
      return await osmOnly(lat, lng, limit, reason);
    } catch (osmErr) {
      console.error("[transit:osm]", osmErr);
      return fail(EMPTY, `정류소 목록을 가져오지 못했습니다: ${reason}`);
    }
  }

  // 2단계: 정류소별 도착정보
  if (!arrivalKey) {
    return ok(
      {
        stops: near.map((s) => ({
          stationId: s.stationId,
          mobileNo: s.ars,
          name: s.name,
          lat: s.lat,
          lng: s.lng,
          distance: s.distance,
          arrivals: [],
          routes: s.routes,
        })),
        source: "osm" as const,
        updatedAt: nowISO(),
      } satisfies TransitPayload,
      "도착정보 인증키가 없어 정류소 위치와 경유 노선만 표시합니다.",
    );
  }

  const res = await transitInFlight(cacheKey, async () => {
    const again = transitCache.get(cacheKey);
    if (again) return { ...again, allFailed: false };

    let arrivalErrors = 0;
    // 동시 3개씩 순차 팬아웃으로 GBIS 초당 세션 초과(99)를 방어한다
    const stops: BusStop[] = await mapWithConcurrency(near, 3, async (s): Promise<BusStop> => {
      let arrivals: BusArrival[] = [];
      try {
        arrivals = await fetchArrivals(arrivalKey, s.stationId);
      } catch (e) {
        arrivalErrors++;
        console.error("[transit:arrival]", s.stationId, e);
      }
      return {
        stationId: s.stationId,
        mobileNo: s.ars,
        name: s.name,
        lat: s.lat,
        lng: s.lng,
        distance: s.distance,
        arrivals: arrivals.slice(0, 8),
        routes: s.routes,
      };
    });

    const allFailed = near.length > 0 && arrivalErrors === near.length;
    const notice = allFailed
      ? "실시간 버스 도착정보를 일시적으로 불러오지 못해 정류소 위치·경유 노선만 표시합니다."
      : undefined;
    const payload: TransitPayload = {
      stops,
      source: allFailed ? "osm" : "gbis",
      updatedAt: nowISO(),
    };
    if (!allFailed) transitCache.set(cacheKey, { payload, notice });
    return { payload, notice, allFailed };
  });

  return ok(res.payload, res.notice, res.allFailed ? undefined : CACHE_SEC);
}
