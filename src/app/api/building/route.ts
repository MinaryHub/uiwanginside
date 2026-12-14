import { ok, fail, timedFetch, nowISO } from "@/lib/fetcher";
import { dongFor, haversine, isInsideUiwang } from "@/lib/geo";
import { fetchWithSharedCache } from "@/lib/sharedCache";
import {
  UIWANG_PARKS,
  UIWANG_PARKING,
  UIWANG_TOILETS,
} from "@/lib/uiwang-facilities";
import { UIWANG_FACTORIES } from "@/lib/uiwang-factories";
import type { BuildingInfoPayload, NearbyCivicItem } from "@/lib/map3d";

export const dynamic = "force-dynamic";
export const maxDuration = 12;

const EMPTY = (lat: number, lng: number): BuildingInfoPayload => ({
  lat,
  lng,
  dong: dongFor(lat, lng),
  buildingName: "",
  roadAddress: "",
  lotAddress: "",
  source: "local",
  nearby: [],
  updatedAt: nowISO(),
});

function findNearbyCivic(lat: number, lng: number, radiusM = 350): NearbyCivicItem[] {
  const found: NearbyCivicItem[] = [];

  for (const p of UIWANG_PARKS) {
    const d = haversine(lat, lng, p.lat, p.lng);
    if (d <= radiusM) {
      found.push({ kind: "park", name: p.name, detail: p.kind || "공원", distanceM: d, lat: p.lat, lng: p.lng });
    }
  }
  for (const p of UIWANG_PARKING) {
    const d = haversine(lat, lng, p.lat, p.lng);
    if (d <= radiusM) {
      found.push({
        kind: "parking",
        name: p.name,
        detail: [p.fee, p.slots ? `${p.slots}면` : ""].filter(Boolean).join(" · ") || "공영주차장",
        distanceM: d,
        lat: p.lat,
        lng: p.lng,
      });
    }
  }
  for (const t of UIWANG_TOILETS) {
    const d = haversine(lat, lng, t.lat, t.lng);
    if (d <= radiusM) {
      found.push({
        kind: "toilet",
        name: t.name,
        detail: t.hours || "공중화장실",
        distanceM: d,
        lat: t.lat,
        lng: t.lng,
      });
    }
  }
  for (const f of UIWANG_FACTORIES) {
    if (f.lat == null || f.lng == null) continue;
    const d = haversine(lat, lng, f.lat, f.lng);
    if (d <= 220) {
      found.push({
        kind: "factory",
        name: f.name,
        detail: f.industry || "등록 공장",
        distanceM: d,
        lat: f.lat,
        lng: f.lng,
      });
    }
  }

  found.sort((a, b) => a.distanceM - b.distanceM);
  return found.slice(0, 6);
}

interface KakaoCoord2AddressDoc {
  road_address?: {
    address_name?: string;
    building_name?: string;
  } | null;
  address?: {
    address_name?: string;
  } | null;
}

async function lookupKakao(lat: number, lng: number, key: string) {
  const url = `https://dapi.kakao.com/v2/local/geo/coord2address.json?x=${lng}&y=${lat}&input_coord=WGS84`;
  const res = await timedFetch(url, { headers: { Authorization: `KakaoAK ${key}` } }, 6_000);
  if (!res.ok) throw new Error(`Kakao coord2address HTTP ${res.status}`);
  const json = (await res.json()) as { documents?: KakaoCoord2AddressDoc[] };
  const doc = json.documents?.[0];
  return {
    buildingName: (doc?.road_address?.building_name ?? "").trim(),
    roadAddress: (doc?.road_address?.address_name ?? "").trim(),
    lotAddress: (doc?.address?.address_name ?? "").trim(),
  };
}

async function lookupNominatim(lat: number, lng: number) {
  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=18&accept-language=ko`;
  const res = await timedFetch(
    url,
    { headers: { "User-Agent": "uiwanginside/1.0 (https://uiwanginside.minary.studio)" } },
    6_000,
  );
  if (!res.ok) throw new Error(`Nominatim HTTP ${res.status}`);
  const json = (await res.json()) as {
    name?: string;
    display_name?: string;
    address?: Record<string, string>;
  };
  const addr = json.address ?? {};
  const road = [addr.city || addr.town || "의왕시", addr.road, addr.house_number]
    .filter(Boolean)
    .join(" ");
  return {
    buildingName: (json.name ?? addr.building ?? "").trim(),
    roadAddress: road || (json.display_name ?? "").split(",").slice(0, 3).reverse().join(" ").trim(),
    lotAddress: "",
  };
}

export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const lat = Number(sp.get("lat"));
  const lng = Number(sp.get("lng"));

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return fail(EMPTY(0, 0), "좌표가 올바르지 않습니다.");
  }
  if (!isInsideUiwang(lat, lng)) {
    return fail(EMPTY(lat, lng), "의왕시 행정구역 안의 건물만 조회할 수 있습니다.");
  }

  // ~11m 격자로 정규화해 같은 건물 반복 클릭을 L1/L2/CDN 에서 재사용
  const latKey = lat.toFixed(4);
  const lngKey = lng.toFixed(4);
  const kakaoKey = process.env.KAKAO_REST_KEY;

  try {
    const cached = await fetchWithSharedCache<BuildingInfoPayload>({
      key: `building:${latKey}:${lngKey}`,
      ttlMs: 7 * 24 * 60 * 60_000,
      staleMaxMs: 30 * 24 * 60 * 60_000,
      failCooldownMs: 45_000,
      provider: kakaoKey ? "kakao" : "osm",
      useDb: true,
      fetcher: async () => {
        const dong = dongFor(lat, lng);
        const nearby = findNearbyCivic(lat, lng);
        let buildingName = "";
        let roadAddress = "";
        let lotAddress = "";
        let source: BuildingInfoPayload["source"] = "local";

        if (kakaoKey) {
          try {
            const k = await lookupKakao(lat, lng, kakaoKey);
            buildingName = k.buildingName;
            roadAddress = k.roadAddress;
            lotAddress = k.lotAddress;
            source = "kakao";
          } catch (e) {
            console.warn("[building:kakao]", e instanceof Error ? e.message : e);
          }
        }

        if (source === "local") {
          try {
            const o = await lookupNominatim(lat, lng);
            buildingName = o.buildingName;
            roadAddress = o.roadAddress;
            lotAddress = o.lotAddress;
            source = "osm";
          } catch (e) {
            console.warn("[building:osm]", e instanceof Error ? e.message : e);
          }
        }

        return {
          value: {
            lat,
            lng,
            dong,
            buildingName,
            roadAddress,
            lotAddress,
            source,
            nearby,
            updatedAt: nowISO(),
          },
        };
      },
    });
    return ok(cached.value, cached.notice, 3600);
  } catch (e) {
    console.error("[building]", e);
    return ok(
      {
        ...EMPTY(lat, lng),
        nearby: findNearbyCivic(lat, lng),
      },
      undefined,
      60,
    );
  }
}
