import { after } from "next/server";
import {
  ok,
  fail,
  nowISO,
  mapWithConcurrency,
  kstDateParts,
  isDailyQuotaError,
  msUntilNextKstMidnight,
} from "@/lib/fetcher";
import { fetchWithSharedCache, peekSharedCache, writeSharedCache } from "@/lib/sharedCache";
import { fetchGbisPositions } from "@/lib/gbisLocation";
import { fetchBusPositions } from "@/lib/tago";
import {
  fetchFleetViaGbisArrivals,
  fetchSingleRouteViaGbisArrivals,
} from "@/lib/gbisArrivalFleet";
import { isInsideUiwang } from "@/lib/geo";
import { UIWANG_BUS_ROUTES, type UiwangBusRouteMeta } from "@/lib/uiwangTransitData";
import type { BusFleetPayload, BusPositionsPayload } from "@/lib/types";

export const dynamic = "force-dynamic";

/** 단일·선택 노선 실시간 위치 CDN 캐시 */
const CACHE_SEC = 10;
const SWR_SEC = 4;

/** 전 시내 통합 스냅샷 CDN 캐시 — 모든 동시 접속자가 1개의 스냅샷을 공유한다 */
const ALL_CACHE_SEC = 20;
const ALL_SWR_SEC = 12;

const ROUTE_CAT_MAP = new Map(UIWANG_BUS_ROUTES.map((r) => [r.id, r.category]));
const ROUTE_META_MAP = new Map(UIWANG_BUS_ROUTES.map((r) => [r.id, r]));

/**
 * 비운행 노선 재조회 쿨다운 (Neon L2 영속화 — 서버리스 콜드 스타트에서도 유지).
 * - 전체 노선에서 운행 차량 자체가 0대인 경우(막차 종료·비운행): 20분
 * - 운행은 하지만 의왕 경계 내부에 차량이 없는 경우: 광역/공항 5분 · 시내/마을 2.5분
 * - 방금까지 활성 노선이었으나 일시적으로 의왕을 벗어난 경우: 90초
 */
const EMPTY_ROUTE_COOLDOWN_MS = 20 * 60_000;
const OUTSIDE_EXPRESS_COOLDOWN_MS = 5 * 60_000;
const OUTSIDE_LOCAL_COOLDOWN_MS = 150_000;
const RECENTLY_ACTIVE_COOLDOWN_MS = 90_000;

/** 비활성 노선(Tier 2) 순환 탐침 배치 크기 (사이클당 소수 노선만 순환 확인해 호출 70% 절감) */
const PROBE_BATCH_SIZE = 8;

const FLEET_CACHE_KEY = "uiwang:fleet:all:v2";
const FLEET_META_KEY = "uiwang:fleet:meta:v1";
const FAST_CORE_ROUTE_COUNT = 12;

interface FleetMeta {
  /** 직전 스캔에서 의왕 경계 내 차량이 확인된 Tier 1 활성 노선 */
  activeIds: string[];
  /** 노선별 다음 재탐침 허용 시각 (Unix ms) */
  cooldownUntil: Record<string, number>;
  /** Tier 2 비활성 노선 순환 탐침 커서 */
  probeCursor: number;
  /** GBIS 위치 API 일일 한도(code 22) 소진 시 다음 KST 자정+5분까지 건너뛰기 */
  gbisQuotaUntil: number;
  /** TAGO 위치 API 일일 한도(code 22) 소진 시 다음 KST 자정+5분까지 건너뛰기 */
  tagoQuotaUntil: number;
  /** GBIS 도착정보 기반 폴백 일일 한도(code 22) 소진 시 다음 KST 자정+5분까지 건너뛰기 */
  arrivalQuotaUntil: number;
}

let memMeta: FleetMeta = {
  activeIds: [],
  cooldownUntil: {},
  probeCursor: 0,
  gbisQuotaUntil: 0,
  tagoQuotaUntil: 0,
  arrivalQuotaUntil: 0,
};

async function loadFleetMeta(): Promise<FleetMeta> {
  const hit = await peekSharedCache<FleetMeta>(FLEET_META_KEY, 24 * 3600_000);
  if (hit?.value) {
    memMeta = {
      activeIds: Array.isArray(hit.value.activeIds) ? hit.value.activeIds : [],
      cooldownUntil: hit.value.cooldownUntil ? { ...hit.value.cooldownUntil } : {},
      probeCursor: typeof hit.value.probeCursor === "number" ? hit.value.probeCursor : 0,
      gbisQuotaUntil: Math.max(memMeta.gbisQuotaUntil, hit.value.gbisQuotaUntil ?? 0),
      tagoQuotaUntil: Math.max(memMeta.tagoQuotaUntil, hit.value.tagoQuotaUntil ?? 0),
      arrivalQuotaUntil: Math.max(memMeta.arrivalQuotaUntil, hit.value.arrivalQuotaUntil ?? 0),
    };
  }
  return memMeta;
}

