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
 *   2. 법정동마다 건축물대장 표제부를 모두 받는다 (한 달마다 새로). 지도에는 시 경계 밖 건물도
 *      1,000여 동 있어, 그 건물이 선 안양·군포·수원 등의 법정동도 함께 받는다
 *   3. 짝지어 보고, 못 이은 건물은 가장자리 네 곳의 지번을 더 알아내 다시 짝짓는다
 *
 * 전부 몇 분 걸려 한 요청에 끝낼 수 없다. /api/building-floors 응답을 보낸 뒤 한 구간씩 진행하고
 * 중간 결과를 DB 에 남긴다. 리스를 잡은 인스턴스 하나만 일해 공공 API 를 겹쳐 부르지 않는다.
 */

const REGISTER_URL = "https://apis.data.go.kr/1613000/BldRgstHubService/getBrTitleInfo";
const UIWANG = "의왕시";
const UIWANG_SIGUNGU = "41430";
/** 의왕시 고천동 — 활용신청 여부만 확인할 때 쓴다 */
export const PROBE_BJDONG = "4143010100";
const DAY = 86_400_000;
const REGISTER_TTL = 30 * DAY;
const PAGE_SIZE = 100;

export const NOT_REGISTERED =
  "건축HUB 건축물대장정보 서비스 활용신청이 안 되어 있습니다 — data.go.kr 에서 신청 필요 (승인 후 1~2시간 반영)";

export const registerKey = () => process.env.BUILDING_SERVICE_KEY || process.env.KMA_SERVICE_KEY;

/* ── 저장소 ─────────────────────────────────────────────────── */

const PREFIX = "bldg-register:v2:";
/** 시·구를 가리지 않던 첫 판. 새 판을 다 모을 때까지 이 결과를 보여준다 */
const OLD_RESULT = "bldg-register:v1:result";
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
  points: Point[];
  /** 건물 가장자리 안쪽의 네 점 */
  corners: Point[][];
}
type Point = [lng: number, lat: number];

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

