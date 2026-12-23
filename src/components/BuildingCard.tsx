"use client";

import useSWR from "swr";
import MapCard from "@/components/MapCard";
import { formatDistance } from "@/lib/format";
import type { ApiEnvelope } from "@/lib/types";
import type { BuildingInfoPayload, NearbyCivicItem, PickedBuilding } from "@/lib/map3d";

const fetcher = (url: string) => fetch(url).then((r) => r.json());

const CIVIC_ICON: Record<NearbyCivicItem["kind"], string> = {
  park: "🌳",
  parking: "🅿️",
  toilet: "🚻",
  factory: "🏭",
};

/**
 * 3D 지도에서 건물을 눌렀을 때 뜨는 상세 카드.
 *
 * 벡터 타일의 높이·건축물대장 층수(없으면 추정)·SRTM 해발고도와
 * /api/building 역지오코딩(도로명주소·건물명) 및 반경 내 의왕시 공공시설을 함께 보여준다.
 */
export default function BuildingCard({
  building,
  onFocusPoint,
  onClose,
}: {
  building: PickedBuilding;
  onFocusPoint?: (lat: number, lng: number) => void;
  onClose: () => void;
}) {
  const key = `/api/building?lat=${building.lat.toFixed(4)}&lng=${building.lng.toFixed(4)}`;
  const { data, isLoading } = useSWR<ApiEnvelope<BuildingInfoPayload>>(key, fetcher, {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    dedupingInterval: 10 * 60_000,
  });

  const info = data?.ok ? data.data : null;
  const title =
    info?.buildingName ||
    building.osmName ||
    (info?.roadAddress ? info.roadAddress.replace(/^경기도\s*의왕시\s*/, "") : "") ||
    (building.dong ? `${building.dong} 3D 건축물` : "의왕시 건축물");

  const address = info?.roadAddress || info?.lotAddress || "";
  const subtitleBits = [
    info?.dong ?? building.dong,
    building.buildingClass && building.buildingClass !== "yes" ? building.buildingClass : null,
    address ? address.replace(/^경기도\s*의왕시\s*/, "") : isLoading ? "주소 확인 중…" : null,
  ].filter(Boolean);

  return (
    <MapCard
      title={title}
      accent="#4f6d9a"
      subtitle={subtitleBits.join(" · ") || "3D 건물 정보"}
      copyAddress={address || undefined}
      share={{
        title,
        text: [address, building.heightM ? `높이 약 ${Math.round(building.heightM)}m` : ""]
          .filter(Boolean)
          .join(" · "),
        lat: building.lat,
        lng: building.lng,
      }}
      onClose={onClose}
    >
      {/* 건축물 3D 입체 제원 */}
      <div className="mt-3 grid grid-cols-3 gap-1.5">
        <div className="rounded-[var(--radius)] bg-[var(--surface-2)] px-2.5 py-2 text-center">
          <div className="text-[11px] font-bold text-[var(--text-faint)]">건물 높이</div>
          <div className="tnum mt-0.5 text-[length:var(--text-base)] font-extrabold">
            {building.heightM != null && building.heightM > 0
              ? `약 ${Math.round(building.heightM)}m`
              : "미상"}
          </div>
        </div>
        <div className="rounded-[var(--radius)] bg-[var(--surface-2)] px-2.5 py-2 text-center">
          <div className="text-[11px] font-bold text-[var(--text-faint)]">
            {building.register ? "층수" : "추정 층수"}
          </div>
          <div className="tnum mt-0.5 text-[length:var(--text-base)] font-extrabold">
            {building.estimatedFloors != null && building.estimatedFloors > 0
              ? building.register
                ? `${building.estimatedFloors}층`
                : `약 ${building.estimatedFloors}층`
              : "미상"}
          </div>
        </div>
        <div className="rounded-[var(--radius)] bg-[var(--surface-2)] px-2.5 py-2 text-center">
          <div className="text-[11px] font-bold text-[var(--text-faint)]">지반 고도</div>
          <div className="tnum mt-0.5 text-[length:var(--text-base)] font-extrabold">
            {building.elevationM != null ? `해발 ${Math.round(building.elevationM)}m` : "미상"}
          </div>
        </div>
      </div>

      {building.register && (
        <p className="mt-2 text-[length:var(--text-xs)] text-[var(--text-muted)]">
          {[
            `건축물대장 · 지상 ${building.estimatedFloors}층`,
            building.register.underground > 0 ? `지하 ${building.register.underground}층` : null,
            building.register.year ? `${building.register.year}년 사용승인` : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}

      {/* 지번 / 도로명 주소 */}
      {(info?.roadAddress || info?.lotAddress) && (
        <div className="mt-2.5 space-y-0.5 text-[length:var(--text-xs)] text-[var(--text-muted)]">
          {info.roadAddress && <p>도로명 · {info.roadAddress}</p>}
          {info.lotAddress && info.lotAddress !== info.roadAddress && (
            <p className="text-[var(--text-faint)]">지번 · {info.lotAddress}</p>
          )}
        </div>
      )}

      {/* 반경 350m 내 의왕시 공공시설 */}
      {info && info.nearby.length > 0 && (
        <div className="mt-3">
          <div className="mb-1.5 text-[length:var(--text-2xs)] font-extrabold text-[var(--text-muted)]">
            주변 공공시설 (반경 350m)
          </div>
          <div className="flex flex-wrap gap-1.5">
            {info.nearby.slice(0, 4).map((n) => (
              <button
                key={`${n.kind}:${n.name}`}
                type="button"
                onClick={() => onFocusPoint?.(n.lat, n.lng)}
                className="press flex items-center gap-1 rounded-[var(--radius-full)] border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1 text-left text-[12px] font-semibold text-[var(--text)]"
                title={n.detail}
              >
                <span aria-hidden>{CIVIC_ICON[n.kind]}</span>
                <span className="max-w-[140px] truncate">{n.name}</span>
                <span className="tnum text-[11px] text-[var(--text-faint)]">
                  {formatDistance(n.distanceM)}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="mt-3 flex gap-2">
        <a
          href={`https://map.kakao.com/link/to/${encodeURIComponent(title)},${building.lat},${building.lng}`}
          target="_blank"
          rel="noreferrer noopener"
          className="brand-fill press inline-flex min-h-[44px] flex-1 items-center justify-center rounded-[var(--radius-full)] border text-[length:var(--text-sm)] font-bold"
        >
          카카오맵 길찾기 ↗
        </a>
        <a
          href={`https://map.naver.com/p/search/${encodeURIComponent(address || title)}`}
          target="_blank"
          rel="noreferrer noopener"
          className="press inline-flex min-h-[44px] flex-1 items-center justify-center rounded-[var(--radius-full)] border border-[var(--border)] bg-[var(--surface-2)] text-[length:var(--text-sm)] font-bold hover:border-[var(--brand)]/50"
        >
          네이버지도 ↗
        </a>
      </div>
    </MapCard>
  );
}
