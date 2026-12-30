"use client";

import Icon from "@/components/Icon";
import CardActions from "@/components/CardActions";
import DirectionsBar from "@/components/DirectionsBar";
import SchoolFacts from "@/components/SchoolFacts";
import PlaceHours from "@/components/PlaceHours";
import { formatDistance } from "@/lib/format";
import { CATEGORY_MAP } from "@/lib/uiwang";
import { useSwipeDismiss } from "@/lib/useSwipeDismiss";
import type { MedicalPlace, Place } from "@/lib/types";

/**
 * 지도에서 선택한 장소의 전경 인스펙터 카드 (.glass-elevated).
 *
 * - 복사·공유 보조 액션을 헤더 우측 아이콘으로 올려 카드 높이를 약 30% 줄이고,
 *   데스크톱에서 좌측 패널이 열려 있을 때 남은 지도 영역 중앙(.inspector-card)에 배치된다.
 */
export default function PlaceDetailCard({
  place,
  medical,
  medicalDay,
  onClose,
}: {
  place: Place;
  medical: MedicalPlace[];
  medicalDay: number;
  onClose: () => void;
}) {
  const swipe = useSwipeDismiss(onClose, 56);
  const def = CATEGORY_MAP[place.category] ?? CATEGORY_MAP.ETC;
  const distance = formatDistance(place.distance);
  const detailText =
    place.categoryName && place.categoryName.trim() !== def.label
      ? place.categoryName.trim()
      : null;

  return (
    <div
      style={
        swipe.dragging
          ? { transform: `translateY(${swipe.dragY}px)`, transition: "none" }
          : undefined
      }
      className="glass-elevated inspector-card pointer-events-auto pop-in absolute inset-x-3 bottom-[calc(var(--dock-h)+10px)] z-30 mx-auto max-w-[432px] overflow-hidden rounded-[var(--radius-xl)] transition-[transform,left,right] duration-150"
    >
      <div
        {...swipe.handlers}
        className="flex touch-none justify-center pt-2 pb-1 sm:hidden"
        aria-hidden
      >
        <span className="h-1 w-9 rounded-full bg-[var(--border-strong)] opacity-35" />
      </div>
      <div className="thin-scroll max-h-[56dvh] overflow-y-auto overscroll-contain px-4 pb-4 pt-1 sm:p-4">
        <div {...swipe.handlers} className="flex touch-none items-start gap-1.5 sm:touch-auto">
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-[17px] font-extrabold tracking-tight">
              {place.name}
            </h3>
            <p className="mt-0.5 flex items-center gap-1.5 text-[12.5px] text-[var(--text-muted)]">
              <span
                aria-hidden
                className="h-1.5 w-1.5 shrink-0 rounded-full"
                style={{ background: def.color }}
              />
              <span className="font-semibold">{def.label}</span>
              {distance && <span className="tnum">· {distance}</span>}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-0.5">
            <CardActions
              variant="header"
              copyAddress={place.roadAddress || place.address || undefined}
              share={{
                title: place.name,
                text: place.roadAddress || place.address || def.label,
                lat: place.lat,
                lng: place.lng,
              }}
            />
            <button
              type="button"
              onClick={onClose}
              aria-label="닫기"
              className="press grid h-9 w-9 shrink-0 place-items-center rounded-[var(--radius-full)] text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
            >
              <Icon name="close" size={17} />
            </button>
          </div>
        </div>

        {detailText && (
          <p className="mt-2.5 border-l-2 border-[var(--brand)] pl-2.5 text-[12.5px] font-semibold leading-snug text-[var(--text)]">
            {detailText}
          </p>
        )}

        <PlaceHours place={place} medical={medical} day={medicalDay} />

        {(place.roadAddress || place.address) && (
          <p className="mt-2 text-[12.5px] leading-relaxed text-[var(--text-muted)]">
            {place.roadAddress || place.address}
          </p>
        )}

        <DirectionsBar
          name={place.name}
          lat={place.lat}
          lng={place.lng}
          address={place.roadAddress || place.address || undefined}
          phone={place.phone || undefined}
          externalUrl={place.url || undefined}
        />

        {place.category === "SC4" && <SchoolFacts name={place.name} />}
      </div>
    </div>
  );
}
