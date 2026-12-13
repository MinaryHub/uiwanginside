import type { ReactNode } from "react";
import type { LightingMood, PublicLayerId } from "@/lib/map3d";
import type { ModeId } from "@/lib/modes";

/**
 * 의왕 인사이드 통합 듀오톤 SVG 아이콘 시스템.
 *
 * OS·브라우저마다 제각각인 컬러 이모지 대신, 24×24 격자·1.85px 정밀 스트로크·
 * 은은한 듀오톤 면 채움(16% opacity)으로 통일해 3D 지도와 조화로운 세련된
 * 비주얼 언어를 구현한다.
 */
const PATHS: Record<string, ReactNode> = {
  // ── 기본 탐색·조작 ──
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" fill="currentColor" fillOpacity="0.12" />
      <path d="m20 20-4.2-4.2" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="8.5" fill="currentColor" fillOpacity="0.12" />
      <path d="M12 11v5" />
      <path d="M12 8h.01" />
    </>
  ),
  refresh: (
    <>
      <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" />
      <path d="M19.5 4.5v4h-4" />
    </>
  ),
  locate: (
    <>
      <circle cx="12" cy="12" r="3.2" fill="currentColor" fillOpacity="0.22" />
      <circle cx="12" cy="12" r="7.2" strokeOpacity="0.35" />
      <path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5" />
    </>
  ),
  plus: <path d="M12 5.5v13M5.5 12h13" />,
  minus: <path d="M5.5 12h13" />,
  close: <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />,
  sliders: (
    <>
      <path d="M4 7h4M12 7h8M4 12h10M18 12h2M4 17h6M14 17h6" />
      <circle cx="10" cy="7" r="2" fill="currentColor" fillOpacity="0.22" />
      <circle cx="16" cy="12" r="2" fill="currentColor" fillOpacity="0.22" />
      <circle cx="12" cy="17" r="2" fill="currentColor" fillOpacity="0.22" />
    </>
  ),
  cube: (
    <>
      <path
        d="M12 3 4.5 7.3v9.4L12 21l7.5-4.3V7.3L12 3Z"
        fill="currentColor"
        fillOpacity="0.14"
      />
      <path d="M12 12 4.5 7.3M12 12l7.5-4.7M12 12v9" />
    </>
  ),
  home: (
    <>
      <path
        d="M4.5 10.8 12 4.5l7.5 6.3V19a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 19v-8.2Z"
        fill="currentColor"
        fillOpacity="0.16"
      />
      <path d="M9.5 20.5v-5.5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v5.5" />
    </>
  ),
  bell: (
    <>
      <path
        d="M18 15.5H6l1.4-2V10a4.6 4.6 0 1 1 9.2 0v3.5l1.4 2Z"
        fill="currentColor"
        fillOpacity="0.18"
      />
      <path d="M9.8 18.5a2.3 2.3 0 0 0 4.4 0" />
    </>
  ),
  alert: (
    <>
      <path
        d="M12 3.8 20.5 19H3.5L12 3.8Z"
        fill="currentColor"
        fillOpacity="0.18"
      />
      <path d="M12 9.5v4.2M12 16.5h.01" />
    </>
  ),
  cctv: (
    <>
      <rect
        x="3"
        y="6.5"
        width="13"
        height="9"
        rx="2.2"
        fill="currentColor"
        fillOpacity="0.18"
      />
      <path d="m16 10 5-2.6v7.2L16 12" fill="currentColor" fillOpacity="0.14" />
      <circle cx="8" cy="11" r="1.4" fill="currentColor" stroke="none" />
      <path d="M7.5 19h6M10.5 15.5V19" />
    </>
  ),
  externalLink: (
    <>
      <path d="M14.5 4.5H19.5V9.5" />
      <path d="M10.5 13.5 19.5 4.5" />
      <path d="M18.5 13.5v4.2a1.8 1.8 0 0 1-1.8 1.8H6.3a1.8 1.8 0 0 1-1.8-1.8V7.3a1.8 1.8 0 0 1 1.8-1.8h4.2" />
    </>
  ),

  // ── 조명·날씨 ──
  sun: (
    <>
      <circle cx="12" cy="12" r="4.2" fill="currentColor" fillOpacity="0.22" />
      <path d="M12 3v2M12 19v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M3 12h2M19 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </>
  ),
  sunset: (
    <>
      <path d="M7.5 15a4.5 4.5 0 0 1 9 0" fill="currentColor" fillOpacity="0.22" />
      <path d="M12 5v2.5M5.8 8.8l1.6 1.6M18.2 8.8l-1.6 1.6M3.5 15h17M6 18.5h12" />
    </>
  ),
  moon: (
    <path
      d="M19.2 14.8A7.5 7.5 0 0 1 9.2 4.8a7.5 7.5 0 1 0 10 10Z"
      fill="currentColor"
      fillOpacity="0.2"
    />
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.2" fill="currentColor" fillOpacity="0.14" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  cloudSun: (
    <>
      <circle cx="15.5" cy="8.5" r="3.2" fill="currentColor" fillOpacity="0.22" />
      <path d="M15.5 3v1.2M20.5 8.5h1.2M19.2 4.8l-.8.8" />
      <path
        d="M7.8 19h8.2a3.4 3.4 0 0 0 .4-6.8 4.8 4.8 0 0 0-9.1-1.1A3.6 3.6 0 0 0 7.8 19Z"
        fill="currentColor"
        fillOpacity="0.14"
      />
    </>
  ),
  cloud: (
    <path
      d="M7.5 18.5h9a4 4 0 0 0 .6-7.9 5.5 5.5 0 0 0-10.5-1.3A4.2 4.2 0 0 0 7.5 18.5Z"
      fill="currentColor"
      fillOpacity="0.18"
    />
  ),
  cloudRain: (
    <>
      <path
        d="M7.5 15.5h9a3.8 3.8 0 0 0 .5-7.5A5.2 5.2 0 0 0 7 6.8a3.9 3.9 0 0 0 .5 8.7Z"
        fill="currentColor"
        fillOpacity="0.16"
      />
      <path d="M8.5 18.5l-1 2.2M12.5 18.5l-1 2.2M16.5 18.5l-1 2.2" />
    </>
  ),
  cloudSnow: (
    <>
      <path
        d="M7.5 15.5h9a3.8 3.8 0 0 0 .5-7.5A5.2 5.2 0 0 0 7 6.8a3.9 3.9 0 0 0 .5 8.7Z"
        fill="currentColor"
        fillOpacity="0.16"
      />
      <path d="M8.5 19h.01M12 20h.01M15.5 19h.01" strokeWidth={2.4} />
    </>
  ),

  // ── 3D 공공데이터 레이어 ──
  building: (
    <>
      <path
        d="M5 20V5.5A1.5 1.5 0 0 1 6.5 4h7A1.5 1.5 0 0 1 15 5.5V20"
        fill="currentColor"
        fillOpacity="0.16"
      />
      <path d="M15 10h3a1.5 1.5 0 0 1 1.5 1.5V20M3.5 20h17M8.5 8h.01M11.5 8h.01M8.5 12h.01M11.5 12h.01M8.5 16h.01M11.5 16h.01" />
    </>
  ),
  mountain: (
    <>
      <path
        d="M3 19.5 9.5 7l4.2 7 2.8-4.2L21 19.5H3Z"
        fill="currentColor"
        fillOpacity="0.18"
      />
      <path d="M7.6 10.6 9.5 12l2-1.4" />
    </>
  ),
  layers: (
    <>
      <path d="M12 4 3.5 8.5 12 13l8.5-4.5L12 4Z" fill="currentColor" fillOpacity="0.2" />
      <path d="M3.5 12.8 12 17.3l8.5-4.5M3.5 16.5 12 21l8.5-4.5" />
    </>
  ),
  car: (
    <>
      <path
        d="M5 12.5 6.8 7.5A2 2 0 0 1 8.7 6.2h6.6a2 2 0 0 1 1.9 1.3l1.8 5v4.5a1 1 0 0 1-1 1h-1a1 1 0 0 1-1-1v-1H8v1a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-4.5Z"
        fill="currentColor"
        fillOpacity="0.16"
      />
      <path d="M5 12.5h14M7.8 15h.01M16.2 15h.01" />
    </>
  ),
  bus: (
    <>
      <rect
        x="4.5"
        y="4.5"
        width="15"
        height="13.5"
        rx="2.6"
        fill="currentColor"
        fillOpacity="0.16"
      />
      <path d="M4.5 11.5h15M8 15h.01M16 15h.01M7 18v2M17 18v2M9.5 7.5h5" />
    </>
  ),
  medical: (
    <>
      <rect
        x="4"
        y="4"
        width="16"
        height="16"
        rx="4"
        fill="currentColor"
        fillOpacity="0.16"
      />
      <path d="M12 8.2v7.6M8.2 12h7.6" strokeWidth={2.2} />
    </>
  ),
  zap: (
    <path
      d="M13.2 3 5.5 13.2h5.8L10.3 21l8.2-10.4h-5.8L13.2 3Z"
      fill="currentColor"
      fillOpacity="0.22"
    />
  ),
  factory: (
    <>
      <path
        d="M3.5 20V10l5.5 3.5V10l5.5 3.5V6h5.5v14h-16.5Z"
        fill="currentColor"
        fillOpacity="0.16"
      />
      <path d="M8 17h.01M12 17h.01M16 17h.01" />
    </>
  ),
  shield: (
    <>
      <path
        d="M12 3.5 5 6.4v5.3c0 4.6 3 8.1 7 9.5 4-1.4 7-4.9 7-9.5V6.4L12 3.5Z"
        fill="currentColor"
        fillOpacity="0.18"
      />
      <path d="M9.3 12.2 11.2 14l3.8-4" />
    </>
  ),

  // ── 하단 모드 & 3D 명소 시점 ──
  utensils: (
    <>
      <path d="M6.5 4v6.2a2.5 2.5 0 0 0 5 0V4M9 4v16" />
      <path
        d="M15.5 4v7.5a2 2 0 0 0 2 2H18V20M18 4a2.8 2.8 0 0 0-2.5 2.8"
        fill="currentColor"
        fillOpacity="0.15"
      />
    </>
  ),
  shoppingBag: (
    <>
      <path
        d="M5.5 8.5h13l-1 11a1.5 1.5 0 0 1-1.5 1.4H8a1.5 1.5 0 0 1-1.5-1.4l-1-11Z"
        fill="currentColor"
        fillOpacity="0.16"
      />
      <path d="M9 8.5V7a3 3 0 0 1 6 0v1.5" />
    </>
  ),
  recycle: (
    <>
      <path d="M7.5 17.5H5.2a1.7 1.7 0 0 1-1.5-2.5l2.1-3.6" />
      <path d="m10 15.2 2 2.3-2 2.3" />
      <path d="M16.5 17.5h2.3a1.7 1.7 0 0 0 1.5-2.5l-2.1-3.6" />
      <path d="m14.8 10.6 3.2.8-.6-3.2" />
      <path d="M9.2 7.5 10.5 5a1.7 1.7 0 0 1 3 0l2.1 3.7" />
      <path d="m6.5 10.2 1.2 3-3-.8" />
    </>
  ),
  mapHome: (
    <>
      <path
        d="M12 21s6.5-5.6 6.5-11A6.5 6.5 0 1 0 5.5 10c0 5.4 6.5 11 6.5 11Z"
        fill="currentColor"
        fillOpacity="0.16"
      />
      <circle cx="12" cy="10" r="2.4" fill="currentColor" fillOpacity="0.3" />
    </>
  ),
  newspaper: (
    <>
      <path
        d="M4.5 5.5h11.5v13a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 18.5v-13Z"
        fill="currentColor"
        fillOpacity="0.16"
      />
      <path d="M16 9h3.5v9a2 2 0 0 1-2 2h-3M8 9.5h4.5M8 13h4.5M8 16.2h3" />
    </>
  ),
  map: (
    <>
      <path
        d="M3.5 6.5 9 4.5l6 2 5.5-2v13L15 19.5l-6-2-5.5 2v-13Z"
        fill="currentColor"
        fillOpacity="0.14"
      />
      <path d="M9 4.5v13M15 6.5v13" />
    </>
  ),
  waves: (
    <>
      <path d="M3.5 9.5c1.8-1.5 3.6-1.5 5.4 0s3.6 1.5 5.4 0 3.6-1.5 5.4 0" />
      <path d="M3.5 14c1.8-1.5 3.6-1.5 5.4 0s3.6 1.5 5.4 0 3.6-1.5 5.4 0" />
      <path d="M3.5 18.5c1.8-1.5 3.6-1.5 5.4 0s3.6 1.5 5.4 0 3.6-1.5 5.4 0" strokeOpacity="0.65" />
    </>
  ),
  city: (
    <>
      <path d="M4 20V9h5v11M9 20V5h6v15M15 20v-8h5v8" fill="currentColor" fillOpacity="0.15" />
      <path d="M3 20h18M12 8.5h.01M12 12h.01M12 15.5h.01" />
    </>
  ),
  landmark: (
    <>
      <path d="M3.5 9.5 12 4.5l8.5 5H3.5Z" fill="currentColor" fillOpacity="0.2" />
      <path d="M6 10v8M10 10v8M14 10v8M18 10v8M3.5 18.5h17" />
    </>
  ),
  train: (
    <>
      <rect
        x="5.5"
        y="4"
        width="13"
        height="13.5"
        rx="3"
        fill="currentColor"
        fillOpacity="0.16"
      />
      <path d="M5.5 11.5h13M9 14.5h.01M15 14.5h.01M8.5 17.5 6.5 21M15.5 17.5l2 3.5M9.5 7h5" />
    </>
  ),
};

