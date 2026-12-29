import { readFile } from "node:fs/promises";
import path from "node:path";
import { decodeRing, type BuildingCatCode, type CompactBuildingsPayload } from "./buildings3d";
import { ensureSchema, getSql, hasDb } from "./db";
import { retryTransient, timedFetch } from "./fetcher";
import { SITE_URL } from "./site";
import { UIWANG_BOUNDARY } from "./uiwang-boundary";

/**
 * 브이월드(V-World) 2D 데이터 API 기반 의왕시 누락 3D 건물 자동 보강 워커.
 *
 * Overture Maps + OSM 에 아직 등재되지 않은 의왕시 신축 단지(예: 고천 디에트르,
 * 백운호수 푸르지오 숲속의아침 등)와 누락 건물을 국토교통부 GIS건물통합정보
 * (`LT_C_BLDGINFO`, 폴백 `LT_C_SPBD`)에서 타일별(<= 1.2 km²)로 수집해
 * 기존 `public/geo/uiwang-buildings.json` 에 없는 건물만 경량 델타 인코딩으로
 * Neon Postgres(`api_cache`)에 30일간 캐시한다.
 */

const VWORLD_DATA_URL = "https://api.vworld.kr/req/data";
const DAY = 86_400_000;
const REFRESH_TTL = 30 * DAY;
const PREFIX = "vworld-bldg:v1:";
const TILES_PER_RUN = 12;
const TIME_BUDGET_MS = 40_000;

/** 1도당 미터 근사치 (위도 37.35° 기준) */
const M_PER_LNG = 88_650;
const M_PER_LAT = 111_132;

/**
 * [flatDeltaRing, heightM, cat, floors, undergroundFloors, approvalYear, name?]
 * origin·scale 은 상위 VworldSupplementPayload 값을 따른다.
 */
export type VworldBuildingTuple =
  | [number[], number, BuildingCatCode, number, number, number]
  | [number[], number, BuildingCatCode, number, number, number, string];

export interface VworldSupplementPayload {
  /** 기준 uiwang-buildings.json 의 release */
  release: string;
  baseCount: number;
  origin: [number, number];
  scale: number;
  buildings: VworldBuildingTuple[];
  /** 브이월드에서 조회한 원본 건물 수 */
  totalFetched: number;
  /** 사용한 브이월드 레이어 */
  layer: "LT_C_BLDGINFO" | "LT_C_SPBD" | "";
  complete: boolean;
  updatedAt: string;
}

export interface VworldJobStatus {
  stage: string;
  tilesDone: number;
  tilesTotal: number;
  fetched: number;
  added: number;
  error?: string;
  updatedAt: string;
}

interface TileBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

interface ProgressState {
  release: string;
  baseCount: number;
  origin: [number, number];
  scale: number;
  nextTile: number;
  tilesTotal: number;
  totalFetched: number;
  layer: "LT_C_BLDGINFO" | "LT_C_SPBD" | "";
  seenKeys: string[];
  buildings: VworldBuildingTuple[];
  startedAt: string;
}

export function vworldKey(): string {
  return (process.env.VWORLD_API_KEY || process.env.VWORLD_KEY || "").trim();
}

export function vworldDomain(): string {
  return (process.env.VWORLD_API_DOMAIN || SITE_URL).trim();
}

/* ── 저장소 (Neon Postgres api_cache 또는 메모리 폴백) ───────── */

const memory = new Map<string, unknown>();

async function load<T>(key: string): Promise<T | null> {
  if (!hasDb()) return (memory.get(key) as T | undefined) ?? null;
  await ensureSchema();
  const rows = (await getSql()`SELECT payload FROM api_cache WHERE key = ${PREFIX + key}`) as {
    payload: T;
  }[];
  return rows[0]?.payload ?? null;
}

async function save(key: string, value: unknown): Promise<void> {
  if (!hasDb()) {
    memory.set(key, value);
    return;
  }
  await ensureSchema();
  await getSql()`
    INSERT INTO api_cache (key, payload, at, expires_at)
    VALUES (${PREFIX + key}, ${JSON.stringify(value)}::jsonb, now(), now() + interval '400 days')
    ON CONFLICT (key) DO UPDATE SET payload = EXCLUDED.payload, at = now(), expires_at = EXCLUDED.expires_at
  `;
}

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