async function saveFleetMeta(meta: FleetMeta): Promise<void> {
  memMeta = meta;
  // 오래된 만료 쿨다운 키 정리해 JSONB 크기 최소화
  const now = Date.now();
  const pruned: Record<string, number> = {};
  for (const [k, until] of Object.entries(meta.cooldownUntil)) {
    if (until > now) pruned[k] = until;
  }
  const clean: FleetMeta = {
    activeIds: meta.activeIds,
    cooldownUntil: pruned,
    probeCursor: meta.probeCursor,
    gbisQuotaUntil: meta.gbisQuotaUntil > now ? meta.gbisQuotaUntil : 0,
    tagoQuotaUntil: meta.tagoQuotaUntil > now ? meta.tagoQuotaUntil : 0,
    arrivalQuotaUntil: meta.arrivalQuotaUntil > now ? meta.arrivalQuotaUntil : 0,
  };
  await writeSharedCache(FLEET_META_KEY, clean, 24 * 3600_000, true);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** 심야 저운행 시간대 (00:30 ~ 04:50 KST) — 자동 저빈도 전환 */
function isLateNightKst(): boolean {
  const { hhmm } = kstDateParts();
  return hhmm >= 30 && hhmm < 450;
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

  const now = Date.now();
  const skipGbis = memMeta.gbisQuotaUntil > now;
  const skipTago = memMeta.tagoQuotaUntil > now;
  const skipArrival = memMeta.arrivalQuotaUntil > now;

  if (!skipGbis) {
    try {
      const r = await fetchGbisPositions(dataKey, ggKey, routeId, { ttlMs: 12_000 });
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
      if (isDailyQuotaError(e)) {
        memMeta.gbisQuotaUntil = Date.now() + msUntilNextKstMidnight();
      }
      console.error("[bus-positions:gbis]", e);
    }
  }

  if (!skipTago) {
    try {
      const result = await fetchBusPositions(dataKey, routeId, { ttlMs: 15_000 });
      if (result && result.positions.length > 0) {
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
      }
    } catch (e) {
      if (isDailyQuotaError(e)) {
        memMeta.tagoQuotaUntil = Date.now() + msUntilNextKstMidnight();
      }
      console.error("[bus-positions:tago]", e);
    }
  }

  if (!skipArrival) {
    try {
      const arr = await fetchSingleRouteViaGbisArrivals(dataKey, routeId);
      if (arr?.quotaExceeded) {
        memMeta.arrivalQuotaUntil = Date.now() + msUntilNextKstMidnight();
      }
      if (arr && arr.positions.length > 0) {
        return ok(
          {
            routeId,
            routeName,
            category,
            positions: arr.positions,
            cityName: "",
            source: "gbis" as const,
            unresolved: 0,
            observedAt: arr.observedAt,
            updatedAt: new Date(arr.observedAt).toISOString(),
          } satisfies BusPositionsPayload,
          undefined,
          CACHE_SEC,
          SWR_SEC,
        );
      }
    } catch (e) {
      console.error("[bus-positions:arrival]", e);
    }
  }

  return fail(base, "지금 이 노선의 위치 정보를 찾지 못했습니다.");
}

/**
 * 의왕시 경유 전체 노선(마을·시내·광역/직행·공항) 실시간 버스 위치 3단계 차등 동기화.
 *
 * - Tier 1 (의왕 시내 활성 노선 ~25~35개): 매 25초마다 실시간 갱신해 화면 보는 내내 동기화 유지
 * - Tier 2 (비활성·관외 노선 ~70개): 매 사이클 8개씩만 순환 탐침하고 쿨다운을 Neon L2 에 영속화
 * - Tier 3 (심야 00:30~04:50 KST): TTL 2분으로 자동 감속
 * - GBIS code 22(일일 한도 소진) 감지 시 다음 KST 자정까지 즉시 TAGO 직행(헛호출 0건) + TAGO DB 왕복 생략
 */
let bgFullScanRunning = false;

function sortByRoutePriority(routes: readonly UiwangBusRouteMeta[]): UiwangBusRouteMeta[] {
  return [...routes].sort((a, b) => {
    const score = (x: UiwangBusRouteMeta) =>
      (x.category === "city" || x.category === "village" ? 100 : 0) +
      Math.min(80, x.seq.length);
    return score(b) - score(a);
  });
}

/** Tier 1 활성 노선 전부 + Tier 2 비활성 노선 순환 탐침 배치를 선별한다 */
function selectTieredTargets(
  meta: FleetMeta,
  now: number,
  fullDiscovery = false,
): { targets: UiwangBusRouteMeta[]; nextCursor: number } {
  const serviceEligible = sortByRoutePriority(
    UIWANG_BUS_ROUTES.filter((r) => !isOutsideServiceWindow(r)),
  );
  const pool = serviceEligible.length > 0 ? serviceEligible : sortByRoutePriority(UIWANG_BUS_ROUTES);

  if (fullDiscovery || meta.activeIds.length === 0) {
    const eligible = pool.filter((r) => (meta.cooldownUntil[r.id] ?? 0) <= now);
    return { targets: eligible.length > 0 ? eligible : pool.slice(0, FAST_CORE_ROUTE_COUNT), nextCursor: 0 };
  }

  // Tier 1: 직전 스냅샷에서 의왕 내부 버스가 확인된 모든 활성 노선 (실시간 유지)
  const activeSet = new Set<string>();
  const targets: UiwangBusRouteMeta[] = [];
  for (const id of meta.activeIds) {
    const r = ROUTE_META_MAP.get(id);
    if (r && !isOutsideServiceWindow(r) && !activeSet.has(id)) {
      activeSet.add(id);
      targets.push(r);
    }
  }

  // Tier 2: 나머지 비활성 노선 중 쿨다운이 끝난 후보에서 소수 배치만 순환 탐침
  const inactiveReady = pool.filter(
    (r) => !activeSet.has(r.id) && (meta.cooldownUntil[r.id] ?? 0) <= now,
  );
  const batchSize = isLateNightKst() ? 4 : PROBE_BATCH_SIZE;
  let cursor = inactiveReady.length > 0 ? meta.probeCursor % inactiveReady.length : 0;
  const pickCount = Math.min(batchSize, inactiveReady.length);
  for (let i = 0; i < pickCount; i++) {
    targets.push(inactiveReady[(cursor + i) % inactiveReady.length]);
  }
  cursor = inactiveReady.length > 0 ? (cursor + pickCount) % inactiveReady.length : 0;

  return { targets, nextCursor: cursor };
}

async function scanFleetTargets(
  dataKey: string,
  targets: UiwangBusRouteMeta[],
  meta: FleetMeta,
  now: number,
  concurrency: number,
  pacingMs: number,
): Promise<{ payload: BusFleetPayload; meta: FleetMeta; usedArrivalFallback: boolean }> {
  const prevActiveSet = new Set(meta.activeIds);
  const nextCooldown: Record<string, number> = { ...meta.cooldownUntil };
  let gbisQuotaUntil = meta.gbisQuotaUntil;
  let tagoQuotaUntil = meta.tagoQuotaUntil;
  let arrivalQuotaUntil = meta.arrivalQuotaUntil;
  let gbisFailures = gbisQuotaUntil > now ? 99 : 0;
  let tagoFailures = tagoQuotaUntil > now ? 99 : 0;

  // 0) GBIS 위치·TAGO 위치가 모두 당일 한도 소진 상태면 헛호출 없이 즉시 도착정보 허브 18곳으로 복원한다
  if (gbisQuotaUntil > now && tagoQuotaUntil > now && arrivalQuotaUntil <= now) {
    const arr = await fetchFleetViaGbisArrivals(dataKey);
    if (arr.quotaExceeded) {
      arrivalQuotaUntil = Date.now() + msUntilNextKstMidnight();
    }
    const nextMeta: FleetMeta = {
      activeIds: arr.activeIds.length > 0 ? arr.activeIds : meta.activeIds,
      cooldownUntil: nextCooldown,
      probeCursor: meta.probeCursor,
      gbisQuotaUntil,
      tagoQuotaUntil,
      arrivalQuotaUntil,
    };
    if (arr.payload.totalBuses === 0 && arr.quotaExceeded) {
      await saveFleetMeta(nextMeta);
      throw new Error("의왕 버스 위치 상류 API 일일 한도가 모두 소진되었습니다.");
    }
    return { payload: arr.payload, meta: nextMeta, usedArrivalFallback: true };
  }

  const resolved = await mapWithConcurrency(
    targets,
    concurrency,
    async (r): Promise<BusPositionsPayload | null> => {
      if (pacingMs > 0) await sleep(pacingMs);

      // 1) GBIS v2 (당일 한도 소진 상태면 즉시 건너뛰어 헛호출·지연 제거)
      if (gbisFailures < 3 && gbisQuotaUntil <= now) {
        try {
          const g = await fetchGbisPositions(dataKey, undefined, r.id, {
            uiwangOnlyMap: true,
            ttlMs: 22_000,
          });
          if ((g.totalRaw ?? g.positions.length) === 0) {
            nextCooldown[r.id] = now + EMPTY_ROUTE_COOLDOWN_MS;
            return null;
          }
          const inUiwang = g.positions.filter((p) => isInsideUiwang(p.lat, p.lng));
          if (inUiwang.length === 0) {
            nextCooldown[r.id] =
              now +
              (prevActiveSet.has(r.id)
                ? RECENTLY_ACTIVE_COOLDOWN_MS
                : r.category === "express" || r.category === "airport"
                  ? OUTSIDE_EXPRESS_COOLDOWN_MS
                  : OUTSIDE_LOCAL_COOLDOWN_MS);
            return null;
          }
          delete nextCooldown[r.id];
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
        } catch (err) {
          if (isDailyQuotaError(err)) {
            gbisQuotaUntil = Date.now() + msUntilNextKstMidnight();
            gbisFailures = 99;
          } else {
            gbisFailures++;
          }
        }
      }

      // 2) TAGO 자동 폴백 (useDb: false 로 노선별 Neon DB 왕복 제거, code 22 시 자정까지 우회)
      if (tagoFailures >= 4 || tagoQuotaUntil > now) return null;
      try {
        await sleep(95);
        const t = await fetchBusPositions(dataKey, r.id, { useDb: false, ttlMs: 22_000 });
        if (!t) {
          nextCooldown[r.id] = now + EMPTY_ROUTE_COOLDOWN_MS;
          return null;
        }
        if (t.positions.length === 0) {
          nextCooldown[r.id] = now + EMPTY_ROUTE_COOLDOWN_MS;
          return null;
        }
        const inUiwang = t.positions.filter((p) => isInsideUiwang(p.lat, p.lng));
        if (inUiwang.length === 0) {
          nextCooldown[r.id] =
            now +
            (prevActiveSet.has(r.id)
              ? RECENTLY_ACTIVE_COOLDOWN_MS
              : r.category === "express" || r.category === "airport"
                ? OUTSIDE_EXPRESS_COOLDOWN_MS
                : OUTSIDE_LOCAL_COOLDOWN_MS);
          return null;
        }
        delete nextCooldown[r.id];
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
      } catch (err) {
        if (isDailyQuotaError(err)) {
          tagoQuotaUntil = Date.now() + msUntilNextKstMidnight();
          tagoFailures = 99;
        } else {
          tagoFailures++;
        }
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

  // 3) GBIS 위치 + TAGO 위치가 모두 실패/할당량 초과해 0대이면 별도 할당량의 GBIS 도착정보 허브(18곳)로 즉시 복원
  if (totalBuses === 0 && (gbisFailures >= 3 || tagoFailures >= 4)) {
    if (arrivalQuotaUntil <= now) {
      const arr = await fetchFleetViaGbisArrivals(dataKey);
      if (arr.quotaExceeded) {
        arrivalQuotaUntil = Date.now() + msUntilNextKstMidnight();
      }
      const nextMeta: FleetMeta = {
        activeIds: arr.activeIds.length > 0 ? arr.activeIds : meta.activeIds,
        cooldownUntil: nextCooldown,
        probeCursor: meta.probeCursor,
        gbisQuotaUntil,
        tagoQuotaUntil,
        arrivalQuotaUntil,
      };
      if ((arr.payload.totalBuses ?? 0) > 0 || !arr.quotaExceeded) {
        return { payload: arr.payload, meta: nextMeta, usedArrivalFallback: true };
      }
      await saveFleetMeta(nextMeta);
    }
    throw new Error("의왕 버스 위치 상류 API 가 일시적으로 응답하지 않습니다.");
  }

  const obsTimes = routes
    .map((r) => r.observedAt)
    .filter((t): t is number => typeof t === "number" && Number.isFinite(t));
  const observedAt =
    obsTimes.length > 0
      ? Math.round(obsTimes.reduce((a, b) => a + b, 0) / obsTimes.length)
      : Date.now();

  const nextMeta: FleetMeta = {
    activeIds: routes.map((r) => r.routeId),
    cooldownUntil: nextCooldown,
    probeCursor: meta.probeCursor,
    gbisQuotaUntil,
    tagoQuotaUntil,
    arrivalQuotaUntil,
  };

  return {
    payload: {
      routes,
      totalRoutes: UIWANG_BUS_ROUTES.length,
      totalBuses,
      observedAt,
      updatedAt: new Date(observedAt).toISOString(),
    },
    meta: nextMeta,
    usedArrivalFallback: false,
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
    const nightMode = isLateNightKst();
    const fleetTtlMs = nightMode ? 120_000 : 25_000;
    const arrivalTtlMs = nightMode ? 120_000 : 35_000;
    const cdnSec = nightMode ? 60 : ALL_CACHE_SEC;

    // 1) 완전 콜드 스타트(L1·L2 캐시가 1시간 이상 비어 있을 때만) 핵심 12개 노선(또는 도착정보 허브 18곳)을
    //    ~1초 내 즉시 반환하고, 부분 스캔일 때만 나머지 전체 노선을 after() 백그라운드로 채운다.
    const existing = await peekSharedCache<BusFleetPayload>(FLEET_CACHE_KEY, 60 * 60_000);
    if (!existing) {
      const now = Date.now();
      const meta = await loadFleetMeta();
      const { targets: allTargets } = selectTieredTargets(meta, now, true);
      const coreTargets = allTargets.slice(0, FAST_CORE_ROUTE_COUNT);
      const fast = await scanFleetTargets(dataKey, coreTargets, meta, now, 6, 15);
      const seedTtl = fast.usedArrivalFallback ? arrivalTtlMs : 8_000;
      await writeSharedCache(FLEET_CACHE_KEY, fast.payload, seedTtl);
      await saveFleetMeta(fast.meta);

      // 도착정보 허브 18곳으로 이미 전 시내를 복원했으면 중복 백그라운드 풀스캔을 생략한다
      if (!fast.usedArrivalFallback && !bgFullScanRunning && allTargets.length > FAST_CORE_ROUTE_COUNT) {
        bgFullScanRunning = true;
        after(async () => {
          try {
            const full = await scanFleetTargets(dataKey, allTargets, fast.meta, Date.now(), 5, 30);
            if ((full.payload.totalBuses ?? 0) > 0) {
              await writeSharedCache(
                FLEET_CACHE_KEY,
                full.payload,
                full.usedArrivalFallback ? arrivalTtlMs : fleetTtlMs,
              );
              await saveFleetMeta(full.meta);
            }
          } catch (e) {
            console.warn("[bus-positions:bg-full]", e instanceof Error ? e.message : e);
          } finally {
            bgFullScanRunning = false;
          }
        });
      }

      return ok(
        fast.payload,
        undefined,
        fast.usedArrivalFallback ? cdnSec : 6,
        fast.usedArrivalFallback ? ALL_SWR_SEC : 8,
      );
    }

    // 2) 캐시가 있으면 0~50ms 내 즉시 반환하고, 만료 시 Neon 원자적 리스 하에 단 1개 인스턴스만
    //    Tier 1(활성 노선) + Tier 2(소수 순환 탐침 배치)를 백그라운드 갱신한다.
    const cached = await fetchWithSharedCache<BusFleetPayload>({
      key: FLEET_CACHE_KEY,
      ttlMs: fleetTtlMs,
      staleWhileRevalidateMs: 60 * 60_000,
      scheduleBackground: (task) => after(() => task.then(() => undefined, () => undefined)),
      staleMaxMs: 6 * 60 * 60_000,
      failCooldownMs: 20_000,
      fetcher: async () => {
        const now = Date.now();
        const meta = await loadFleetMeta();
        const { targets, nextCursor } = selectTieredTargets(meta, now, false);
        const res = await scanFleetTargets(
          dataKey,
          targets,
          { ...meta, probeCursor: nextCursor },
          now,
          5,
          30,
        );
        await saveFleetMeta(res.meta);
        return {
          value: res.payload,
          customTtlMs: res.usedArrivalFallback ? arrivalTtlMs : fleetTtlMs,
        };
      },
    });

    return ok(
      cached.value,
      cached.stale ? "실시간 버스 서버가 혼잡해 직전 위치 스냅샷을 표시합니다." : undefined,
      cached.stale ? 15 : cdnSec,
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
