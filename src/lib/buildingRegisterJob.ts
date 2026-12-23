import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  matchRegister,
  parseRegisterItem,
  squash,
  type BuildingFloorsPayload,
  type BuildingLot,
  type FootprintInfo,
  type RegisterRow,
} from "./buildingRegister";
import { decodeRing, type CompactBuildingsPayload } from "./buildings3d";
import { ensureSchema, getSql, hasDb } from "./db";
import { asArray, normalizeServiceKey, parseDataGoKr, retryTransient, timedFetch } from "./fetcher";

/**
 * 건축물대장 층수 수집 — 여러 요청에 나눠 이어 달린다.
 *
 *   1. 건물 5,800여 동의 지번·도로명을 카카오로 알아낸다 (건물 자료가 바뀌지 않는 한 한 번)
 *   2. 법정동마다 건축물대장 표제부를 모두 받는다 (한 달마다 새로)
 *   3. 짝지어 결과를 저장한다
 *
 * 전부 몇 분 걸려 한 요청에 끝낼 수 없다. /api/building-floors 응답을 보낸 뒤 한 구간씩 진행하고
 * 중간 결과를 DB 에 남긴다. 리스를 잡은 인스턴스 하나만 일해 공공 API 를 겹쳐 부르지 않는다.
 */

const REGISTER_URL = "https://apis.data.go.kr/1613000/BldRgstHubService/getBrTitleInfo";
const SIGUNGU = "41430";
/** 고천동 — 활용신청 여부만 확인할 때 쓴다 */
const PROBE_BJDONG = "10100";
const DAY = 86_400_000;
const REGISTER_TTL = 30 * DAY;
const PAGE_SIZE = 100;

export const NOT_REGISTERED =
  "건축HUB 건축물대장정보 서비스 활용신청이 안 되어 있습니다 — data.go.kr 에서 신청 필요 (승인 후 1~2시간 반영)";

export const registerKey = () => process.env.BUILDING_SERVICE_KEY || process.env.KMA_SERVICE_KEY;

/* ── 저장소 ─────────────────────────────────────────────────── */

const PREFIX = "bldg-register:v1:";
const memory = new Map<string, unknown>();

async function load<T>(key: string): Promise<T | null> {
  if (!hasDb()) return (memory.get(key) as T | undefined) ?? null;
  await ensureSchema();
  const rows = (await getSql()`SELECT payload FROM api_cache WHERE key = ${PREFIX + key}`) as { payload: T }[];
  return rows[0]?.payload ?? null;
}

async function save(key: string, value: unknown): Promise<void> {
  if (!hasDb()) {
    memory.set(key, value);
    return;
  }
  await getSql()`
    INSERT INTO api_cache (key, payload, at, expires_at)
    VALUES (${PREFIX + key}, ${JSON.stringify(value)}::jsonb, now(), now() + interval '400 days')
    ON CONFLICT (key) DO UPDATE SET payload = EXCLUDED.payload, at = now(), expires_at = EXCLUDED.expires_at
  `;
}

/** 한 번에 한 인스턴스만 일한다. until 이 지나야 다음 차례가 온다 */
async function acquire(seconds: number): Promise<boolean> {
  if (!hasDb()) {
    if (Number(memory.get("lease") ?? 0) > Date.now()) return false;
    memory.set("lease", Date.now() + seconds * 1000);
    return true;
  }
  await ensureSchema();
  const rows = (await getSql()`
    INSERT INTO api_cache (key, payload, expires_at, refreshing_until)
    VALUES (${PREFIX + "lease"}, '{}'::jsonb, now() + interval '400 days', now() + make_interval(secs => ${seconds}))
    ON CONFLICT (key) DO UPDATE SET refreshing_until = EXCLUDED.refreshing_until
    WHERE api_cache.refreshing_until IS NULL OR api_cache.refreshing_until < now()
    RETURNING key
  `) as unknown[];
  return rows.length > 0;
}

/** 다음 차례를 seconds 초 뒤로 정한다 (0 이면 바로) */
async function release(seconds: number): Promise<void> {
  if (!hasDb()) {
    memory.set("lease", Date.now() + seconds * 1000);
    return;
  }
  await getSql()`
    UPDATE api_cache SET refreshing_until = now() + make_interval(secs => ${seconds})
    WHERE key = ${PREFIX + "lease"}
  `;
}

/* ── 건물 자료 ───────────────────────────────────────────────── */

interface Footprints {
  release: string;
  info: FootprintInfo[];
  /** 건물 안쪽의 한 점 [lng, lat] */
  points: [number, number][];
}

let footprints: Promise<Footprints> | null = null;