/* ── 기하·분류 유틸리티 ─────────────────────────────────────── */

const RE_APT =
  /(아파트|단지|그랑블|자이|푸르지오|래미안|캐슬|위브|편한세상|더샵|포레|힐스|아이파크|우미린|호반|풍경채|센트라인|데시앙|퍼스비엘|해링턴|디에트르|수자인|주공|효성|대우|현대|롯데|쌍용|\d{2,4}동$)/;
const RE_SCHOOL_CIVIC =
  /(학교|유치원|어린이집|도서관|시청|주민센터|행정복지|보건소|경찰|소방|우체국|성당|교회|사찰|복지관|체육관|문화|청소년|역사|관공서)/;
const RE_COMMERCIAL =
  /(상가|프라자|타워|빌딩|오피스|지식산업|마트|병원|메디컬|센터|호텔|모텔|카페|클리닉|아울렛|백화점|은행|주차타워)/;
const RE_INDUSTRIAL = /(공장|물류|창고|테크노|케미칼|산업|기지|차고지|철도|터미널|정비)/;

function pointInPolygon(x: number, y: number, ring: readonly (readonly [number, number])[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function ringBbox(ring: readonly (readonly [number, number])[]): [number, number, number, number] {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of ring) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  return [minX, minY, maxX, maxY];
}

function ringAreaAndCentroid(ring: readonly (readonly [number, number])[]): {
  areaM2: number;
  cx: number;
  cy: number;
} {
  const n = ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]
    ? ring.length - 1
    : ring.length;
  if (n < 3) return { areaM2: 0, cx: 0, cy: 0 };
  let a2 = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < n; i++) {
    const [x0, y0] = ring[i];
    const [x1, y1] = ring[(i + 1) % n];
    const cross = x0 * y1 - x1 * y0;
    a2 += cross;
    cx += (x0 + x1) * cross;
    cy += (y0 + y1) * cross;
  }
  const areaM2 = Math.abs(a2) * 0.5 * M_PER_LNG * M_PER_LAT;
  if (Math.abs(a2) < 1e-14) {
    let sx = 0;
    let sy = 0;
    for (let i = 0; i < n; i++) {
      sx += ring[i][0];
      sy += ring[i][1];
    }
    return { areaM2, cx: sx / n, cy: sy / n };
  }
  return { areaM2, cx: cx / (3 * a2), cy: cy / (3 * a2) };
}

function encodeDeltaRing(
  ring: readonly (readonly [number, number])[],
  origin: [number, number],
  scale: number,
): number[] | null {
  const pts: [number, number][] = [];
  for (const [lng, lat] of ring) {
    const x = Math.round((lng - origin[0]) * scale);
    const y = Math.round((lat - origin[1]) * scale);
    if (pts.length === 0 || pts[pts.length - 1][0] !== x || pts[pts.length - 1][1] !== y) {
      pts.push([x, y]);
    }
  }
  if (pts.length >= 2 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) {
    pts.pop();
  }
  if (pts.length < 3) return null;
  const out = [pts[0][0], pts[0][1]];
  let px = pts[0][0];
  let py = pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    out.push(pts[i][0] - px, pts[i][1] - py);
    px = pts[i][0];
    py = pts[i][1];
  }
  return out;
}

function classifyVworldUse(useCode: string, name: string): BuildingCatCode {
  const code = useCode.replace(/\D/g, "");
  if (code.startsWith("02001") || code === "02001" || RE_APT.test(name)) return "a";
  if (code.startsWith("01") || code.startsWith("02")) return "r";
  if (
    code.startsWith("03") ||
    code.startsWith("04") ||
    code.startsWith("07") ||
    code.startsWith("14") ||
    code.startsWith("15") ||
    code.startsWith("16")
  ) {
    return "c";
  }
  if (
    code.startsWith("05") ||
    code.startsWith("06") ||
    code.startsWith("08") ||
    code.startsWith("09") ||
    code.startsWith("10") ||
    code.startsWith("11") ||
    code.startsWith("12") ||
    code.startsWith("13")
  ) {
    return "s";
  }
  if (code.startsWith("17") || code.startsWith("18") || code.startsWith("19") || code.startsWith("21")) {
    return "i";
  }
  if (name) {
    if (RE_SCHOOL_CIVIC.test(name)) return "s";
    if (RE_INDUSTRIAL.test(name)) return "i";
    if (RE_COMMERCIAL.test(name)) return "c";
  }
  return "o";
}

