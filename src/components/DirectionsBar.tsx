"use client";

/**
 * 다중 길찾기 액션 바 (카카오맵 · 네이버지도 · 티맵).
 *
 * 자차 출퇴근·외부 방문객이 선호하는 내비게이션으로 1-탭 이동할 수 있도록 통일한다.
 * - 카카오맵: 모바일 앱 또는 웹 길찾기 즉시 실행
 * - 네이버지도: 목적지 주소·명칭 검색 및 길찾기 연동
 * - 티맵(Tmap): 모바일에서는 tmap:// 앱 스킴을 호출하고, 데스크톱/미설치 환경에서는
 *   티맵 모빌리티 웹 안내 또는 카카오 길찾기 폴백 없이 안전하게 열리도록 처리한다.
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
      // 데스크톱에서는 티맵 앱 스킴을 열 수 없으므로 네이버지도 길찾기 검색으로 안내
      window.open(naverUrl, "_blank", "noopener,noreferrer");
    }
  };

  const btnHeight = compact ? "min-h-[40px]" : "min-h-[44px]";

  return (
    <div className="mt-3 space-y-1.5">
      {(phone || externalUrl) && (
        <div className="flex gap-1.5">
          {phone && (
            <a
              href={`tel:${phone}`}
              className={`brand-fill press inline-flex ${btnHeight} flex-1 items-center justify-center gap-1.5 rounded-[var(--radius-full)] border px-3 text-[length:var(--text-xs)] font-extrabold`}
            >
              <span aria-hidden>📞</span>
              <span className="truncate">{phone}</span>
            </a>
          )}
          {externalUrl && (
            <a
              href={externalUrl}
              target="_blank"
              rel="noreferrer noopener"
              className={`press inline-flex ${btnHeight} ${
                phone ? "shrink-0 px-3.5" : "flex-1"
              } items-center justify-center rounded-[var(--radius-full)] border border-[var(--border)] bg-[var(--surface-2)] text-[length:var(--text-xs)] font-bold hover:border-[var(--brand)]/50`}
              title="상세 안내 페이지 열기"
            >
              상세 ↗
            </a>
          )}
        </div>
      )}

      <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="길찾기 앱 선택">
        <a
          href={kakaoUrl}
          target="_blank"
          rel="noreferrer noopener"
          className={`press inline-flex ${btnHeight} items-center justify-center gap-1 rounded-[var(--radius-full)] border border-amber-400/50 bg-amber-400/15 px-2 text-[12px] font-extrabold text-[var(--text)] hover:bg-amber-400/25`}
          title="카카오맵 길찾기"
        >
          <span aria-hidden className="inline-block h-2 w-2 rounded-full bg-amber-500" />
          <span>카카오맵</span>
        </a>
        <a
          href={naverUrl}
          target="_blank"
          rel="noreferrer noopener"
          className={`press inline-flex ${btnHeight} items-center justify-center gap-1 rounded-[var(--radius-full)] border border-emerald-500/40 bg-emerald-500/12 px-2 text-[12px] font-extrabold text-[var(--text)] hover:bg-emerald-500/22`}
          title="네이버지도로 보기"
        >
          <span aria-hidden className="inline-block h-2 w-2 rounded-full bg-emerald-500" />
          <span>네이버</span>
        </a>
        <button
          type="button"
          onClick={handleOpenTmap}
          className={`press inline-flex ${btnHeight} items-center justify-center gap-1 rounded-[var(--radius-full)] border border-sky-500/40 bg-sky-500/12 px-2 text-[12px] font-extrabold text-[var(--text)] hover:bg-sky-500/22`}
          title="모바일 티맵(Tmap) 내비게이션 실행"
        >
          <span aria-hidden className="inline-block h-2 w-2 rounded-full bg-sky-500" />
          <span>티맵</span>
        </button>
      </div>
    </div>
  );
}