/** ㄱ·ㄷ자 건물은 중심이 건물 밖(옆 필지)일 수 있어, 그때는 가로로 잘라 가장 긴 안쪽 구간의 가운데를 쓴다 */
export function interiorPoint(ring: readonly [number, number][]): [number, number] {
  let a2 = 0;
  let cx = 0;
  let cy = 0;
  const [ox, oy] = ring[0];
  for (let i = 0; i < ring.length - 1; i++) {
    const x0 = ring[i][0] - ox;
    const y0 = ring[i][1] - oy;
    const x1 = ring[i + 1][0] - ox;
    const y1 = ring[i + 1][1] - oy;
    const k = x0 * y1 - x1 * y0;
    a2 += k;
    cx += (x0 + x1) * k;
    cy += (y0 + y1) * k;
  }
  const center: [number, number] = a2 ? [ox + cx / (3 * a2), oy + cy / (3 * a2)] : [ox, oy];
  const cuts = (y: number) => {
    const xs: number[] = [];
    for (let i = 0; i < ring.length - 1; i++) {
      const [x0, y0] = ring[i];
      const [x1, y1] = ring[i + 1];
      if (y0 > y !== y1 > y) xs.push(x0 + ((y - y0) / (y1 - y0)) * (x1 - x0));
    }
    return xs.sort((p, q) => p - q);
  };
  const xs = cuts(center[1]);
  let best = center;
  let width = -1;
  for (let i = 0; i + 1 < xs.length; i += 2) {
    if (center[0] > xs[i] && center[0] < xs[i + 1]) return center;
    if (xs[i + 1] - xs[i] > width) {
      width = xs[i + 1] - xs[i];
      best = [(xs[i] + xs[i + 1]) / 2, center[1]];
    }
  }
  return best;
}

function ringAreaM2(ring: readonly [number, number][]): number {
  const [ox, oy] = ring[0];
  let a = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    a += (ring[i][0] - ox) * (ring[i + 1][1] - oy) - (ring[i + 1][0] - ox) * (ring[i][1] - oy);
  }
  return (Math.abs(a) / 2) * 88_650 * 111_132;
}

function loadFootprints(): Promise<Footprints> {
  footprints ??= (async () => {
    const file = path.join(process.cwd(), "public", "geo", "uiwang-buildings.json");
    const payload = JSON.parse(await readFile(file, "utf8")) as CompactBuildingsPayload;
    const rings = payload.buildings.map((b) => decodeRing(payload, b[0]));
    return {
      release: payload.release,
      info: payload.buildings.map((b, i) => ({
        area: ringAreaM2(rings[i]),
        name: (b[5] as string | undefined) ?? "",
        floors: b[3],
        apartment: b[2] === "a",
      })),
      points: rings.map(interiorPoint),
    };
  })().catch((e) => {
    footprints = null;
    throw e;
  });
  return footprints;
}

/* ── 외부 API ────────────────────────────────────────────────── */

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** 카카오가 호출량을 이유로 거절했다 — 429 말고 400 에 code -10 으로 답하기도 한다 */
const isKakaoLimit = (status: number, body: string) =>
  status === 429 || /"code"\s*:\s*-10\b|limit.*exceed|RequestThrottled/i.test(body);

/** 호출량과 무관하게 이 요청 자체를 거절했다 (HTTP 400) */
class KakaoRejected extends Error {}

async function kakao<T>(pathAndQuery: string): Promise<T[]> {
  for (let attempt = 0; ; attempt++) {
    const res = await timedFetch(
      `https://dapi.kakao.com/v2/local/geo/${pathAndQuery}`,
      { headers: { Authorization: `KakaoAK ${process.env.KAKAO_REST_KEY}` } },
      6_000,
    );
    if (res.ok) return ((await res.json()) as { documents?: T[] }).documents ?? [];
    const body = await res.text();
    // 초당 한도라면 잠깐 쉬면 풀린다
    if (attempt < 3 && isKakaoLimit(res.status, body)) {
      await sleep(700 * 2 ** attempt);
      continue;
    }
    const api = pathAndQuery.split(".")[0];
    const message = `카카오 ${api} HTTP ${res.status} — ${body.slice(0, 120)}`;
    throw res.status === 400 && !isKakaoLimit(res.status, body) ? new KakaoRejected(message) : new Error(message);
  }
}

