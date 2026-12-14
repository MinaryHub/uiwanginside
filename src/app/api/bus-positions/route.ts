import { after } from "next/server";
import { ok, fail, nowISO, mapWithConcurrency, kstDateParts } from "@/lib/fetcher";
import { fetchWithSharedCache, peekSharedCache, writeSharedCache } from "@/lib/sharedCache";
import { fetchGbisPositions } from "@/lib/gbisLocation";
import { fetchBusPositions } from "@/lib/tago";
import { isInsideUiwang } from "@/lib/geo";
import { UIWANG_BUS_ROUTES, type UiwangBusRouteMeta } from "@/lib/uiwangTransitData";
import type { BusFleetPayload, BusPositionsPayload } from "@/lib/types";

export const dynamic = "force-dynamic";

/** 단일·선택 노선 실시간 위치 CDN 캐시 (추적 중인 노선은 최대한 실시간에 가깝게 유지) */
const CACHE_SEC = 8;
const SWR_SEC = 2;

/** 전 시내 통합 스냅샷 CDN 캐시 — 모든 동시 접속자가 1개의 스냅샷을 공유한다 */
const ALL_CACHE_SEC = 18;
const ALL_SWR_SEC = 12;

const ROUTE_CAT_MAP = new Map(UIWANG_BUS_ROUTES.map((r) => [r.id, r.category]));

/**
 * 비운행 노선 재조회 쿨다운.
 * - 전체 노선에서 운행 차량 자체가 0대인 경우(막차 종료·비운행): 15분
 * - 운행은 하지만 의왕 경계 내부(톨게이트 단발 경유 등)에 차량이 없는 경우: 3.5분
 * 불필요한 반복 호출을 70%+ 줄여 data.go.kr 일일 한도(code 22)와 초당 제한(code 23)을 모두 방어한다.
 */
const EMPTY_ROUTE_COOLDOWN_MS = 15 * 60_000;
const OUTSIDE_UIWANG_COOLDOWN_MS = 3.5 * 60_000;
const emptyRouteUntil = new Map<string, number>();

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** KST 시각 기준 명백한 비운행 시간대(통학·출퇴근·심야 전용 노선) 판별 */
function isOutsideServiceWindow(route: UiwangBusRouteMeta): boolean {
  const { hour, minute, isoDow } = kstDateParts();
  const hm = hour * 100 + minute;
  const isWeekend = isoDow >= 6;
  const name = route.name;

  if (name.includes("통학")) {
    if (isWeekend) return true;
    const inMorning = hm >= 630 && hm <= 930;
    const inAfternoon = hm >= 1430 && hm <= 1830;
    return !inMorning && !inAfternoon;
  }
  if (name.includes("출근")) {
    if (isWeekend) return true;
    return hm < 545 || hm > 945;
  }
  if (name.includes("퇴근")) {
    if (isWeekend) return true;
    return hm < 1645 || hm > 2130;
  }
  if (name.includes("예약")) {
    if (isWeekend) return true;
    const peak = (hm >= 600 && hm <= 930) || (hm >= 1700 && hm <= 2100);
    return !peak;
  }
  if (/^N\d|N$/.test(name)) {
    // 심야 전용 노선 (22:00 ~ 05:30)
    return hm > 530 && hm < 2200;
  }
  return false;
}

const EMPTY: BusPositionsPayload = {
  routeId: "",
  routeName: "",
  positions: [],
  cityName: "",
  source: "gbis",
  unresolved: 0,
  updatedAt: "",
};

const MAX_ROUTES = 24;

