import { timedFetch, ok, fail, normalizeServiceKey, asArray, mapWithConcurrency } from "@/lib/fetcher";
import { fetchWithSharedCache } from "@/lib/sharedCache";
import { isInsideUiwang, flatMetres } from "@/lib/geo";
import { MAX_SEGMENT_GAP_M } from "@/lib/busPath";

export const dynamic = "force-dynamic";

const GBIS = "https://apis.data.go.kr/6410000/busrouteservice/v2/getBusRouteLineListv2";
const CACHE_SEC = 24 * 60 * 60;
const MARGIN_M = 1_200;
const THIN_M = 10;
const MAX_ROUTES_PER_REQ = 48;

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

  const key = process.env.GBIS_SERVICE_KEY;
  if (!key) return fail({ paths: {} }, "버스 인증키가 설정되지 않았습니다.");

  const results = await mapWithConcurrency(ids, 6, async (id) => {
    try {
      return [id, await fetchPathSegments(key, id)] as const;
    } catch {
      return [id, [] as [number, number][][]] as const;
    }
  });
  const paths: Record<string, [number, number][][]> = {};
  for (const [id, segs] of results) {
    if (segs.length > 0) paths[id] = segs;
  }
  return ok({ paths }, undefined, CACHE_SEC);
}