async function lookupLot([lng, lat]: [number, number]): Promise<BuildingLot | null> {
  const [doc] = await kakao<{
    address?: Record<string, string> | null;
    road_address?: Record<string, string> | null;
  }>(`coord2address.json?x=${lng}&y=${lat}&input_coord=WGS84`);
  const a = doc?.address;
  if (!a?.region_3depth_name) return null;
  const r = doc?.road_address;
  const sub = Number(r?.sub_building_no) || 0;
  return {
    dong: a.region_3depth_name,
    lot: `${a.mountain_yn === "Y" ? 1 : 0}|${Number(a.main_address_no) || 0}|${Number(a.sub_address_no) || 0}`,
    road: r?.road_name ? `${squash(r.road_name)}|${Number(r.main_building_no) || 0}${sub ? `-${sub}` : ""}` : "",
  };
}

export async function fetchRegisterPage(
  bjdong: string,
  page: number,
  rows = PAGE_SIZE,
): Promise<{ total: number; items: Record<string, unknown>[] }> {
  const key = registerKey();
  if (!key) throw new Error("BUILDING_SERVICE_KEY / KMA_SERVICE_KEY 가 없습니다");
  return retryTransient(async () => {
    const res = await timedFetch(
      `${REGISTER_URL}?serviceKey=${normalizeServiceKey(key)}&sigunguCd=${SIGUNGU}&bjdongCd=${bjdong}` +
        `&numOfRows=${rows}&pageNo=${page}&_type=json`,
      {},
      12_000,
    );
    const text = await res.text();
    // 활용신청을 안 한 서비스는 403 이나 "등록되지 않은 서비스키"(30)·"접근 거부"(20)로 답한다
    if (res.status === 401 || res.status === 403 || /SERVICE_KEY_IS_NOT_REGISTERED|SERVICE_ACCESS_DENIED/.test(text)) {
      throw new Error(NOT_REGISTERED);
    }
    if (!res.ok) throw new Error(`건축물대장 HTTP ${res.status}`);
    const body = (parseDataGoKr(text) as {
      response?: { body?: { totalCount?: number | string; items?: { item?: unknown } | "" } };
    })?.response?.body;
    if (!body) throw new Error(`건축물대장 예상 밖 응답: ${text.slice(0, 80)}`);
    const items = body.items ? asArray(body.items.item as Record<string, unknown> | Record<string, unknown>[]) : [];
    return { total: Number(body.totalCount) || 0, items };
  }, "building-register");
}

/** 카카오 조회 간격 — 여덟 갈래가 각각 이만큼은 쉬어 초당 60번 안팎을 넘지 않는다 */
const KAKAO_GAP_MS = 110;

/** 법정동 이름 → 코드(시군구 뒤 5자리). 의왕시 법정동은 10100 부터 100 씩 이어진다 */
async function loadBjdongCodes(): Promise<Record<string, string>> {
  const saved = await load<Record<string, string>>("bjdong");
  if (saved) return saved;
  const codes: Record<string, string> = {};
  for (let n = 10100; n <= 11500; n += 100) {
    const { items } = await fetchRegisterPage(String(n), 1, 1);
    const name = /의왕시\s+(\S+동)(?=\s|$)/.exec(String(items[0]?.platPlc ?? ""))?.[1];
    if (name) codes[name] = String(n);
  }
  if (Object.keys(codes).length === 0) throw new Error("건축물대장에서 의왕시 법정동을 찾지 못했습니다");
  await save("bjdong", codes);
  return codes;
}

/** 순서대로 나눠 주되 한꺼번에 limit 개까지만. 마감이 지나면 새로 시작하지 않는다 */
async function pool<T>(items: readonly T[], limit: number, deadline: number, work: (item: T) => Promise<void>) {
  let next = 0;
  let failure: unknown = null;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length && !failure && Date.now() < deadline) {
        const item = items[next++];
        try {
          await work(item);
        } catch (e) {
          failure = e;
        }
      }
    }),
  );
  return { done: next >= items.length && !failure, failure };
}

/* ── 진행 ───────────────────────────────────────────────────── */

interface JobStatus {
  stage: string;
  error: string | null;
  at: string;
}
type LotTable = Record<string, BuildingLot | null>;
interface DongRegister {
  at: number;
  rows: RegisterRow[];
}

const setStatus = (stage: string, error: string | null = null) =>
  save("status", { stage, error, at: new Date().toISOString() } satisfies JobStatus);

