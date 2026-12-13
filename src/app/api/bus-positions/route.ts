import { ok, fail, nowISO, mapWithConcurrency } from "@/lib/fetcher";
import { fetchWithSharedCache } from "@/lib/sharedCache";
import { fetchGbisPositions } from "@/lib/gbisLocation";
import { fetchBusPositions } from "@/lib/tago";
import { isInsideUiwang } from "@/lib/geo";
import { UIWANG_BUS_ROUTES } from "@/lib/uiwangTransitData";
import type { BusFleetPayload, BusPositionsPayload } from "@/lib/types";

export const dynamic = "force-dynamic";

/** 단일·선택 노선 실시간 위치 CDN 캐시 */
const CACHE_SEC = 10;
const SWR_SEC = 2;

/** 전 시내(107노선) 통합 스냅샷 CDN 캐시 — 모든 동시 접속자가 1개의 스냅샷을 공유한다 */
const ALL_CACHE_SEC = 25;
const ALL_SWR_SEC = 20;

const ROUTE_CAT_MAP = new Map(UIWANG_BUS_ROUTES.map((r) => [r.id, r.category]));

/**
 * 전체 노선 중 현재 운행 차량이 0대(막차 종료·출퇴근/통학 전용 등)로 확인된 노선의
 * 재조회 쿨다운(4분). 비운행 노선 반복 호출을 줄여 data.go.kr 일일 한도를 보호한다.
 */
const EMPTY_ROUTE_COOLDOWN_MS = 4 * 60_000;
const emptyRouteUntil = new Map<string, number>();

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
    const r = await fetchGbisPositions(dataKey, ggKey, routeId);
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
          updatedAt: nowISO(),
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
        updatedAt: nowISO(),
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
 * 의왕시 경유 전체 107개 노선(마을·시내·광역/직행·공항) 실시간 버스 위치 통합 조회.
 *
 * - L1 + L2 Neon 공용 캐시(30초 신선 · 15분 만료 폴백) + CDN(25초)으로 다중 접속 시에도
 *   상류 호출을 1회로 병합한다.
 * - GBIS v2 를 우선 사용하고(마을버스 포함 전 노선 지원), 장애 시 TAGO 로 자동 폴백한다.
 */
async function allUiwangRoutes() {
  const dataKey = process.env.GBIS_SERVICE_KEY;
  if (!dataKey) {
    return fail(
      { routes: [], totalRoutes: UIWANG_BUS_ROUTES.length, totalBuses: 0, updatedAt: "" } satisfies BusFleetPayload,
      "버스 인증키가 설정되지 않았습니다.",
    );
  }

  try {
    const cached = await fetchWithSharedCache<BusFleetPayload>({
      key: "uiwang:fleet:all:v1",
      ttlMs: 30_000,
      staleMaxMs: 15 * 60_000,
      failCooldownMs: 15_000,
      fetcher: async () => {
        const now = Date.now();
        const activeTargets = UIWANG_BUS_ROUTES.filter(
          (r) => (emptyRouteUntil.get(r.id) ?? 0) <= now,
        );
        const targets = activeTargets.length > 0 ? activeTargets : [...UIWANG_BUS_ROUTES];
        const ts = nowISO();

        let gbisFailures = 0;
        const resolved = await mapWithConcurrency(
          targets,
          8,
          async (r): Promise<BusPositionsPayload | null> => {
            // 1) GBIS v2 (마을버스·시내·광역·공항 전 노선 지원, 정적 496정류소 좌표 즉시 매핑)
            if (gbisFailures < 6) {
              try {
                const g = await fetchGbisPositions(dataKey, undefined, r.id, {
                  uiwangOnlyMap: true,
                  ttlMs: 25_000,
                });
                if ((g.totalRaw ?? g.positions.length) === 0) {
                  emptyRouteUntil.set(r.id, now + EMPTY_ROUTE_COOLDOWN_MS);
                  return null;
                }
                const inUiwang = g.positions.filter((p) => isInsideUiwang(p.lat, p.lng));
                if (inUiwang.length === 0) return null;
                return {
                  routeId: r.id,
                  routeName: r.name,
                  category: r.category,
                  positions: inUiwang,
                  cityName: "",
                  source: "gbis" as const,
                  unresolved: g.unresolved,
                  updatedAt: ts,
                };
              } catch {
                gbisFailures++;
              }
            }

            // 2) TAGO 자동 폴백 (GBIS 일시 제한/장애 시 시내·광역 노선 유지)
            try {
              const t = await fetchBusPositions(dataKey, r.id);
              if (!t) return null;
              if (t.positions.length === 0) {
                emptyRouteUntil.set(r.id, now + EMPTY_ROUTE_COOLDOWN_MS);
                return null;
              }
              const inUiwang = t.positions.filter((p) => isInsideUiwang(p.lat, p.lng));
              if (inUiwang.length === 0) return null;
              return {
                routeId: r.id,
                routeName: r.name,
                category: r.category,
                positions: inUiwang,
                cityName: t.cityName,
                source: "tago" as const,
                unresolved: 0,
                updatedAt: ts,
              };
            } catch {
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
        if (totalBuses === 0 && gbisFailures >= 6) {
          throw new Error("의왕 버스 위치 상류 API 가 일시적으로 응답하지 않습니다.");
        }

        return {
          value: {
            routes,
            totalRoutes: UIWANG_BUS_ROUTES.length,
            totalBuses,
            updatedAt: ts,
          },
        };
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
            updatedAt: nowISO(),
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
          updatedAt: nowISO(),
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