/** 네 방향으로 가장 먼 꼭짓점에서 안쪽으로 조금 들어온 점들. 윤곽이 옆 필지로 밀렸어도 하나쯤은 제 필지에 닿는다 */
export function cornerPoints(ring: readonly [number, number][]): Point[] {
  const [cx, cy] = interiorPoint(ring);
  const far = [
    [1, 1],
    [1, -1],
    [-1, -1],
    [-1, 1],
  ].map(([sx, sy]) => ring.reduce((a, b) => (sx * b[0] + sy * b[1] > sx * a[0] + sy * a[1] ? b : a)));
  return [...new Set(far)].map(([x, y]) => [cx + (x - cx) * 0.8, cy + (y - cy) * 0.8]);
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
    const recorded = new Set(payload.recorded ?? []);
    return {
      release: payload.release,
      info: payload.buildings.map((b, i) => ({
        area: ringAreaM2(rings[i]),
        name: (b[5] as string | undefined) ?? "",
        floors: b[3],
        recorded: recorded.has(i),
      })),
      points: rings.map(interiorPoint),
      corners: rings.map(cornerPoints),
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

async function lookupLot([lng, lat]: Point): Promise<BuildingLot | null> {
  const [doc] = await kakao<{
    address?: Record<string, string> | null;
    road_address?: Record<string, string> | null;
  }>(`coord2address.json?x=${lng}&y=${lat}&input_coord=WGS84`);
  const a = doc?.address;
  if (!a?.region_3depth_name) return null;
  const r = doc?.road_address;
  const sub = Number(r?.sub_building_no) || 0;
  const city = squash(a.region_2depth_name);
  return {
    dong: `${city} ${squash(a.region_3depth_name)}`,
    lot: `${a.mountain_yn === "Y" ? 1 : 0}|${Number(a.main_address_no) || 0}|${Number(a.sub_address_no) || 0}`,
    road: r?.road_name ? `${city}|${squash(r.road_name)}|${Number(r.main_building_no) || 0}${sub ? `-${sub}` : ""}` : "",
  };
}

/** 그 자리의 법정동 코드 10자리. 이름이 기대와 다르면 null */
async function lookupRegionCode([lng, lat]: Point, dong: string): Promise<string | null> {
  const docs = await kakao<Record<string, string>>(`coord2regioncode.json?x=${lng}&y=${lat}&input_coord=WGS84`);
  const b = docs.find((d) => d.region_type === "B");
  if (!b || !/^\d{10}$/.test(b.code)) return null;
  const name = `${squash(b.region_2depth_name)} ${squash(b.region_3depth_name)}${squash(b.region_4depth_name)}`;
  return name === dong ? b.code : null;
}

/** 대장 서버가 호출량을 이유로 거절했다 (HTTP 429) */
class RegisterLimited extends Error {}

/** @param bjdong 시군구까지 붙인 법정동 코드 10자리 */
export async function fetchRegisterPage(
  bjdong: string,
  page: number,
  rows = PAGE_SIZE,
): Promise<{ total: number; items: Record<string, unknown>[] }> {
  const key = registerKey();
  if (!key) throw new Error("BUILDING_SERVICE_KEY / KMA_SERVICE_KEY 가 없습니다");
  return retryTransient(async () => {
    const res = await timedFetch(
      `${REGISTER_URL}?serviceKey=${normalizeServiceKey(key)}&sigunguCd=${bjdong.slice(0, 5)}` +
        `&bjdongCd=${bjdong.slice(5)}&numOfRows=${rows}&pageNo=${page}&_type=json`,
      {},
      12_000,
    );
    const text = await res.text();
    // 활용신청을 안 한 서비스는 403 이나 "등록되지 않은 서비스키"(30)·"접근 거부"(20)로 답한다
    if (res.status === 401 || res.status === 403 || /SERVICE_KEY_IS_NOT_REGISTERED|SERVICE_ACCESS_DENIED/.test(text)) {
      throw new Error(NOT_REGISTERED);
    }
    if (!res.ok) {
      const why = text.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
      const message = `건축물대장 HTTP ${res.status}${why ? ` — ${why}` : ""}`;
      throw res.status === 429 ? new RegisterLimited(message) : new Error(message);
    }
    const body = (parseDataGoKr(text) as {
      response?: { body?: { totalCount?: number | string; items?: { item?: unknown } | "" } };
    })?.response?.body;
    if (!body) throw new Error(`건축물대장 예상 밖 응답: ${text.slice(0, 80)}`);
    const items = body.items ? asArray(body.items.item as Record<string, unknown> | Record<string, unknown>[]) : [];
    return { total: Number(body.totalCount) || 0, items };
  }, "building-register");
}

/** 대장 조회 간격 — 두 갈래가 이만큼씩 쉬어 초당 네댓 번을 넘지 않는다 */
const REGISTER_GAP_MS = 400;

/** 수집용 조회. 순간 한도에 걸렸으면 쉬었다 두 번까지 다시 묻는다 */
async function collectPage(code: string, page: number) {
  for (let attempt = 0; ; attempt++) {
    try {
      return (await Promise.all([fetchRegisterPage(code, page), sleep(REGISTER_GAP_MS)]))[0];
    } catch (e) {
      if (!(e instanceof RegisterLimited) || attempt >= 2) throw e;
      await sleep(2_000 * 2 ** attempt);
    }
  }
}

/** 카카오 조회 간격 — 여덟 갈래가 각각 이만큼은 쉬어 초당 60번 안팎을 넘지 않는다 */
const KAKAO_GAP_MS = 110;

/** 의왕시 법정동 이름 → 코드. 10100 부터 100 씩 이어진다 */
async function uiwangCodes(): Promise<Record<string, string>> {
  const codes: Record<string, string> = {};
  for (let n = 10100; n <= 11500; n += 100) {
    const code = `${UIWANG_SIGUNGU}${n}`;
    const { items } = await fetchRegisterPage(code, 1, 1);
    const name = /의왕시\s+(\S+동)(?=\s|$)/.exec(String(items[0]?.platPlc ?? ""))?.[1];
    if (name) codes[`${UIWANG} ${name}`] = code;
  }
  if (Object.keys(codes).length === 0) throw new Error("건축물대장에서 의왕시 법정동을 찾지 못했습니다");
  return codes;
}

/** 건물이 선 법정동들의 코드. 이웃 시의 코드는 그 동에 선 건물 자리로 카카오에 묻는다 */
async function loadBjdongCodes(samples: ReadonlyMap<string, Point[]>): Promise<Record<string, string>> {
  const saved = await load<Record<string, string>>("bjdong");
  const codes = saved ?? (await uiwangCodes());
  let added = !saved;
  for (const [dong, points] of samples) {
    if (codes[dong] || dong.startsWith(`${UIWANG} `)) continue;
    for (const p of points.slice(0, 3)) {
      // 코드를 못 얻은 동의 건물은 추정으로 남을 뿐이라 전체를 멈추지 않는다
      const code = await lookupRegionCode(p, dong).catch((e) => {
        console.warn("[building-register]", dong, e instanceof Error ? e.message : e);
        return null;
      });
      if (!code) continue;
      codes[dong] = code;
      added = true;
      break;
    }
  }
  if (added) await save("bjdong", codes);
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
/** 받다 만 법정동 — 한도에 걸려도 받은 페이지는 다시 받지 않는다 */
interface DongPages {
  at: number;
  last: number;
  pages: Record<string, RegisterRow[]>;
}
interface DongRegister {
  at: number;
  rows: RegisterRow[];
}

const setStatus = (stage: string, error: string | null = null) =>
  save("status", { stage, error, at: new Date().toISOString() } satisfies JobStatus);

/**
 * ids 마다 카카오에 물어 표를 채우고 저장한다. 아직 남았으면 진행 상황을 적고 null 을 돌려준다.
 * @param refused 카카오가 그 자리를 계속 거절할 때 넣을 값
 */
async function fillTable<T>(opt: {
  key: string;
  label: string;
  ids: number[];
  deadline: number;
  ask: (id: number) => Promise<T>;
  refused: T;
}): Promise<Record<string, T> | null> {
  const table = (await load<Record<string, T>>(opt.key)) ?? {};
  const todo = opt.ids.filter((i) => !(i in table));
  if (todo.length === 0) return table;
  const total = opt.ids.length;
  const filled = () => opt.ids.filter((i) => i in table).length;

  // 몇 건 놓친 것은 다음 차례에 다시 묻는다. 잇따라 막히면 한도 초과로 보고 멈춘다
  let streak = 0;
  const rejected: number[] = [];
  const { failure } = await pool(todo, 8, opt.deadline, async (i) => {
    try {
      table[i] = await opt.ask(i);
      streak = 0;
    } catch (e) {
      if (e instanceof KakaoRejected) rejected.push(i);
      if (++streak >= 12) throw e;
    }
  });
  // 거의 다 됐는데 몇 곳만 계속 거절되면 그 건물은 주소 없이 둔다. 처음부터 거절되면 설정 문제라 멈춘다
  const nearlyDone = filled() >= total * 0.97;
  if (nearlyDone) for (const i of rejected) table[i] = opt.refused;
  await save(opt.key, table);
  if (failure && !(failure instanceof KakaoRejected && nearlyDone)) {
    const why = failure instanceof Error ? failure.message : String(failure);
    throw new Error(`${opt.label} ${filled()}/${total}동에서 멈춤: ${why}`);
  }
  if (filled() === total) return table;
  await setStatus(`${opt.label} ${filled()}/${total}동`);
  return null;
}

async function runStep(deadline: number): Promise<void> {
  const fp = await loadFootprints();
  const total = fp.points.length;

  // 카카오 5,800번을 부르기 전에 대장을 받을 수 있는지부터 확인한다
  await fetchRegisterPage(PROBE_BJDONG, 1, 1);

  const lots = await fillTable<BuildingLot | null>({
    key: `lots:${fp.release}:${total}`,
    label: "주소 확인",
    ids: fp.points.map((_, i) => i),
    deadline,
    ask: async (i) => (await Promise.all([lookupLot(fp.points[i]), sleep(KAKAO_GAP_MS)]))[0],
    refused: null,
  });
  if (!lots) return;
  const lotOf = fp.points.map((_, i) => lots[i]);

  const samples = new Map<string, Point[]>();
  lotOf.forEach((l, i) => {
    if (l) samples.set(l.dong, [...(samples.get(l.dong) ?? []), fp.points[i]]);
  });
  const codes = await loadBjdongCodes(samples);
  const dongs = [...samples.keys()].filter((d) => codes[d]);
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
    const [city, name] = dong.split(" ");
    const parse = (items: Record<string, unknown>[]) => items.map((it) => parseRegisterItem(city, name, it));
    const held = await load<DongPages>(`part:${dong}`);
    const part: DongPages = held && Date.now() - held.at < DAY ? held : { at: Date.now(), last: 1, pages: {} };
    if (!part.pages[1]) {
      const first = await collectPage(code, 1);
      part.pages[1] = parse(first.items);
      part.last = Math.max(1, Math.ceil(first.total / PAGE_SIZE));
    }
    const rest = Array.from({ length: part.last }, (_, i) => i + 1).filter((page) => !part.pages[page]);
    const { done, failure } = await pool(rest, 2, deadline, async (page) => {
      part.pages[page] = parse((await collectPage(code, page)).items);
    });
    if (failure || !done) {
      await save(`part:${dong}`, part);
      if (failure) throw failure;
      return setStatus(`대장 수집 ${finished}/${dongs.length}개 동`);
    }
    const list = Object.values(part.pages).flat();
    await save(`rows:${dong}`, { at: Date.now(), rows: list } satisfies DongRegister);
    rows.push(...list);
    finished++;
  }

  // 못 이은 건물만 가장자리 지번을 더 묻는다. 헛간·초소만 한 건물은 대장이 없는 게 보통이라 뺀다
  const known = new Set(dongs);
  const first = matchRegister(fp.info, lotOf, rows, {}, known);
  const edges = await fillTable<BuildingLot[]>({
    key: `edges:${fp.release}:${total}`,
    label: "가장자리 주소 확인",
    ids: fp.points.map((_, i) => i).filter((i) => !first.rows.has(i) && first.how[i] !== "c" && fp.info[i].area >= 30),
    deadline,
    ask: async (i) => {
      const found = new Map<string, BuildingLot>();
      for (const p of fp.corners[i]) {
        const [lot] = await Promise.all([lookupLot(p), sleep(KAKAO_GAP_MS)]);
        if (lot) found.set(`${lot.dong}|${lot.lot}|${lot.road}`, lot);
      }
      return [...found.values()];
    },
    refused: [],
  });
  if (!edges) return;

  const matched = matchRegister(fp.info, lotOf, rows, edges, known);
  // 층수가 기록된 건물을 기록을 모르는 척 이어 보아 나머지 건물의 정확도를 가늠한다
  const blind = matchRegister(fp.info.map((f) => ({ ...f, recorded: false })), lotOf, rows, edges, known);
  const tested = [...blind.rows].filter(([i]) => fp.info[i].recorded);
  const same = tested.filter(([i, r]) => fp.info[i].floors === r.floors).length;

  const result: BuildingFloorsPayload = {
    release: fp.release,
    count: total,
    floors: Object.fromEntries(
      [...matched.rows].map(([i, r]) => [i, [r.floors, r.height, r.underground, r.year]]),
    ),
    how: matched.how.join(""),
    check: [tested.length, same],
    complete: true,
    updatedAt: new Date().toISOString(),
  };
  await save("result", result);
  await setStatus(
    `완료 — ${dongs.length}개 동 대장 ${rows.length}건 중 ${matched.rows.size}동 연결 (기록된 층수와 대조 ${same}/${tested.length} 일치)`,
  );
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
    rest = e instanceof RegisterLimited ? 1_800 : 600;
    await setStatus("중단", message).catch(() => undefined);
  } finally {
    await release(rest).catch(() => undefined);
  }
}

export async function readBuildingFloors(): Promise<BuildingFloorsPayload | null> {
  const result = await load<BuildingFloorsPayload>("result");
  if (result || !hasDb()) return result;
  const rows = (await getSql()`SELECT payload FROM api_cache WHERE key = ${OLD_RESULT}`) as {
    payload: BuildingFloorsPayload;
  }[];
  // 새 판을 모으도록 "덜 됐다"고 표시한다
  return rows[0] ? { ...rows[0].payload, complete: false } : null;
}

export async function readRegisterStatus(): Promise<JobStatus | null> {
  return load<JobStatus>("status");
}

/** 다 모았고 아직 새로 받을 때가 아니다 */
export function isSettled(result: BuildingFloorsPayload | null): boolean {
  return !!result?.complete && Date.now() - Date.parse(result.updatedAt) < REGISTER_TTL;
}