async function runStep(deadline: number): Promise<void> {
  const fp = await loadFootprints();
  const total = fp.points.length;

  // 카카오 5,800번을 부르기 전에 대장을 받을 수 있는지부터 확인한다
  await fetchRegisterPage(PROBE_BJDONG, 1, 1);

  const lotKey = `lots:${fp.release}:${total}`;
  const lots = (await load<LotTable>(lotKey)) ?? {};
  const todo = fp.points.map((_, i) => i).filter((i) => !(i in lots));
  if (todo.length > 0) {
    // 몇 건 놓친 것은 다음 차례에 다시 묻는다. 잇따라 막히면 한도 초과로 보고 멈춘다
    let streak = 0;
    const rejected: number[] = [];
    const { failure } = await pool(todo, 8, deadline, async (i) => {
      try {
        [lots[i]] = await Promise.all([lookupLot(fp.points[i]), sleep(KAKAO_GAP_MS)]);
        streak = 0;
      } catch (e) {
        if (e instanceof KakaoRejected) rejected.push(i);
        if (++streak >= 12) throw e;
      }
    });
    // 거의 다 됐는데 몇 곳만 계속 거절되면 그 건물은 주소 없이 둔다. 처음부터 거절되면 설정 문제라 멈춘다
    if (Object.keys(lots).length >= total * 0.97) for (const i of rejected) lots[i] = null;
    await save(lotKey, lots);
    if (failure && !(failure instanceof KakaoRejected && Object.keys(lots).length >= total * 0.97)) {
      const why = failure instanceof Error ? failure.message : String(failure);
      throw new Error(`주소 확인 ${Object.keys(lots).length}/${total}동에서 멈춤: ${why}`);
    }
    if (Object.keys(lots).length < total) return setStatus(`주소 확인 ${Object.keys(lots).length}/${total}동`);
  }

  const codes = await loadBjdongCodes();
  // 시 경계에 걸쳐 옆 시의 지번이 나온 건물은 의왕시 대장에 없다 — 코드가 없는 동은 건너뛴다
  const dongs = [...new Set(Object.values(lots).map((l) => l?.dong ?? ""))].filter((d) => codes[d]);
  const rows: RegisterRow[] = [];
  let finished = 0;
  for (const dong of dongs) {
    const saved = await load<DongRegister>(`rows:${dong}`);
    if (saved && Date.now() - saved.at < REGISTER_TTL) {
      rows.push(...saved.rows);
      finished++;
      continue;
    }
    if (Date.now() >= deadline) return setStatus(`대장 수집 ${finished}/${dongs.length}개 동`);
    const code = codes[dong];
    const first = await fetchRegisterPage(code, 1);
    const pages: RegisterRow[][] = [first.items.map((it) => parseRegisterItem(dong, it))];
    const rest = Array.from({ length: Math.max(0, Math.ceil(first.total / PAGE_SIZE) - 1) }, (_, i) => i + 2);
    const { done, failure } = await pool(rest, 4, deadline, async (page) => {
      pages[page - 1] = (await fetchRegisterPage(code, page)).items.map((it) => parseRegisterItem(dong, it));
    });
    if (failure) throw failure;
    if (!done) return setStatus(`대장 수집 ${finished}/${dongs.length}개 동`);
    const list = pages.flat();
    await save(`rows:${dong}`, { at: Date.now(), rows: list } satisfies DongRegister);
    rows.push(...list);
    finished++;
  }

  const matched = matchRegister(fp.info, fp.points.map((_, i) => lots[i]), rows);
  const result: BuildingFloorsPayload = {
    release: fp.release,
    count: total,
    floors: Object.fromEntries(
      [...matched].map(([i, r]) => [i, [r.floors, r.height, r.underground, r.year]]),
    ),
    complete: true,
    updatedAt: new Date().toISOString(),
  };
  await save("result", result);
  await setStatus(`완료 — 대장 ${rows.length}건 중 ${matched.size}동 연결`);
}

/** 한 구간 진행한다. 다른 인스턴스가 하고 있거나 쉬는 중이면 아무것도 하지 않는다 */
export async function advanceBuildingRegister(budgetMs = 40_000): Promise<void> {
  if (!registerKey() || !process.env.KAKAO_REST_KEY) return;
  if (!(await acquire(Math.ceil(budgetMs / 1000) + 30))) return;
  let rest = 0;
  try {
    await runStep(Date.now() + budgetMs);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.warn("[building-register]", message);
    // 막힌 이유가 풀릴 때까지 계속 두드리지 않는다
    rest = 600;
    await setStatus("중단", message).catch(() => undefined);
  } finally {
    await release(rest).catch(() => undefined);
  }
}

export async function readBuildingFloors(): Promise<BuildingFloorsPayload | null> {
  return load<BuildingFloorsPayload>("result");
}

export async function readRegisterStatus(): Promise<JobStatus | null> {
  return load<JobStatus>("status");
}

/** 다 모았고 아직 새로 받을 때가 아니다 */
export function isSettled(result: BuildingFloorsPayload | null): boolean {
  return !!result?.complete && Date.now() - Date.parse(result.updatedAt) < REGISTER_TTL;
}
