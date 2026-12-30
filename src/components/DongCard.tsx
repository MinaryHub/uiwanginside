"use client";

import Icon from "@/components/Icon";
import { DONG_POPULATION, TOTAL_POPULATION, density } from "@/lib/population";
import { useSwipeDismiss } from "@/lib/useSwipeDismiss";
import { HAS_DONG_SCHEDULE } from "@/lib/waste";

/**
 * 행정동을 고르면 그 동의 인구·면적·공장 정보를 한눈에 보여주는 전경 인스펙터 카드.
 */
export default function DongCard({
  name,
  factoryCount,
  isHome = false,
  onToggleHome,
  onClose,
  onOpenWaste,
}: {
  name: string;
  factoryCount?: number;
  isHome?: boolean;
  onToggleHome?: (name: string) => void;
  onClose: () => void;
  onOpenWaste: () => void;
}) {
  const swipe = useSwipeDismiss(onClose, 56);
  const d = DONG_POPULATION.find((x) => x.name === name);
  if (!d) return null;

  const perKm = density(d.population, d.area);
  const share = ((d.population / TOTAL_POPULATION) * 100).toFixed(1);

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
        className="flex touch-none justify-center pt-2 pb-0.5 sm:hidden"
        aria-hidden
      >
        <span className="h-1 w-9 rounded-full bg-[var(--border-strong)] opacity-35" />
      </div>
      <div
        {...swipe.handlers}
        className="flex touch-none items-center gap-1.5 px-4 pt-1 sm:touch-auto sm:pt-3.5"
      >
        <h2 className="min-w-0 flex-1 truncate text-[17px] font-extrabold tracking-tight">
          {d.name}
        </h2>
        {onToggleHome && (
          <button
            type="button"
            onClick={() => onToggleHome(d.name)}
            aria-pressed={isHome}
            className={`press inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[var(--radius-full)] px-3 text-[12px] font-extrabold transition ${
              isHome ? "seg-pill-active" : "seg-pill"
            }`}
          >
            <Icon name="home" size={13} strokeWidth={2} />
            <span>{isHome ? "내 동네" : "내 동네 지정"}</span>
          </button>
        )}
        <button
          type="button"
          onClick={onClose}
          aria-label="닫기"
          className="press grid h-9 w-9 shrink-0 place-items-center rounded-[var(--radius-full)] text-[var(--text-muted)] transition hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
        >
          <Icon name="close" size={17} />
        </button>
      </div>

      <dl className="mx-4 mt-2.5 grid grid-cols-3 divide-x divide-[var(--border)] rounded-[var(--radius)] bg-[var(--surface-2)]/70 py-2 text-center">
        {[
          ["인구", d.population.toLocaleString("ko-KR"), "명"],
          ["면적", d.area.toLocaleString("ko-KR"), "km²"],
          ["인구밀도", perKm.toLocaleString("ko-KR"), "/km²"],
        ].map(([label, v, unit]) => (
          <div key={label} className="px-2">
            <dt className="text-[11px] font-semibold text-[var(--text-muted)]">{label}</dt>
            <dd className="tnum mt-0.5 truncate text-[15.5px] font-extrabold text-[var(--text)]">
              {v}
              <span className="ml-0.5 text-[11px] font-semibold text-[var(--text-muted)]">
                {unit}
              </span>
            </dd>
          </div>
        ))}
      </dl>

      <p className="px-4 pb-3 pt-2 text-[12.5px] leading-relaxed text-[var(--text-muted)]">
        의왕시 인구의 <b className="tnum text-[var(--text)]">{share}%</b>
        {factoryCount != null && factoryCount > 0 && (
          <>
            {" · 등록 공장 "}
            <b className="tnum text-[var(--text)]">{factoryCount.toLocaleString("ko-KR")}곳</b>
          </>
        )}
        {" · 법정동 "}
        {d.legalDongs.join(", ")}
      </p>

      {!HAS_DONG_SCHEDULE && (
        <button
          type="button"
          onClick={onOpenWaste}
          className="flex min-h-[42px] w-full items-center gap-2 border-t border-[var(--border)] px-4 py-2 text-left text-[12.5px] transition hover:bg-[var(--surface-2)]/60"
        >
          <Icon name="recycle" size={14} className="shrink-0 text-[var(--brand)]" />
          <span className="flex-1 text-[var(--text-muted)]">
            쓰레기 배출 시간은 의왕시 전역이 동일합니다
          </span>
          <span className="inline-flex shrink-0 items-center gap-0.5 font-bold text-[var(--brand)]">
            <span>안내</span>
            <Icon name="chevronRight" size={12.5} strokeWidth={2.2} />
          </span>
        </button>
      )}
    </div>
  );
}