export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  if (sp.get("all") === "1" || sp.get("scope") === "all") {
    return allUiwangRoutes();
  }

  const many = sp.get("routes");
  if (many) return manyRoutes(many);

  const routeId = (sp.get("routeId") ?? "").replace(/[^0-9]/g, "").slice(0, 20);
  const routeName = (sp.get("routeName") ?? "").slice(0, 40);

  if (!routeId) return fail(EMPTY, "노선 정보가 없습니다.");

  const dataKey = process.env.GBIS_SERVICE_KEY;
  const ggKey = process.env.GG_DATA_KEY;
  const category = ROUTE_CAT_MAP.get(routeId);
  const base = { ...EMPTY, routeId, routeName, category };

  if (!dataKey) return fail(base, "버스 인증키가 설정되지 않았습니다.");

  try {
    const r = await fetchGbisPositions(dataKey, ggKey, routeId, { ttlMs: 10_000 });
    if (r.positions.length > 0) {
      return ok(
        {
          routeId,
          routeName,
          category,
          positions: r.positions,
          cityName: "",
          source: "gbis" as const,
          unresolved: r.unresolved,
          observedAt: r.observedAt,
          updatedAt: new Date(r.observedAt).toISOString(),
        } satisfies BusPositionsPayload,
        r.unresolved > 0
          ? `${r.unresolved}대는 의왕·인접 권역 밖 구간이라 위치를 생략했습니다.`
          : undefined,
        CACHE_SEC,
        SWR_SEC,
      );
    }
  } catch (e) {
    console.error("[bus-positions:gbis]", e);
  }

  try {
    const result = await fetchBusPositions(dataKey, routeId);
    if (!result) {
      return fail(base, "지금 이 노선의 위치 정보를 찾지 못했습니다.");
    }
    return ok(
      {
        routeId,
        routeName,
        category,
        positions: result.positions,
        cityName: result.cityName,
        source: "tago" as const,
        unresolved: 0,
        observedAt: result.observedAt,
        updatedAt: new Date(result.observedAt).toISOString(),
      } satisfies BusPositionsPayload,
      undefined,
      CACHE_SEC,
      SWR_SEC,
    );
  } catch (e) {
    console.error("[bus-positions:tago]", e);
    return fail(base, `버스 위치 조회 실패: ${e instanceof Error ? e.message : e}`);
  }
}

/**
 * 의왕시 경유 전체 노선(마을·시내·광역/직행·공항) 실시간 버스 위치 통합 조회.
 *
 * - L1 + L2 Neon 공용 캐시(22초 신선 · 15분 만료 폴백) + CDN(18초)으로 다중 접속 시에도
 *   상류 호출을 1회로 병합한다.
 * - 시간대 비운행 노선·차량 0대 노선을 자동 쿨다운하고, 동시성 3 + 75ms 페이싱으로
 *   data.go.kr 초당 제한(code 23)과 일일 트래픽 소진(code 22)을 막아 항상 신선한 위치를 유지한다.
 */
const FLEET_CACHE_KEY = "uiwang:fleet:all:v2";
const FAST_CORE_ROUTE_COUNT = 28;
let bgFullScanRunning = false;

function getPrioritizedTargets(now: number): UiwangBusRouteMeta[] {
  const eligible = UIWANG_BUS_ROUTES.filter(
    (r) => !isOutsideServiceWindow(r) && (emptyRouteUntil.get(r.id) ?? 0) <= now,
  );
  // 우선순위: 의왕 시내/마을 핵심 노선(정류소 수 많음)을 먼저 조회하고 고속도로 단발 경유 노선은 뒤로 배치
  return (eligible.length > 0 ? eligible : [...UIWANG_BUS_ROUTES]).sort((a, b) => {
    const score = (x: UiwangBusRouteMeta) =>
      (x.category === "city" || x.category === "village" ? 100 : 0) +
      Math.min(80, x.seq.length);
    return score(b) - score(a);
  });
}