function buildUiwangTiles(): TileBox[] {
  // UIWANG_BOUNDARY 는 [lat, lng] 배열이므로 [lng, lat] 으로 변환
  const ringLngLat: [number, number][] = UIWANG_BOUNDARY.map(([lat, lng]) => [lng, lat]);
  const [minX, minY, maxX, maxY] = ringBbox(ringLngLat);
  // 1타일 ≈ 1.02km × 1.05km = ~1.07km² (브이월드 BOX 2km² 상한보다 여유 있게 작게)
  const stepX = 0.0115;
  const stepY = 0.0095;
  const pad = 0.0012; // ~120m 여유
  const tiles: TileBox[] = [];

  for (let y = minY - pad; y < maxY + pad; y += stepY) {
    for (let x = minX - pad; x < maxX + pad; x += stepX) {
      const x1 = Math.min(x + stepX, maxX + pad);
      const y1 = Math.min(y + stepY, maxY + pad);
      const mx = (x + x1) / 2;
      const my = (y + y1) / 2;
      // 9개 샘플 점 중 하나라도 의왕시 경계 내부면 포함
      const samples: [number, number][] = [
        [mx, my],
        [x, y],
        [x1, y],
        [x, y1],
        [x1, y1],
        [mx, y],
        [mx, y1],
        [x, my],
        [x1, my],
      ];
      if (samples.some(([sx, sy]) => pointInPolygon(sx, sy, ringLngLat))) {
        tiles.push({
          minX: Number(x.toFixed(5)),
          minY: Number(y.toFixed(5)),
          maxX: Number(x1.toFixed(5)),
          maxY: Number(y1.toFixed(5)),
        });
      }
    }
  }
  return tiles;
}

/* ── 기존 건물 공간 인덱스 (중복 판정용) ─────────────────────── */

interface ExistingEntry {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  ring: [number, number][];
}

const GRID_CELL = 0.001; // ~90m

function buildExistingIndex(payload: CompactBuildingsPayload): Map<string, ExistingEntry[]> {
  const grid = new Map<string, ExistingEntry[]>();
  for (const tuple of payload.buildings) {
    const flat = tuple[0];
    if (!flat || flat.length < 6) continue;
    const ring = decodeRing(payload, flat);
    const [minX, minY, maxX, maxY] = ringBbox(ring);
    const entry: ExistingEntry = { minX, minY, maxX, maxY, ring };
    const gx0 = Math.floor(minX / GRID_CELL);
    const gx1 = Math.floor(maxX / GRID_CELL);
    const gy0 = Math.floor(minY / GRID_CELL);
    const gy1 = Math.floor(maxY / GRID_CELL);
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gy = gy0; gy <= gy1; gy++) {
        const k = `${gx}:${gy}`;
        let list = grid.get(k);
        if (!list) {
          list = [];
          grid.set(k, list);
        }
        list.push(entry);
      }
    }
  }
  return grid;
}

function overlapsExisting(
  grid: Map<string, ExistingEntry[]>,
  cx: number,
  cy: number,
  bbox: [number, number, number, number],
): boolean {
  const [minX, minY, maxX, maxY] = bbox;
  const candArea = Math.max(1e-12, (maxX - minX) * (maxY - minY));
  const gx0 = Math.floor(minX / GRID_CELL);
  const gx1 = Math.floor(maxX / GRID_CELL);
  const gy0 = Math.floor(minY / GRID_CELL);
  const gy1 = Math.floor(maxY / GRID_CELL);
  const checked = new Set<ExistingEntry>();

  for (let gx = gx0; gx <= gx1; gx++) {
    for (let gy = gy0; gy <= gy1; gy++) {
      const list = grid.get(`${gx}:${gy}`);
      if (!list) continue;
      for (const e of list) {
        if (checked.has(e)) continue;
        checked.add(e);
        if (e.maxX < minX || e.minX > maxX || e.maxY < minY || e.minY > maxY) continue;
        if (pointInPolygon(cx, cy, e.ring)) return true;
        const ix = Math.max(0, Math.min(maxX, e.maxX) - Math.max(minX, e.minX));
        const iy = Math.max(0, Math.min(maxY, e.maxY) - Math.max(minY, e.minY));
        const inter = ix * iy;
        const existArea = Math.max(1e-12, (e.maxX - e.minX) * (e.maxY - e.minY));
        if (inter / Math.min(candArea, existArea) >= 0.22) return true;
      }
    }
  }
  return false;
}

