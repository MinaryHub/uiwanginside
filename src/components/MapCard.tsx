"use client";

import Icon from "@/components/Icon";
import CardActions from "@/components/CardActions";
import { useSwipeDismiss } from "@/lib/useSwipeDismiss";
import type { SharePayload } from "@/lib/share";
import type { ReactNode } from "react";

/**
 * 지도에서 선택한 마커·건물·정류소의 전경 인스펙터 카드 (.glass-elevated).
 *
 * - 데스크톱에서 좌측 패널이 열려 있으면 남은 지도 영역 중앙(.inspector-card)으로 자동 오프셋되어
 *   사이드바나 포커스된 피사체를 가리지 않는다.
 * - 주소 복사·위치 공유 액션을 헤더 아이콘으로 올려 카드 세로 높이를 경량화했다.
 */
export default function MapCard({
  title,
  subtitle,
  accent,
  copyAddress,
  share,
  headerExtra,
  onClose,
  children,
}: {
  title: string;
  subtitle?: ReactNode;
  accent?: string;
  copyAddress?: string;
  share?: SharePayload;
  headerExtra?: ReactNode;
  onClose: () => void;
  children?: ReactNode;
}) {
  const swipe = useSwipeDismiss(onClose, 56);

  return (
    <div
      style={
        swipe.dragging
          ? { transform: `translateY(${swipe.dragY}px)`, transition: "none" }
          : undefined
      }
      className="glass-elevated inspector-card pop-in absolute inset-x-3 bottom-[calc(var(--dock-h)+10px)] z-30 mx-auto max-w-[432px] overflow-hidden rounded-[var(--radius-xl)] transition-[transform,left,right] duration-150"
    >
      <div
        {...swipe.handlers}
        className="flex touch-none justify-center pt-2 pb-1 sm:hidden"
        aria-hidden
      >
        <span className="h-1 w-9 rounded-full bg-[var(--border-strong)] opacity-35" />
      </div>

      <div className="thin-scroll max-h-[54dvh] overflow-y-auto overscroll-contain px-4 pb-4 pt-1 sm:p-4">
        <div {...swipe.handlers} className="flex touch-none items-start gap-1.5 sm:touch-auto">
          <div className="min-w-0 flex-1">
            <h3 className="flex items-center gap-2 truncate text-[17px] font-extrabold tracking-tight">
              {accent && (
                <span
                  aria-hidden
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ background: accent }}
                />
              )}
              <span className="truncate">{title}</span>
            </h3>
            {subtitle && (
              <div className="mt-0.5 text-[12.5px] font-medium text-[var(--text-muted)]">
                {subtitle}
              </div>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-0.5">
            {headerExtra}
            {(copyAddress || share) && (
              <CardActions copyAddress={copyAddress} share={share} variant="header" />
            )}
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
        {children}
      </div>
    </div>
  );
}
