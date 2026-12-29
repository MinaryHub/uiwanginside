"use client";

import useSWR from "swr";
import DirectionsBar from "@/components/DirectionsBar";
import MapCard from "@/components/MapCard";
import { formatDistance } from "@/lib/format";
import type { ApiEnvelope, AptTradePayload } from "@/lib/types";
import type { BuildingInfoPayload, NearbyCivicItem, PickedBuilding } from "@/lib/map3d";

const fetcher = (url: string) => fetch(url).then((r) => r.json());

const CIVIC_ICON: Record<NearbyCivicItem["kind"], string> = {
  park: "🌳",
  parking: "🅿️",
  toilet: "🚻",
  factory: "🏭",
};

const APT_NAME_RE =
  /아파트|단지|그랑블|자이|푸르지오|래미안|캐슬|위브|편한세상|더샵|포레|힐스|아이파크|퍼스비엘|해링턴|우미린|센트라인|데시앙|주공|빌리지|타운|\d{3,4}동/;

/**
 * 3D 지도에서 건물을 눌렀을 때 뜨는 상세 카드.
 *
 * 벡터 타일의 높이·건축물대장 층수(없으면 추정)·SRTM 해발고도와
 * /api/building 역지오코딩(도로명주소·건물명), 공동주택(아파트) 최근 실거래가 연동,
 * 반경 내 의왕시 공공시설 및 다중 내비게이션(카카오·네이버·티맵)을 함께 보여준다.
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
  const rawAptName = info?.buildingName || building.osmName || "";
  const title =
    rawAptName ||
    (info?.roadAddress ? info.roadAddress.replace(/^경기도\s*의왕시\s*/, "") : "") ||
    (building.dong ? `${building.dong} 3D 건축물` : "의왕시 건축물");

  const isResidentialCandidate =
    building.buildingClass === "apartments" ||
    building.buildingClass === "residential" ||
    APT_NAME_RE.test(rawAptName) ||
    ((building.estimatedFloors ?? 0) >= 7 && !/상가|타워|빌딩|센터|학교|공장|병원/.test(rawAptName));

  const tradeKey =
    isResidentialCandidate && (rawAptName || info?.lotAddress)
      ? `/api/apt-trade?name=${encodeURIComponent(rawAptName)}&lot=${encodeURIComponent(
          info?.lotAddress ?? "",
        )}&dong=${encodeURIComponent(info?.dong ?? building.dong ?? "")}`
      : null;

  const { data: tradeRes } = useSWR<ApiEnvelope<AptTradePayload>>(tradeKey, fetcher, {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    dedupingInterval: 30 * 60_000,
  });
  const trades = tradeRes?.ok ? tradeRes.data.trades : [];

  const address = info?.roadAddress || info?.lotAddress || "";
  const subtitleBits = [
    info?.dong ?? building.dong,
    building.buildingClass && building.buildingClass !== "yes" ? building.buildingClass : null,
    address ? address.replace(/^경기도\s*의왕시\s*/, "") : isLoading ? "주소 확인 중…" : null,
  ].filter(Boolean);

  const realEstateQuery = encodeURIComponent(
    `의왕시 ${rawAptName || (address ? address.replace(/^경기도\s*의왕시\s*/, "") : title)}`.trim(),
  );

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

      {/* 공동주택(아파트) 국토부 실거래가 & 단지 시세 연동 */}
      {isResidentialCandidate && (
        <div className="mt-2.5 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-2)]/75 p-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11.5px] font-extrabold text-[var(--text)]">
              🏠 공동주택 실거래 · 시세
            </span>
            <div className="flex items-center gap-1">
              <a
                href="https://rt.molit.go.kr"
                target="_blank"
                rel="noreferrer noopener"
                className="press rounded-full border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[10.5px] font-bold text-[var(--text-muted)] hover:text-[var(--text)]"
              >
                국토부 실거래 ↗
              </a>
              <a
                href={`https://new.land.naver.com/search?sk=${realEstateQuery}`}
                target="_blank"
                rel="noreferrer noopener"
                className="press rounded-full border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[10.5px] font-bold text-[var(--brand)]"
              >
                단지 시세 ↗
              </a>
            </div>
          </div>

          {trades.length > 0 ? (
            <ul className="mt-1.5 divide-y divide-[var(--border)]/70 text-[11.5px]">
              {trades.slice(0, 3).map((t, idx) => (
                <li
                  key={`${t.dealDate}:${t.areaM2}:${t.floor}:${idx}`}
                  className="flex items-center justify-between py-1"
                >
                  <span className="tnum text-[var(--text-muted)]">
                    {t.dealDate} · 전용 {t.areaM2}m² · {t.floor}층
                  </span>
                  <span className="tnum font-extrabold text-[var(--brand)]">{t.priceLabel}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-[11px] text-[var(--text-muted)]">
              국토부 실거래가 공개시스템 및 단지별 매매·전월세 시세를 바로 확인할 수 있습니다.
            </p>
          )}
        </div>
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

      <DirectionsBar
        name={title}
        lat={building.lat}
        lng={building.lng}
        address={address || undefined}
      />
    </MapCard>
  );
}