async function scanFleetTargets(
  dataKey: string,
  targets: UiwangBusRouteMeta[],
  now: number,
  concurrency: number,
  pacingMs: number,
): Promise<BusFleetPayload> {
  let gbisFailures = 0;
  let tagoFailures = 0;
  const resolved = await mapWithConcurrency(
    targets,
    concurrency,
    async (r): Promise<BusPositionsPayload | null> => {
      if (pacingMs > 0) await sleep(pacingMs);

      // 1) GBIS v2 (마을버스·시내·광역·공항 전 노선 지원, 정적 496정류소 좌표 즉시 매핑)
      if (gbisFailures < 3) {
        try {
          const g = await fetchGbisPositions(dataKey, undefined, r.id, {
            uiwangOnlyMap: true,
            ttlMs: 18_000,
          });
          if ((g.totalRaw ?? g.positions.length) === 0) {
            emptyRouteUntil.set(r.id, now + EMPTY_ROUTE_COOLDOWN_MS);
            return null;
          }
          const inUiwang = g.positions.filter((p) => isInsideUiwang(p.lat, p.lng));
          if (inUiwang.length === 0) {
            const cd =
              r.category === "express" || r.category === "airport"
                ? OUTSIDE_UIWANG_COOLDOWN_MS
                : 90_000;
            emptyRouteUntil.set(r.id, now + cd);
            return null;
          }
          return {
            routeId: r.id,
            routeName: r.name,
            category: r.category,
            positions: inUiwang,
            cityName: "",
            source: "gbis" as const,
            unresolved: g.unresolved,
            observedAt: g.observedAt,
            updatedAt: new Date(g.observedAt).toISOString(),
          };
        } catch {
          gbisFailures++;
        }
      }

      // 2) TAGO 자동 폴백 (GBIS 일시 제한/장애 시 핵심 노선 유지, 과도한 실패 시 즉시 중단)
      if (tagoFailures >= 3) return null;
      try {
        await sleep(110);
        const t = await fetchBusPositions(dataKey, r.id);
        if (!t) return null;
        if (t.positions.length === 0) {
          emptyRouteUntil.set(r.id, now + EMPTY_ROUTE_COOLDOWN_MS);
          return null;
        }
        const inUiwang = t.positions.filter((p) => isInsideUiwang(p.lat, p.lng));
        if (inUiwang.length === 0) {
          emptyRouteUntil.set(r.id, now + OUTSIDE_UIWANG_COOLDOWN_MS);
          return null;
        }
        return {
          routeId: r.id,
          routeName: r.name,
          category: r.category,
          positions: inUiwang,
          cityName: t.cityName,
          source: "tago" as const,
          unresolved: 0,
          observedAt: t.observedAt,
          updatedAt: new Date(t.observedAt).toISOString(),
        };
      } catch {
        tagoFailures++;
        return null;
      }
    },
  );

  const routes = resolved
    .filter((v): v is BusPositionsPayload => !!v && v.positions.length > 0)
    .sort(
      (a, b) =>
        b.positions.length - a.positions.length ||
        a.routeName.localeCompare(b.routeName, "ko", { numeric: true }),
    );

  const totalBuses = routes.reduce((sum, r) => sum + r.positions.length, 0);
  if (totalBuses === 0 && gbisFailures >= 3) {
    throw new Error("의왕 버스 위치 상류 API 가 일시적으로 응답하지 않습니다.");
  }

  const obsTimes = routes
    .map((r) => r.observedAt)
    .filter((t): t is number => typeof t === "number" && Number.isFinite(t));
  const observedAt =
    obsTimes.length > 0
      ? Math.round(obsTimes.reduce((a, b) => a + b, 0) / obsTimes.length)
      : Date.now();

  return {
    routes,
    totalRoutes: UIWANG_BUS_ROUTES.length,
    totalBuses,
    observedAt,
    updatedAt: new Date(observedAt).toISOString(),
  };
}

async function allUiwangRoutes() {
  const dataKey = process.env.GBIS_SERVICE_KEY;
  if (!dataKey) {
    return fail(
      { routes: [], totalRoutes: UIWANG_BUS_ROUTES.length, totalBuses: 0, updatedAt: "" } satisfies BusFleetPayload,
      "버스 인증키가 설정되지 않았습니다.",
    );
  }

  try {
    // 1) 완전 콜드 스타트(L1·L2 캐시가 10분 이상 비어 있을 때)에도 1~2초 내 즉시 첫 버스를 표시하기 위해
    //    의왕 시내·마을 핵심 28개 노선을 먼저 빠르게 반환하고, 나머지 전체 107개 노선은 after() 백그라운드로 채운다.
    const existing = await peekSharedCache<BusFleetPayload>(FLEET_CACHE_KEY, 10 * 60_000);
    if (!existing) {
      const now = Date.now();
      const allTargets = getPrioritizedTargets(now);
      const coreTargets = allTargets.slice(0, FAST_CORE_ROUTE_COUNT);
      const fastPayload = await scanFleetTargets(dataKey, coreTargets, now, 7, 20);
      await writeSharedCache(FLEET_CACHE_KEY, fastPayload, 6_000);

      if (!bgFullScanRunning && allTargets.length > FAST_CORE_ROUTE_COUNT) {
        bgFullScanRunning = true;
        after(async () => {
          try {
            const fullPayload = await scanFleetTargets(dataKey, allTargets, Date.now(), 5, 35);
            if ((fullPayload.totalBuses ?? 0) > 0) {
              await writeSharedCache(FLEET_CACHE_KEY, fullPayload, 22_000);
            }
          } catch (e) {
            console.warn("[bus-positions:bg-full]", e instanceof Error ? e.message : e);
          } finally {
            bgFullScanRunning = false;
          }
        });
      }

      return ok(fastPayload, undefined, 4, 8);
    }

    // 2) 캐시가 있으면 0~30ms 내 즉시 반환하고 만료 시 after() 백그라운드에서 전체 노선을 조용히 갱신한다
    const cached = await fetchWithSharedCache<BusFleetPayload>({
      key: FLEET_CACHE_KEY,
      ttlMs: 22_000,
      staleWhileRevalidateMs: 10 * 60_000,
      scheduleBackground: (task) => after(() => task.then(() => undefined, () => undefined)),
      staleMaxMs: 15 * 60_000,
      failCooldownMs: 20_000,
      fetcher: async () => {
        const now = Date.now();
        const targets = getPrioritizedTargets(now);
        const value = await scanFleetTargets(dataKey, targets, now, 5, 35);
        return { value };
      },
    });

    return ok(
      cached.value,
      cached.stale ? "실시간 버스 서버가 혼잡해 직전 위치 스냅샷을 표시합니다." : undefined,
      ALL_CACHE_SEC,
      ALL_SWR_SEC,
    );
  } catch (e) {
    console.error("[bus-positions:all]", e);
    return fail(
      { routes: [], totalRoutes: UIWANG_BUS_ROUTES.length, totalBuses: 0, updatedAt: "" } satisfies BusFleetPayload,
      `의왕 전체 버스 조회 실패: ${e instanceof Error ? e.message : e}`,
    );
  }
}

