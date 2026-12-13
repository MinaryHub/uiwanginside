import { createInFlight, nowISO, timedFetch } from "./fetcher";
import { isInsideUiwang } from "./geo";
import { fetchWithSharedCache } from "./sharedCache";
import type { Incident, IncidentKind } from "./types";

/**
 * 경기도교통정보센터(GITS) 실시간 도로 소통(정체·서행·원활) 타일 및 돌발상황 연동.
 *
 * - 별도 API 키 없이 경기도 전역 실시간 도로 소통상태(방향별 초록/노랑/빨강)와
 *   실시간 돌발상황(사고·차량고장·공사·통제)을 제공한다.
 * - gitsmap.gg.go.kr WMS 는 SRS=EPSG:5181 파라미터와 함께 WGS84 경위도 BBOX 를
 *   받으며, 줌 단계에 따라 LV6(광역)·LV8(시내 간선)·LV10(상세 도로) 타일을 반환한다.
 * - 의왕시 및 인접 접속도로 영역 밖 요청은 빈 1x1 투명 PNG 로 즉시 응답해
 *   불필요한 상류 호출과 프록시 오남용을 차단한다.
 */

export const UIWANG_TRAFFIC_BOUNDS = {
  minLng: 126.9,
  maxLng: 127.08,
  minLat: 37.28,
  maxLat: 37.44,
} as const;

/** 의왕시 및 경계 고속도로 IC(부곡IC·청계IC·북의왕IC·학의JC) 돌발상황 포함 범위 */
const UIWANG_INCIDENT_BOUNDS = {
  minLng: 126.925,
  maxLng: 127.048,
  minLat: 37.305,
  maxLat: 37.415,
} as const;

export const MIN_TRAFFIC_ZOOM = 11;
export const MAX_TRAFFIC_ZOOM = 16;

/** 유효한 1x1 완전 투명 PNG (67 bytes) */
export const TRANSPARENT_1X1_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
  0x42, 0x60, 0x82,
]);

export interface TileBbox {
  west: number;
  south: number;
  east: number;
  north: number;
}

/** 표준 Web Mercator XYZ 타일 좌표를 WGS84 경위도 범위로 변환한다 */
export function tileToWgs84Bbox(z: number, x: number, y: number): TileBbox {
  const n = Math.pow(2, z);
  const west = (x / n) * 360 - 180;
  const east = ((x + 1) / n) * 360 - 180;
  const north = (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI;
  const south = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 1)) / n))) * 180) / Math.PI;
  return { west, south, east, north };
}

export function intersectsUiwangTraffic(bbox: TileBbox): boolean {
  return (
    bbox.east >= UIWANG_TRAFFIC_BOUNDS.minLng &&
    bbox.west <= UIWANG_TRAFFIC_BOUNDS.maxLng &&
    bbox.north >= UIWANG_TRAFFIC_BOUNDS.minLat &&
    bbox.south <= UIWANG_TRAFFIC_BOUNDS.maxLat
  );
}

/** MapLibre 줌 단계에 맞는 GITS 소통 레이어 레벨 선택 */
export function gitsMapLevelForZoom(z: number): "6" | "8" | "10" {
  if (z <= 11) return "6";
  if (z <= 13) return "8";
  return "10";
}

function isPngBytes(buf: Uint8Array): boolean {
  return (
    buf.byteLength >= 24 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  );
}

const TILE_TTL_MS = 90_000;
const TILE_STALE_MAX_MS = 10 * 60_000;
const MAX_TILE_CACHE = 240;

const tileCache = new Map<string, { data: Uint8Array; at: number }>();
const tileInFlight = createInFlight<Uint8Array>();

function putTileCache(key: string, data: Uint8Array) {
  if (tileCache.has(key)) {
    tileCache.delete(key);
  } else if (tileCache.size >= MAX_TILE_CACHE) {
    const oldest = tileCache.keys().next().value;
    if (oldest !== undefined) tileCache.delete(oldest);
  }
  tileCache.set(key, { data, at: Date.now() });
}

export async function fetchGitsTrafficTile(z: number, x: number, y: number): Promise<Uint8Array> {
  const bbox = tileToWgs84Bbox(z, x, y);
  if (!intersectsUiwangTraffic(bbox)) return TRANSPARENT_1X1_PNG;

  const lv = gitsMapLevelForZoom(z);
  const key = `${lv}:${z}:${x}:${y}`;
  const now = Date.now();
  const hit = tileCache.get(key);
  if (hit && now - hit.at < TILE_TTL_MS) {
    return hit.data;
  }

  return tileInFlight(key, async () => {
    const again = tileCache.get(key);
    if (again && Date.now() - again.at < TILE_TTL_MS) {
      return again.data;
    }

    const url =
      `https://gitsmap.gg.go.kr/cgi-bin/mapserv.exe` +
      `?map=/ms4w/mapserver/mapfile/LV${lv}.map` +
      `&transparent=true&LAYERS=LV${lv}&FORMAT=PNG&TRANSPARENT=TRUE` +
      `&SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&STYLES=&SRS=EPSG:5181` +
      `&BBOX=${bbox.west.toFixed(6)},${bbox.south.toFixed(6)},${bbox.east.toFixed(6)},${bbox.north.toFixed(6)}` +
      `&WIDTH=256&HEIGHT=256`;

    try {
      const res = await timedFetch(
        url,
        {
          headers: {
            Accept: "image/png,image/*;q=0.8",
            Referer: "https://gits.gg.go.kr/",
            "User-Agent": "Mozilla/5.0 (compatible; UiwangInside/1.0)",
          },
        },
        7_000,
      );
      if (res.ok) {
        const bytes = new Uint8Array(await res.arrayBuffer());
        if (isPngBytes(bytes)) {
          putTileCache(key, bytes);
          return bytes;
        }
      }
    } catch {
      /* 상류 일시 지연 시 stale 캐시 또는 투명 타일로 안전하게 폴백 */
    }

    if (again && Date.now() - again.at < TILE_STALE_MAX_MS) {
      return again.data;
    }
    return TRANSPARENT_1X1_PNG;
  });
}