export type IconName = keyof typeof PATHS;

export const MODE_ICON: Record<ModeId, { name: IconName; color: string }> = {
  weather: { name: "cloudSun", color: "#d97706" },
  medical: { name: "medical", color: "#dc2626" },
  transit: { name: "bus", color: "#1d4ed8" },
  food: { name: "utensils", color: "#ea580c" },
  life: { name: "shoppingBag", color: "#15803d" },
  waste: { name: "recycle", color: "#0f766e" },
  dong: { name: "mapHome", color: "#6d28d9" },
  news: { name: "newspaper", color: "#be185d" },
};

export const LAYER_ICON: Record<PublicLayerId, IconName> = {
  buildings: "building",
  terrain: "mountain",
  dong3d: "layers",
  traffic: "cctv",
  transit: "bus",
  medical: "medical",
  ev: "zap",
  factories: "factory",
  civic: "shield",
};

export const PRESET_ICON: Record<string, IconName> = {
  city: "map",
  baegun: "waves",
  naeson: "city",
  gocheon: "landmark",
  wangsong: "train",
  moraksan: "mountain",
};

export const MOOD_ICON: Record<LightingMood, IconName> = {
  auto: "clock",
  day: "sun",
  sunset: "sunset",
  night: "moon",
};

export function weatherIconName(sky: string, precipitation: string): IconName {
  if (/눈/.test(precipitation)) return "cloudSnow";
  if (precipitation && precipitation !== "없음") return "cloudRain";
  if (/흐림/.test(sky)) return "cloud";
  if (/구름/.test(sky)) return "cloudSun";
  return "sun";
}

export default function Icon({
  name,
  size = 20,
  className,
  strokeWidth = 1.85,
}: {
  name: IconName;
  size?: number;
  className?: string;
  strokeWidth?: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      {PATHS[name]}
    </svg>
  );
}
