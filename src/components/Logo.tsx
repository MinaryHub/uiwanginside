import { useId } from "react";

/**
 * 의왕 인사이드 브랜드 로고 (고해상도 순수 벡터 SVG).
 *
 * 저해상도 래스터 이미지를 축소할 때 생기는 계단 현상·흐림을 없애기 위해
 * 의왕시 심볼(하늘 물결 · 쌍봉우리 산 · 곡선 길 · 핑크 하트 · 주황 태양)을
 * 정밀 베지어 벡터 패스로 직접 렌더링한다.
 */
export default function Logo({
  size = 28,
  className,
}: {
  size?: number;
  className?: string;
}) {
  const uid = useId().replace(/:/g, "");
  const clipId = `${uid}-globe`;
  const maskId = `${uid}-mask`;
  const skyGradId = `${uid}-sky`;
  const mountainGradId = `${uid}-mountain`;
  const heartGradId = `${uid}-heart`;
  const sunGradId = `${uid}-sun`;

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-white p-[1.5px] shadow-[0_1px_2.5px_rgba(15,23,42,0.12)] ring-1 ring-black/[0.06] dark:ring-white/20 ${className ?? ""}`}
      style={{ width: size, height: size }}
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 256 256"
        role="img"
        aria-label="의왕 인사이드"
        shapeRendering="geometricPrecision"
        className="h-full w-full"
      >
        <defs>
          <clipPath id={clipId}>
            <circle cx="127" cy="135" r="122" />
          </clipPath>
          <mask id={maskId}>
            <rect width="256" height="256" fill="#ffffff" />
            <path
              d="M 42 231 C 45 170 60 101 84 101 C 97 101 103 119 109 131 C 117 101 128 73 143 73 C 164 73 179 114 185 157 L 222 214 L 222 233 C 192 241 100 242 42 231 Z"
              fill="#000000"
              stroke="#000000"
              strokeWidth="11"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            <circle cx="206" cy="87" r="22" fill="#000000" />
            <path
              d="M 188 159 C 174 157 151 162 150 177 C 149 194 176 209 221 214 C 224 214 226 212 227 209 C 234 185 235 145 220 137 C 209 131 196 146 188 159 Z"
              fill="#000000"
              stroke="#000000"
              strokeWidth="10"
              strokeLinejoin="round"
            />
          </mask>
          <linearGradient id={skyGradId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#58C3EA" />
            <stop offset="55%" stopColor="#7CD3F2" />
            <stop offset="100%" stopColor="#A6E4FA" />
          </linearGradient>
          <linearGradient id={mountainGradId} x1="16%" y1="62%" x2="86%" y2="38%">
            <stop offset="0%" stopColor="#C8DD1A" />
            <stop offset="48%" stopColor="#72C42A" />
            <stop offset="100%" stopColor="#16A34A" />
          </linearGradient>
          <linearGradient id={heartGradId} x1="12%" y1="18%" x2="90%" y2="88%">
            <stop offset="0%" stopColor="#F268AF" />
            <stop offset="100%" stopColor="#DB3A8B" />
          </linearGradient>
          <linearGradient id={sunGradId} x1="20%" y1="15%" x2="85%" y2="88%">
            <stop offset="0%" stopColor="#FFB13B" />
            <stop offset="100%" stopColor="#F37F20" />
          </linearGradient>
        </defs>

        <g
          clipPath={`url(#${clipId})`}
          mask={`url(#${maskId})`}
          fill={`url(#${skyGradId})`}
        >
          <polygon points="0,12 184,16 184,18 0,23" />
          <polygon points="0,31 214,38 214,40 0,47" />
          <polygon points="0,56 234,64 234,66 0,74" />
          <polygon points="0,82 246,90 246,92 0,101" />
          <polygon points="0,108 252,116 252,118 0,127" />
          <polygon points="0,134 252,142 252,144 0,153" />
          <polygon points="0,160 249,168 249,170 0,179" />
          <polygon points="0,186 244,194 244,196 0,205" />
          <polygon points="0,209 108,215 108,218 0,226" />
        </g>

        <path
          d="M 42 231 C 45 170 60 101 84 101 C 97 101 103 119 109 131 C 117 101 128 73 143 73 C 164 73 179 114 184 157 C 144 159 113 168 113 184 C 113 204 152 221 217 229 C 221 230 221 233 216 234 C 186 240 100 241 45 234 C 43 233.5 42 232.5 42 231 Z"
          fill={`url(#${mountainGradId})`}
        />

        <circle cx="206" cy="87" r="16.5" fill={`url(#${sunGradId})`} />

        <path
          d="M 188 159 C 174 157 151 162 150 177 C 149 194 176 209 221 214 C 224 214 226 212 227 209 C 234 185 235 145 220 137 C 209 131 196 146 188 159 Z"
          fill={`url(#${heartGradId})`}
        />
      </svg>
    </span>
  );
}
