import raw from "@/data/uiwang-overture-places.json";
import { dongFor, haversine } from "./geo";
import type { CategoryKey } from "./uiwang";
import type { LibrariesPayload, LibraryItem, Place } from "./types";

interface OverturePlaceRow {
  id: string;
  name: string;
  category: CategoryKey;
  categoryName: string;
  phone: string;
  address: string;
  lat: number;
  lng: number;
  url: string;
}

interface OvertureLibraryRow {
  id: string;
  name: string;
  address: string;
  phone: string;
  lat: number;
  lng: number;
  homepage: string;
}

const DATASET = raw as {
  release: string;
  places: OverturePlaceRow[];
  libraries: OvertureLibraryRow[];
};

/**
 * Overture Maps (2026-11-18.0) 의왕시 실측 POI 폴백 조회.
 * 카카오 로컬·Overpass 상류 조회가 불가하거나 0건일 때 빈 지도가 되지 않도록
 * 의왕시 경계 내부 검증 좌표 데이터를 즉시 반환한다.
 */
export function queryOverturePlaces(
  codes: CategoryKey[],
  rect: string,
  center: { lat: number; lng: number },
): Place[] {
  const codeSet = new Set(codes);
  const parts = rect.split(",").map(Number);
  const hasRect = parts.length === 4 && parts.every(Number.isFinite);
  const [minLng, minLat, maxLng, maxLat] = hasRect ? parts : [-180, -90, 180, 90];

  const out: Place[] = [];
  for (const row of DATASET.places) {
    if (!codeSet.has(row.category)) continue;
    if (row.lng < minLng || row.lng > maxLng || row.lat < minLat || row.lat > maxLat) continue;
    out.push({
      id: row.id,
      name: row.name,
      category: row.category,
      categoryName: row.categoryName,
      phone: row.phone,
      address: row.address,
      roadAddress: row.address,
      lat: row.lat,
      lng: row.lng,
      distance: haversine(center.lat, center.lng, row.lat, row.lng),
      url: row.url,
    });
  }

  out.sort((a, b) => (a.distance ?? 0) - (b.distance ?? 0));
  return out;
}

export function getOvertureLibraries(): LibrariesPayload {
  const libraries: LibraryItem[] = DATASET.libraries
    .map((row) => ({
      id: row.id,
      name: row.name,
      kind: "공공도서관",
      address: row.address,
      phone: row.phone,
      lat: row.lat,
      lng: row.lng,
      dong: dongFor(row.lat, row.lng) ?? "",
      seats: null,
      books: null,
      weekdayHours: "",
      weekendHours: "",
      closedDays: "",
      homepage: row.homepage || "https://www.uwlib.or.kr",
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "ko"));

  return {
    libraries,
    source: "odcloud",
    updatedAt: new Date().toISOString(),
  };
}
