"use client";

import Icon from "@/components/Icon";

/**
 * 다중 길찾기 세그먼트 바 (카카오맵 · 네이버지도 · 티맵).
 *
 * - 이모지 없이 정밀 모노라인 벡터 아이콘과 브랜드 모노그램(K · N · T) 세그먼트로 통일해
 *   카드 높이를 줄이고 시각적 일관성을 유지한다.
 */
export default function DirectionsBar({
  name,
  lat,
  lng,
  address,
  phone,
  externalUrl,
  compact = false,
}: {
  name: string;
  lat: number;
  lng: number;
  address?: string;
  phone?: string;
  externalUrl?: string;
  compact?: boolean;
}) {
  const cleanName = name.trim() || "목적지";
  const kakaoUrl = `https://map.kakao.com/link/to/${encodeURIComponent(cleanName)},${lat},${lng}`;
  const naverQuery = address ? `${address} ${cleanName}`.trim() : cleanName;
  const naverUrl = `https://map.naver.com/p/search/${encodeURIComponent(naverQuery)}`;

  const handleOpenTmap = () => {
    if (typeof window === "undefined") return;
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    if (isMobile) {
      window.location.href = `tmap://route?goalname=${encodeURIComponent(cleanName)}&goalx=${lng}&goaly=${lat}`;
    } else {
      window.open(naverUrl, "_blank", "noopener,noreferrer");
    }
  };

  const primaryH = compact ? "h-9" : "h-10";
  const navH = compact ? "h-8" : "h-9";

  return (
    <div className="mt-3 space-y-1.5">
      {(phone || externalUrl) && (
        <div className="flex gap-1.5">
          {phone && (
            <a
              href={`tel:${phone}`}
              className={`brand-fill press inline-flex ${primaryH} flex-1 items-center justify-center gap-1.5 rounded-[var(--radius-full)] border px-3 text-[13px] font-extrabold`}
            >
              <Icon name="phone" size={14} strokeWidth={2} />
              <span className="tnum truncate">{phone}</span>
            </a>
          )}
          {externalUrl && (
            <a
              href={externalUrl}
              target="_blank"
              rel="noreferrer noopener"
              className={`press inline-flex ${primaryH} ${
                phone ? "shrink-0 px-3.5" : "flex-1"
              } items-center justify-center gap-1 rounded-[var(--radius-full)] border border-[var(--border)] bg-[var(--surface-2)] text-[12.5px] font-bold text-[var(--text)] hover:border-[var(--brand)]/50`}
              title="상세 안내 페이지 열기"
            >
              <span>상세</span>
              <Icon name="externalLink" size={12.5} strokeWidth={2} />
            </a>
          )}
        </div>
      )}

      <div
        className="grid grid-cols-3 gap-1 rounded-[var(--radius)] border border-[var(--border)]/80 bg-[var(--surface-2)]/75 p-1"
        role="group"
        aria-label="길찾기 앱 선택"
      >
        <a
          href={kakaoUrl}
          target="_blank"
          rel="noreferrer noopener"
          className={`press inline-flex ${navH} items-center justify-center gap-1.5 rounded-[10px] bg-[var(--surface)]/85 px-2 text-[12px] font-bold text-[var(--text)] shadow-2xs transition hover:bg-[var(--surface)]`}
          title="카카오맵 길찾기"
        >
          <span
            aria-hidden
            className="grid h-4 w-4 shrink-0 place-items-center rounded-[4px] bg-[#FEE500] text-[9.5px] font-black leading-none text-[#191919]"
          >
            K
          </span>
          <span>카카오맵</span>
        </a>
        <a
          href={naverUrl}
          target="_blank"
          rel="noreferrer noopener"
          className={`press inline-flex ${navH} items-center justify-center gap-1.5 rounded-[10px] bg-[var(--surface)]/85 px-2 text-[12px] font-bold text-[var(--text)] shadow-2xs transition hover:bg-[var(--surface)]`}
          title="네이버지도로 보기"
        >
          <span
            aria-hidden
            className="grid h-4 w-4 shrink-0 place-items-center rounded-[4px] bg-[#03C75A] text-[9.5px] font-black leading-none text-white"
          >
            N
          </span>
          <span>네이버</span>
        </a>
        <button
          type="button"
          onClick={handleOpenTmap}
          className={`press inline-flex ${navH} items-center justify-center gap-1.5 rounded-[10px] bg-[var(--surface)]/85 px-2 text-[12px] font-bold text-[var(--text)] shadow-2xs transition hover:bg-[var(--surface)]`}
          title="모바일 티맵(Tmap) 내비게이션 실행"
        >
          <span
            aria-hidden
            className="grid h-4 w-4 shrink-0 place-items-center rounded-[4px] bg-[#0284C7] text-[9.5px] font-black leading-none text-white"
          >
            T
          </span>
          <span>티맵</span>
        </button>
      </div>
    </div>
  );
}