/* ── 브이월드 2D 데이터 API 호출 ─────────────────────────────── */

interface VworldGeoFeature {
  id?: string;
  properties?: Record<string, unknown>;
  geometry?: {
    type?: string;
    coordinates?: unknown;
  };
}

interface VworldDataResponse {
  response?: {
    status?: string;
    error?: { code?: string; text?: string };
    record?: { total?: string; current?: string };
    page?: { total?: string; current?: string; size?: string };
    result?: {
      featureCollection?: {
        features?: VworldGeoFeature[];
      };
    };
  };
}

async function fetchVworldPage(
  layer: "LT_C_BLDGINFO" | "LT_C_SPBD",
  box: TileBox,
  page: number,
  size = 1000,
): Promise<{ features: VworldGeoFeature[]; totalPages: number; total: number }> {
  const key = vworldKey();
  const domain = vworldDomain();
  const params = new URLSearchParams({
    service: "data",
    version: "2.0",
    request: "GetFeature",
    data: layer,
    format: "json",
    errorFormat: "json",
    crs: "EPSG:4326",
    size: String(size),
    page: String(page),
    geometry: "true",
    attribute: "true",
    geomFilter: `BOX(${box.minX},${box.minY},${box.maxX},${box.maxY})`,
    key,
    domain,
  });
  const url = `${VWORLD_DATA_URL}?${params.toString()}`;
  const res = await retryTransient(
    () =>
      timedFetch(url, {
        headers: {
          "User-Agent": "uiwanginside/1.0",
          Referer: domain,
        },
      }),
    `vworld:${layer}:p${page}`,
  );
  if (!res.ok) {
    throw new Error(`브이월드 HTTP ${res.status}`);
  }
  const json = (await res.json()) as VworldDataResponse;
  const r = json.response;
  if (!r) throw new Error("브이월드 응답 형식 오류");
  if (r.status === "NOT_FOUND") {
    return { features: [], totalPages: 0, total: 0 };
  }
  if (r.status !== "OK") {
    throw new Error(`브이월드 오류(${r.error?.code ?? r.status}): ${r.error?.text ?? "알 수 없음"}`);
  }
  const features = r.result?.featureCollection?.features ?? [];
  const totalPages = Math.max(1, Number(r.page?.total ?? 1) || 1);
  const total = Number(r.record?.total ?? features.length) || features.length;
  return { features, totalPages, total };
}