function safeDecode(v: string): string {
  try {
    return decodeURIComponent(v);
  } catch {
    return v;
  }
}

async function manyRoutes(raw: string) {
  const seen = new Set<string>();
  const wanted = raw
    .split(",")
    .map((pair) => {
      const colon = pair.indexOf(":");
      const id = colon >= 0 ? pair.slice(0, colon) : pair;
      const name = colon >= 0 ? pair.slice(colon + 1) : "";
      return {
        id: id.replace(/[^0-9]/g, "").slice(0, 20),
        name: safeDecode(name).slice(0, 40),
      };
    })
    .filter((r) => {
      if (!r.id || seen.has(r.id)) return false;
      seen.add(r.id);
      return true;
    })
    .sort((a, b) => a.id.localeCompare(b.id))
    .slice(0, MAX_ROUTES);

  if (wanted.length === 0) {
    return ok(
      { routes: [] as BusPositionsPayload[], updatedAt: nowISO() },
      undefined,
      CACHE_SEC,
      SWR_SEC,
    );
  }

  const dataKey = process.env.GBIS_SERVICE_KEY;
  const ggKey = process.env.GG_DATA_KEY;
  if (!dataKey) {
    return fail(
      { routes: [] as BusPositionsPayload[], updatedAt: "" },
      "버스 인증키가 설정되지 않았습니다.",
    );
  }

  const resolved = await mapWithConcurrency(
    wanted,
    4,
    async (r): Promise<BusPositionsPayload | null> => {
      const category = ROUTE_CAT_MAP.get(r.id);
      try {
        const g = await fetchGbisPositions(dataKey, ggKey, r.id, { uiwangOnlyMap: !ggKey });
        if (g.positions.length > 0) {
          return {
            routeId: r.id,
            routeName: r.name,
            category,
            positions: g.positions,
            cityName: "",
            source: "gbis" as const,
            unresolved: g.unresolved,
            observedAt: g.observedAt,
            updatedAt: new Date(g.observedAt).toISOString(),
          };
        }
      } catch {
        /* TAGO 로 넘어간다 */
      }
      try {
        const t = await fetchBusPositions(dataKey, r.id);
        if (!t) return null;
        return {
          routeId: r.id,
          routeName: r.name,
          category,
          positions: t.positions,
          cityName: t.cityName,
          source: "tago" as const,
          unresolved: 0,
          observedAt: t.observedAt,
          updatedAt: new Date(t.observedAt).toISOString(),
        };
      } catch {
        return null;
      }
    },
  );

  const routes = resolved
    .filter((v): v is BusPositionsPayload => !!v)
    .map((r) => ({
      ...r,
      positions: r.positions.filter((p) => isInsideUiwang(p.lat, p.lng)),
    }));

  return ok({ routes, updatedAt: nowISO() }, undefined, CACHE_SEC, SWR_SEC);
}