function classifyGitsIncident(category: string, message: string): IncidentKind {
  const t = `${category} ${message}`;
  if (/사고|추돌|충돌|고장|화재|전복|낙하/.test(t)) return "accident";
  if (/공사|작업|보수|포장/.test(t)) return "construction";
  if (/통제|폐쇄|차단|집회|행사/.test(t)) return "closure";
  if (/기상|결빙|안개|폭설|호우|침수/.test(t)) return "weather";
  return "etc";
}

function parseKstDateTime(raw: string): string {
  const trimmed = raw.trim();
  const m = trimmed.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})/);
  if (!m) return nowISO();
  const d = new Date(`${m[1]}T${m[2]}+09:00`);
  return Number.isNaN(d.getTime()) ? nowISO() : d.toISOString();
}

function isUiwangIncident(lat: number, lng: number, text: string): boolean {
  if (isInsideUiwang(lat, lng)) return true;
  if (
    lat >= UIWANG_INCIDENT_BOUNDS.minLat &&
    lat <= UIWANG_INCIDENT_BOUNDS.maxLat &&
    lng >= UIWANG_INCIDENT_BOUNDS.minLng &&
    lng <= UIWANG_INCIDENT_BOUNDS.maxLng
  ) {
    return true;
  }
  return /의왕|부곡IC|청계IC|학의JC|북의왕|고천|내손|포일|오전동|청계동|백운/.test(text);
}

/**
 * 경기도교통정보센터(GITS) 실시간 돌발상황 조회 (의왕시 및 인접 접속 IC 필터링).
 * L1 + L2(Neon) 90초 공용 캐시로 다중 접속 시 상류 호출을 최소화한다.
 */
export async function fetchUiwangGitsIncidents(): Promise<Incident[]> {
  try {
    const cached = await fetchWithSharedCache<Incident[]>({
      key: "gits-incidents-uiwang-v1",
      ttlMs: 90_000,
      staleMaxMs: 20 * 60_000,
      failCooldownMs: 45_000,
      provider: "gits",
      fetcher: async () => {
        const res = await timedFetch(
          "https://gits.gg.go.kr/web/map/webLoadINCIData.do",
          {
            headers: {
              Accept: "text/plain, */*",
              Referer: "https://gits.gg.go.kr/web/map/webMap.do",
              "User-Agent": "Mozilla/5.0 (compatible; UiwangInside/1.0)",
            },
          },
          8_000,
        );
        if (!res.ok) throw new Error(`GITS INCI HTTP ${res.status}`);
        const raw = await res.text();
        const records = raw
          .split("@")
          .map((s) => s.trim())
          .filter(Boolean);

        const out: Incident[] = [];
        const seen = new Set<string>();

        for (const rec of records) {
          const cols = rec.split("::");
          if (cols.length < 13) continue;
          const id = (cols[0] ?? "").trim();
          const lng = Number(cols[1]);
          const lat = Number(cols[2]);
          if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat === 0 || lng === 0) continue;

          const startRaw = cols[3] ?? "";
          const lane = (cols[9] ?? "").trim();
          const roadName = (cols[10] ?? "").trim();
          const section = (cols[11] ?? "").trim();
          const message = (cols[12] ?? "").trim();
          const location = (cols[13] ?? "").trim();
          const category = (cols[14] ?? "").trim();

          const fullText = `${roadName} ${section} ${message} ${location}`;
          if (!isUiwangIncident(lat, lng, fullText)) continue;

          const dedupKey = id || `${roadName}|${lat.toFixed(4)}|${lng.toFixed(4)}`;
          if (seen.has(dedupKey)) continue;
          seen.add(dedupKey);

          const bracketMatch = message.match(/^\[([^\]]+)\]/);
          const typeLabel = bracketMatch?.[1]?.trim() || category || "돌발상황";
          const cleanRoad = [roadName, section].filter(Boolean).join(" ").trim() || location || "의왕 주요 도로";
          const msgBody =
            message ||
            [roadName, section, lane ? `${lane} 통제` : ""].filter(Boolean).join(" ");

          out.push({
            id: `gits-${id || out.length}`,
            kind: classifyGitsIncident(category || typeLabel, msgBody),
            type: typeLabel,
            message: msgBody,
            road: cleanRoad,
            lat,
            lng,
            startedAt: parseKstDateTime(startRaw),
          });
        }

        return { value: out };
      },
    });
    return cached.value;
  } catch (e) {
    console.warn("[gitsTraffic:incidents]", e instanceof Error ? e.message : e);
    return [];
  }
}
