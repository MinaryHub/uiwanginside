import fs from "node:fs";
import path from "node:path";
import { timedFetch, ok, fail, normalizeServiceKey, asArray, mapWithConcurrency } from "@/lib/fetcher";
import { fetchWithSharedCache } from "@/lib/sharedCache";
import { isInsideUiwang, flatMetres } from "@/lib/geo";
import { MAX_SEGMENT_GAP_M } from "@/lib/busPath";

export const dynamic = "force-dynamic";

const GBIS = "https://apis.data.go.kr/6410000/busrouteservice/v2/getBusRouteLineListv2";
const CACHE_SEC = 24 * 60 * 60;
const MARGIN_M = 1_200;
const THIN_M = 10;
const MAX_ROUTES_PER_REQ = 120;

let staticRoutesCache: Record<string, [number, number][][]> | null = null;

function getStaticBusRoutes(): Record<string, [number, number][][]> {
  if (staticRoutesCache) return staticRoutesCache;
  try {
    const file = path.join(process.cwd(), "public", "geo", "uiwang-bus-routes.json");
    const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as {
      routes?: Record<string, [number, number][][]>;
    };
    staticRoutesCache = parsed.routes ?? {};
  } catch {
    staticRoutesCache = {};
  }
  return staticRoutesCache;
}

interface Pt {
  lineSeq: number;
  x: number;
  y: number;
}

/**
 * 노선별 실제 도로 폴리라인을 연속 구간(LatLng[][])으로 분리해 24시간 공용 캐시한다.
 *
 * 의왕시 경계 밖으로 나갔다가 다시 돌아오는 왕복·순환 노선에서 경계 밖 점을
 * 빼고 하나의 배열로 이어 붙이면 직선 점프(600m~1.8km)가 생겨 버스가 건물 위를
 * 가로질러 움직인다. 인덱스·거리 불연속 지점에서 별도 구간으로 끊어 저장한다.
 */
async function fetchPathSegments(key: string, routeId: string): Promise<[number, number][][]> {
  const cached = await fetchWithSharedCache<[number, number][][]>({
    key: `bus-route:v2:${routeId}`,
    ttlMs: CACHE_SEC * 1000,
    staleMaxMs: 7 * 24 * 3600_000,
    failCooldownMs: 120_000,
    provider: "gbis",
    fetcher: async () => {
      const res = await timedFetch(
        `${GBIS}?serviceKey=${normalizeServiceKey(key)}&routeId=${routeId}&format=json`,
        {},
        10_000,
      );
      if (!res.ok) throw new Error(`gbis ${res.status}`);
      const json = await res.json();
      const code = json?.response?.msgHeader?.resultCode;
      if (code !== 0 && code !== "0") {
        throw new Error(`${code}: ${json?.response?.msgHeader?.resultMessage ?? ""}`);
      }
      const raw = asArray<Pt>(json?.response?.msgBody?.busRouteLineList);

      const ordered = raw
        .slice()
        .sort((a, b) => a.lineSeq - b.lineSeq)
        .map((p) => [Number(p.y), Number(p.x)] as [number, number])
        .filter(([lat, lng]) => Number.isFinite(lat) && Number.isFinite(lng));

      const keepIdx = new Set<number>();
      ordered.forEach((p, i) => {
        if (isInsideUiwang(p[0], p[1])) keepIdx.add(i);
      });
      const near = new Set(keepIdx);
      for (const i of keepIdx) {
        for (let j = i - 1; j >= 0; j--) {
          if (flatMetres(ordered[i][0], ordered[i][1], ordered[j][0], ordered[j][1]) > MARGIN_M) break;
          near.add(j);
        }
        for (let j = i + 1; j < ordered.length; j++) {
          if (flatMetres(ordered[i][0], ordered[i][1], ordered[j][0], ordered[j][1]) > MARGIN_M) break;
          near.add(j);
        }
      }

      const segments: [number, number][][] = [];
      let cur: [number, number][] = [];
      let prevKeptIdx = -1;

      const flush = () => {
        if (cur.length >= 2) segments.push(cur);
        cur = [];
      };

      for (let i = 0; i < ordered.length; i++) {
        if (!near.has(i)) {
          flush();
          prevKeptIdx = -1;
          continue;
        }
        const p: [number, number] = [
          Number(ordered[i][0].toFixed(6)),
          Number(ordered[i][1].toFixed(6)),
        ];
        if (prevKeptIdx >= 0 && i !== prevKeptIdx + 1) {
          flush();
        }
        const prev = cur[cur.length - 1];
        if (prev && flatMetres(prev[0], prev[1], p[0], p[1]) > MAX_SEGMENT_GAP_M) {
          flush();
        }
        const last = cur[cur.length - 1];
        if (!last || flatMetres(last[0], last[1], p[0], p[1]) > THIN_M) {
          cur.push(p);
        }
        prevKeptIdx = i;
      }
      flush();

      return { value: segments };
    },
  });
  return cached.value;
}

export async function GET(req: Request) {
  const ids = [
    ...new Set(
      (new URL(req.url).searchParams.get("routeIds") ?? "")
        .split(",")
        .map((s) => s.replace(/[^0-9]/g, ""))
        .filter(Boolean),
    ),
  ]
    .sort()
    .slice(0, MAX_ROUTES_PER_REQ);

  if (ids.length === 0) return ok({ paths: {} }, undefined, CACHE_SEC);

  // 1) 의왕시 107개 전체 노선 정적 OSM 도로 선형에서 0ms·무할당으로 즉시 응답
  const staticRoutes = getStaticBusRoutes();
  const paths: Record<string, [number, number][][]> = {};
  const missingIds: string[] = [];
  for (const id of ids) {
    const segs = staticRoutes[id];
    if (segs && segs.length > 0) {
      paths[id] = segs;
    } else {
      missingIds.push(id);
    }
  }

  // 2) 카탈로그 외 노선만 GBIS 실시간 노선선 조회 (동시성 2로 429 방어)
  if (missingIds.length > 0) {
    const key = process.env.GBIS_SERVICE_KEY;
    if (!key && Object.keys(paths).length === 0) {
      return fail({ paths: {} }, "버스 인증키가 설정되지 않았습니다.");
    }
    if (key) {
      const results = await mapWithConcurrency(missingIds, 2, async (id) => {
        try {
          return [id, await fetchPathSegments(key, id)] as const;
        } catch {
          return [id, [] as [number, number][][]] as const;
        }
      });
      for (const [id, segs] of results) {
        if (segs.length > 0) paths[id] = segs;
      }
    }
  }

  // 빈 응답 또는 부분 실패 응답을 24시간 CDN 캐시로 굳히는 장애 방지
  const resolvedCount = Object.keys(paths).length;
  const cacheSec =
    resolvedCount === ids.length ? CACHE_SEC : resolvedCount > 0 ? 60 : 0;
  return ok({ paths }, undefined, cacheSec);
}