async function fetchVworldTile(
  box: TileBox,
  preferredLayer: "LT_C_BLDGINFO" | "LT_C_SPBD",
): Promise<{ features: VworldGeoFeature[]; layer: "LT_C_BLDGINFO" | "LT_C_SPBD" }> {
  const layers: ("LT_C_BLDGINFO" | "LT_C_SPBD")[] =
    preferredLayer === "LT_C_SPBD" ? ["LT_C_SPBD", "LT_C_BLDGINFO"] : ["LT_C_BLDGINFO", "LT_C_SPBD"];
  let lastErr: unknown = null;

  for (const layer of layers) {
    try {
      const first = await fetchVworldPage(layer, box, 1, 1000);
      const all = [...first.features];
      const maxPages = Math.min(first.totalPages, 5);
      for (let p = 2; p <= maxPages; p++) {
        const next = await fetchVworldPage(layer, box, p, 1000);
        all.push(...next.features);
      }
      return { features: all, layer };
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

function extractOuterRing(geom: VworldGeoFeature["geometry"]): [number, number][] | null {
  if (!geom || !geom.coordinates) return null;
  if (geom.type === "Polygon") {
    const rings = geom.coordinates as [number, number][][];
    return rings[0]?.length >= 4 ? rings[0] : null;
  }
  if (geom.type === "MultiPolygon") {
    const polys = geom.coordinates as [number, number][][][];
    let best: [number, number][] | null = null;
    for (const poly of polys) {
      const outer = poly[0];
      if (outer && outer.length >= 4 && (!best || outer.length > best.length)) {
        best = outer;
      }
    }
    return best;
  }
  return null;
}

function parseNum(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function parseStr(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

function parseYear(v: unknown): number {
  const s = String(v ?? "").replace(/\D/g, "");
  if (s.length >= 4) {
    const yr = Number(s.slice(0, 4));
    if (yr >= 1950 && yr <= 2035) return yr;
  }
  return 0;
}

/* ── 공개 조회·수집 인터페이스 ──────────────────────────────── */

let basePayloadPromise: Promise<CompactBuildingsPayload> | null = null;

function loadBasePayload(): Promise<CompactBuildingsPayload> {
  if (!basePayloadPromise) {
    basePayloadPromise = readFile(
      path.join(process.cwd(), "public/geo/uiwang-buildings.json"),
      "utf8",
    )
      .then((raw) => JSON.parse(raw) as CompactBuildingsPayload)
      .catch((err) => {
        basePayloadPromise = null;
        throw err;
      });
  }
  return basePayloadPromise;
}

export async function readVworldSupplement(): Promise<VworldSupplementPayload | null> {
  return load<VworldSupplementPayload>("result");
}

export async function readVworldStatus(): Promise<VworldJobStatus | null> {
  return load<VworldJobStatus>("status");
}

export async function isVworldSettled(result: VworldSupplementPayload | null): Promise<boolean> {
  if (!result || !result.complete) return false;
  const base = await loadBasePayload().catch(() => null);
  if (base && (result.release !== base.release || result.baseCount !== base.buildings.length)) {
    return false;
  }
  const age = Date.now() - Date.parse(result.updatedAt);
  return Number.isFinite(age) && age < REFRESH_TTL;
}

/** `/status` 헬스체크용 1건 프로브 (의왕시청 반경 200m) */
export async function probeVworldApi(): Promise<{
  layer: "LT_C_BLDGINFO" | "LT_C_SPBD";
  total: number;
}> {
  const probeBox: TileBox = { minX: 126.9673, minY: 37.3439, maxX: 126.9695, maxY: 37.3458 };
  try {
    const r = await fetchVworldPage("LT_C_BLDGINFO", probeBox, 1, 1);
    return { layer: "LT_C_BLDGINFO", total: r.total };
  } catch {
    const r = await fetchVworldPage("LT_C_SPBD", probeBox, 1, 1);
    return { layer: "LT_C_SPBD", total: r.total };
  }
}

/**
 * 응답을 보낸 뒤 `after()` 안에서 한 구간(최대 12타일)씩 의왕시 누락 건물을 수집한다.
 */
export async function advanceVworldBuildings(): Promise<void> {
  if (!vworldKey()) return;
  const current = await readVworldSupplement();
  if (await isVworldSettled(current)) return;
  if (!(await acquire(65))) return;

  const started = Date.now();
  try {
    const base = await loadBasePayload();
    const tiles = buildUiwangTiles();
    let prog = await load<ProgressState>("progress");
    if (!prog || prog.release !== base.release || prog.baseCount !== base.buildings.length) {
      prog = {
        release: base.release,
        baseCount: base.buildings.length,
        origin: base.origin,
        scale: base.scale,
        nextTile: 0,
        tilesTotal: tiles.length,
        totalFetched: 0,
        layer: "",
        seenKeys: [],
        buildings: [],
        startedAt: new Date().toISOString(),
      };
    }

    const existingGrid = buildExistingIndex(base);
    const clipRing = base.clip;
    const seen = new Set<string>(prog.seenKeys);
    let preferredLayer: "LT_C_BLDGINFO" | "LT_C_SPBD" =
      prog.layer === "LT_C_SPBD" ? "LT_C_SPBD" : "LT_C_BLDGINFO";
    let processed = 0;

    while (prog.nextTile < tiles.length && processed < TILES_PER_RUN) {
      if (Date.now() - started > TIME_BUDGET_MS) break;
      const box = tiles[prog.nextTile];
      const { features, layer } = await fetchVworldTile(box, preferredLayer);
      preferredLayer = layer;
      prog.layer = layer;
      prog.totalFetched += features.length;

      for (const feat of features) {
        const ring = extractOuterRing(feat.geometry);
        if (!ring) continue;
        const { areaM2, cx, cy } = ringAreaAndCentroid(ring);
        if (areaM2 < 14) continue;
        if (!pointInPolygon(cx, cy, clipRing)) continue;

        const props = feat.properties ?? {};
        const dedupKey =
          parseStr(props.bd_mgt_sn) ||
          parseStr(props.ufid) ||
          parseStr(feat.id) ||
          `${Math.round(cx * 1e5)}:${Math.round(cy * 1e5)}`;
        if (seen.has(dedupKey)) continue;
        seen.add(dedupKey);

        const bbox = ringBbox(ring);
        if (overlapsExisting(existingGrid, cx, cy, bbox)) continue;

        const flat = encodeDeltaRing(ring, base.origin, base.scale);
        if (!flat) continue;

        const bldNm = parseStr(props.buld_nm) || parseStr(props.bld_nm);
        const dongNm = parseStr(props.dong_nm) || parseStr(props.buld_nm_dc);
        const fullName =
          bldNm && dongNm && !bldNm.includes(dongNm) ? `${bldNm} ${dongNm}` : bldNm || dongNm;
        const useCode = parseStr(props.usability) || parseStr(props.bdtyp_cd) || parseStr(props.a9);
        const cat = classifyVworldUse(useCode, fullName);

        const rawFlr = parseNum(props.grnd_flr ?? props.gro_flo_co ?? props.a26);
        const rawUg = parseNum(props.ugrnd_flr ?? props.und_flo_co ?? props.a27);
        const rawH = parseNum(props.height ?? props.a16);
        const yr = parseYear(props.useapr_day ?? props.a22);

        const floors =
          rawFlr >= 1 && rawFlr <= 80
            ? Math.round(rawFlr)
            : rawH >= 3 && rawH <= 240
              ? Math.max(1, Math.round(rawH / 3.1))
              : areaM2 >= 500
                ? 5
                : areaM2 >= 200
                  ? 3
                  : 2;

        const floorStep = cat === "a" ? 2.95 : cat === "c" ? 3.4 : 3.1;
        const heightM =
          rawH >= 3 && rawH <= 240
            ? Number(rawH.toFixed(1))
            : Number(Math.max(4, Math.min(220, floors * floorStep + 1.2)).toFixed(1));
        const ug = rawUg >= 1 && rawUg <= 15 ? Math.round(rawUg) : 0;

        const tuple: VworldBuildingTuple = fullName
          ? [flat, heightM, cat, floors, ug, yr, fullName]
          : [flat, heightM, cat, floors, ug, yr];
        prog.buildings.push(tuple);
      }

      prog.nextTile += 1;
      processed += 1;
    }

    prog.seenKeys = Array.from(seen);
    const done = prog.nextTile >= tiles.length;
    const nowIso = new Date().toISOString();

    await save("progress", prog);
    const result: VworldSupplementPayload = {
      release: prog.release,
      baseCount: prog.baseCount,
      origin: prog.origin,
      scale: prog.scale,
      buildings: prog.buildings,
      totalFetched: prog.totalFetched,
      layer: prog.layer,
      complete: done,
      updatedAt: nowIso,
    };
    await save("result", result);
    await save("status", {
      stage: done
        ? `완료 · 브이월드 누락 건물 ${prog.buildings.length.toLocaleString("ko-KR")}동 보강 (${prog.layer})`
        : `수집 중 ${prog.nextTile}/${tiles.length}타일 (누락 ${prog.buildings.length}동 발견)`,
      tilesDone: prog.nextTile,
      tilesTotal: tiles.length,
      fetched: prog.totalFetched,
      added: prog.buildings.length,
      updatedAt: nowIso,
    } satisfies VworldJobStatus);

    await release(done ? 300 : 2);
  } catch (e) {
    const errMsg = e instanceof Error ? e.message : String(e);
    console.error("[vworld-buildings]", errMsg);
    const prev = await readVworldStatus();
    await save("status", {
      stage: prev?.stage ?? "수집 실패",
      tilesDone: prev?.tilesDone ?? 0,
      tilesTotal: prev?.tilesTotal ?? 0,
      fetched: prev?.fetched ?? 0,
      added: prev?.added ?? 0,
      error: errMsg,
      updatedAt: new Date().toISOString(),
    } satisfies VworldJobStatus);
    await release(60);
  }
}
