import { ok, fail, nowISO, mapWithConcurrency } from "@/lib/fetcher";
import { fetchGbisPositions } from "@/lib/gbisLocation";
import { fetchBusPositions } from "@/lib/tago";
import { isInsideUiwang } from "@/lib/geo";
import type { BusPositionsPayload } from "@/lib/types";

export const dynamic = "force-dynamic";

/** 실시간 버스 위치 CDN 캐시 (10초 신선 + 2초 SWR — 동시 접속 병합은 유지하면서 체감 지연 최소화) */
const CACHE_SEC = 10;
const SWR_SEC = 2;

const EMPTY: BusPositionsPayload = {
  routeId: "",
  routeName: "",
  positions: [],
  cityName: "",
  source: "gbis",
  unresolved: 0,
  updatedAt: "",
};

const MAX_ROUTES = 8;

export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const many = sp.get("routes");
  if (many) return manyRoutes(many);

  const routeId = (sp.get("routeId") ?? "").replace(/[^0-9]/g, "").slice(0, 20);
  const routeName = (sp.get("routeName") ?? "").slice(0, 40);

  if (!routeId) return fail(EMPTY, "노선 정보가 없습니다.");

  const dataKey = process.env.GBIS_SERVICE_KEY;
  const ggKey = process.env.GG_DATA_KEY;
  const base = { ...EMPTY, routeId, routeName };

  if (!dataKey) return fail(base, "버스 인증키가 설정되지 않았습니다.");

  if (ggKey) {
    try {
      const r = await fetchGbisPositions(dataKey, ggKey, routeId);
      if (r.positions.length > 0) {
        return ok(
          {
            routeId,
            routeName,
            positions: r.positions,
            cityName: "",
            source: "gbis" as const,
            unresolved: r.unresolved,
            updatedAt: nowISO(),
          } satisfies BusPositionsPayload,
          r.unresolved > 0
            ? `${r.unresolved}대는 수도권 밖 구간이라 위치를 표시하지 않았습니다.`
            : undefined,
          CACHE_SEC,
          SWR_SEC,
        );
      }
    } catch (e) {
      console.error("[bus-positions:gbis]", e);
    }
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

  // 동시 2노선씩 제한해 GBIS/TAGO 초당 세션 한도(99) 충돌을 막는다 (각 노선은 L1+L2 공용 캐시로 보호됨)
  const resolved = await mapWithConcurrency(
    wanted,
    2,
    async (r): Promise<BusPositionsPayload | null> => {
      if (ggKey) {
        try {
          const g = await fetchGbisPositions(dataKey, ggKey, r.id);
          if (g.positions.length > 0) {
            return {
              routeId: r.id,
              routeName: r.name,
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
      }
      try {
        const t = await fetchBusPositions(dataKey, r.id);
        if (!t) return null;
        return {
          routeId: r.id,
          routeName: r.name,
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
