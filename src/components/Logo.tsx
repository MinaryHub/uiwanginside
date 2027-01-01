import { useId } from "react";

/**
 * 의왕 인사이드 브랜드 로고 (무마스크 고해상도 순수 벡터 SVG).
 *
 * 모바일 WebKit(iOS Safari)·Blink(Android Chrome)에서 backdrop-filter(.glass)나
 * overflow:hidden 내부의 SVG <mask>가 1배수 오프스크린 비트맵으로 래스터화되어
 * 3x~4x Retina 초기 화면에서 흐릿해지는 현상을 원천 차단하기 위해 <mask>와 분수 패딩을
 * 완전히 제거하고, 순수 벡터 클리핑과 백색 벡터 녹아웃 패스만으로 렌더링한다.
 */
export default function Logo({
  size = 28,
  className,
}: {
  size?: number;
  className?: string;
}) {
  const uid = useId().replace(/:/g, "");
  const badgeClipId = `${uid}-badge`;
  const globeClipId = `${uid}-globe`;
  const skyGradId = `${uid}-sky`;
  const mountainGradId = `${uid}-mountain`;
  const heartGradId = `${uid}-heart`;
  const sunGradId = `${uid}-sun`;

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full shadow-[0_1px_2.5px_rgba(15,23,42,0.14)] ${className ?? ""}`}
      style={{ width: size, height: size }}
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width={size}
        height={size}
        viewBox="0 0 256 256"
        role="img"
        aria-label="의왕 인사이드"
        shapeRendering="geometricPrecision"
        className="block shrink-0"
      >
        <defs>
          <clipPath id={badgeClipId}>
            <circle cx="128" cy="128" r="125" />
          </clipPath>
          <clipPath id={globeClipId}>
            <circle cx="127" cy="131.88" r="109.19" />
          </clipPath>
          <linearGradient id={skyGradId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#3AB5E6" />
            <stop offset="56%" stopColor="#63CAF1" />
            <stop offset="100%" stopColor="#88DCF9" />
          </linearGradient>
          <linearGradient id={mountainGradId} x1="16%" y1="62%" x2="86%" y2="38%">
            <stop offset="0%" stopColor="#C8DD1A" />
            <stop offset="48%" stopColor="#6EC228" />
            <stop offset="100%" stopColor="#159F47" />
          </linearGradient>
          <linearGradient id={heartGradId} x1="12%" y1="18%" x2="90%" y2="88%">
            <stop offset="0%" stopColor="#F466B0" />
            <stop offset="100%" stopColor="#D93588" />
          </linearGradient>
          <linearGradient id={sunGradId} x1="20%" y1="15%" x2="85%" y2="88%">
            <stop offset="0%" stopColor="#FFB238" />
            <stop offset="100%" stopColor="#F27B1D" />
          </linearGradient>
        </defs>

        {/* 원형 화이트 배지 바탕 */}
        <circle cx="128" cy="128" r="127" fill="#ffffff" />

        <g clipPath={`url(#${badgeClipId})`}>
          {/* 하늘 물결 9단 (우측 테이퍼 두께를 보강해 소형 모바일 고밀도 화면에서도 선명하게 표현) */}
          <g clipPath={`url(#${globeClipId})`} fill={`url(#${skyGradId})`}>
            <polygon points="9.75,21.35 183.38,24.48 183.38,28.33 9.75,32.09" />
            <polygon points="9.75,38.36 210.24,44.17 210.24,48.02 9.75,53.57" />
            <polygon points="9.75,60.73 228.13,67.44 228.13,71.29 9.75,77.74" />
            <polygon points="9.75,84 237.09,90.71 237.09,94.56 9.75,101.9" />
            <polygon points="9.75,107.27 241.56,113.98 241.56,117.83 9.75,125.17" />
            <polygon points="9.75,130.54 241.56,137.25 241.56,141.1 9.75,148.44" />
            <polygon points="9.75,153.81 238.88,160.52 238.88,164.37 9.75,171.71" />
            <polygon points="9.75,177.08 234.4,183.79 234.4,187.64 9.75,194.98" />
            <polygon points="9.75,197.67 111.78,203.04 111.78,206.97 9.75,213.78" />
          </g>

          {/* <mask> 없이 순수 벡터 백색 녹아웃 패스로 산·길·태양·하트 외곽 여백 분리 */}
          <path
            d="M 50.92 217.8 C 53.61 163.21 67.03 101.45 88.52 101.45 C 100.15 101.45 105.52 117.56 110.89 128.3 C 118.05 101.45 127.89 76.39 141.32 76.39 C 160.12 76.39 173.54 113.09 178.91 151.57 L 212.03 202.59 L 212.03 219.59 C 185.18 226.75 102.84 227.65 50.92 217.8 Z"
            fill="#ffffff"
            stroke="#ffffff"
            strokeWidth="10.4"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          <circle cx="197.7" cy="88.92" r="20.5" fill="#ffffff" />
          <path
            d="M 181.59 153.36 C 169.06 151.57 148.48 156.05 147.59 169.47 C 146.69 184.69 170.86 198.11 211.13 202.59 C 213.81 202.59 215.61 200.8 216.5 198.11 C 222.76 176.63 223.66 140.83 210.24 133.67 C 200.39 128.3 188.75 141.73 181.59 153.36 Z"
            fill="#ffffff"
            stroke="#ffffff"
            strokeWidth="9.5"
            strokeLinejoin="round"
          />

          {/* 쌍봉우리 산 + 곡선 도로 */}
          <path
            d="M 50.92 217.8 C 53.61 163.21 67.03 101.45 88.52 101.45 C 100.15 101.45 105.52 117.56 110.89 128.3 C 118.05 101.45 127.89 76.39 141.32 76.39 C 160.12 76.39 173.54 113.09 178.01 151.57 C 142.22 153.36 114.47 161.42 114.47 175.74 C 114.47 193.64 149.38 208.85 207.55 216.01 C 211.13 216.91 211.13 219.59 206.66 220.49 C 179.81 225.86 102.84 226.75 53.61 220.49 C 51.82 220.04 50.92 219.15 50.92 217.8 Z"
            fill={`url(#${mountainGradId})`}
          />

          {/* 주황 태양 */}
          <circle cx="197.7" cy="88.92" r="15.1" fill={`url(#${sunGradId})`} />

          {/* 핑크 하트 */}
          <path
            d="M 181.59 153.36 C 169.06 151.57 148.48 156.05 147.59 169.47 C 146.69 184.69 170.86 198.11 211.13 202.59 C 213.81 202.59 215.61 200.8 216.5 198.11 C 222.76 176.63 223.66 140.83 210.24 133.67 C 200.39 128.3 188.75 141.73 181.59 153.36 Z"
            fill={`url(#${heartGradId})`}
          />
        </g>

        {/* 벡터 헤어라인 외곽 링 (CSS overflow-hidden 클리핑 계단 현상 방지) */}
        <circle
          cx="128"
          cy="128"
          r="126"
          fill="none"
          stroke="#0f172a"
          strokeOpacity="0.09"
          strokeWidth="2"
        />
      </svg>
    </span>
  );
}
