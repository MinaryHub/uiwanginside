import { useId } from "react";

/**
 * 의왕 인사이드 심볼.
 *
 * 의왕시가 스스로 밝힌 상징 요소를 모티프로 새로 그렸다.
 *   원      의왕의 'ㅇ' — 천·지·인의 합일
 *   세 봉우리 세 지역의 자연과 화합
 *   떠오르는 해 발전하는 도시
 *
 * 공식 휘장(CI)을 복제하지 않았다. 이 포털은 시가 만든 공식 서비스가 아니라
 * 시민이 만든 것이라, 공식 마크를 그대로 쓰면 공식 서비스로 오인될 수 있다.
 */
export default function Logo({
  size = 28,
  className,
}: {
  size?: number;
  className?: string;
}) {
  const uid = useId();
  const clipId = `${uid}-clip`;
  const skyGradId = `${uid}-sky`;
  const sunGradId = `${uid}-sun`;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      className={className}
      role="img"
      aria-label="의왕 인사이드"
    >
      <defs>
        <clipPath id={clipId}>
          <circle cx="16" cy="16" r="15" />
        </clipPath>
        <linearGradient id={skyGradId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#0284c7" />
          <stop offset="55%" stopColor="#0891b2" />
          <stop offset="100%" stopColor="#0f766e" />
        </linearGradient>
        <linearGradient id={sunGradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#e0f2fe" />
          <stop offset="100%" stopColor="#38bdf8" />
        </linearGradient>
      </defs>

      {/* 원: 의왕의 'ㅇ' (레이크 시안 · 에코 틸 그라디언트) */}
      <circle cx="16" cy="16" r="15" fill={`url(#${skyGradId})`} />

      <g clipPath={`url(#${clipId})`}>
        {/* 미래 도시의 빛: 봉우리 뒤 수평 광채 */}
        <circle cx="16" cy="13.2" r="4.6" fill={`url(#${sunGradId})`} opacity="0.95" />

        {/* 세 봉우리: 청계·모락·백운의 기하학적 능선 */}
        <path
          d="M-2 34 L6.5 21.5 L11 25.5 L16 15.8 L21.2 24.8 L26 20.4 L34 34 Z"
          fill="#ffffff"
        />
        {/* 호수 수평선 반사 액센트 */}
        <path
          d="M4 28.5 H28"
          stroke="#0284c7"
          strokeWidth="1.2"
          strokeOpacity="0.28"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}
