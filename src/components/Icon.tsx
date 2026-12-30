import type { ReactNode } from "react";
import type { LightingMood, MapFilterId, PublicLayerId } from "@/lib/map3d";
import type { ModeId } from "@/lib/modes";

/**
 * 의왕 인사이드 단순화 모노라인 SVG 아이콘 시스템.
 *
 * 불필요한 듀오톤 채움과 세부 장식을 덜어내고, 24x24 격자 위
 * 단일 굵기(1.75px) 기하학 선으로 통일해 작은 크기에서도 한눈에 읽힌다.
 */
const PATHS: Record<string, ReactNode> = {
  // 기본 탐색·조작
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m19.5 19.5-3.8-3.8" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 11.5v4.5M12 8.2h.01" />
    </>
  ),
  refresh: (
    <>
      <path d="M19 12a7 7 0 1 1-2-4.9" />
      <path d="M19 4.5v3.5h-3.5" />
    </>
  ),
  locate: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 3v3M12 18v3M3 12h3M18 12h3" />
    </>
  ),
  plus: <path d="M12 5.5v13M5.5 12h13" />,
  minus: <path d="M5.5 12h13" />,
  close: <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />,
  plane: (
    <path d="M21 15.5v-1.8l-7.5-4.7V4a1.5 1.5 0 0 0-3 0v5L3 13.7v1.8l7.5-2.2V18l-2 1.4V21l3.5-1 3.5 1v-1.6l-2-1.4v-4.7L21 15.5Z" />
  ),
  sliders: (
    <>
      <path d="M4 7h16M4 12h16M4 17h16" />
      <circle cx="9" cy="7" r="1.8" fill="var(--surface)" />
      <circle cx="15" cy="12" r="1.8" fill="var(--surface)" />
      <circle cx="11" cy="17" r="1.8" fill="var(--surface)" />
    </>
  ),
  cube: (
    <>
      <path d="M12 3.5 4.8 7.6v8.8L12 20.5l7.2-4.1V7.6L12 3.5Z" />
      <path d="M12 12 4.8 7.6M12 12l7.2-4.4M12 12v8.5" />
    </>
  ),
  home: (
    <>
      <path d="M4.5 11 12 4.5 19.5 11v8a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1v-8Z" />
      <path d="M10 20v-5h4v5" />
    </>
  ),
  bell: (
    <>
      <path d="M18 15.5H6l1.3-2V10a4.7 4.7 0 0 1 9.4 0v3.5l1.3 2Z" />
      <path d="M10 18.5a2 2 0 0 0 4 0" />
    </>
  ),
  alert: (
    <>
      <path d="M12 4 20 18.5H4L12 4Z" />
      <path d="M12 9.5v4M12 16h.01" />
    </>
  ),
  cctv: (
    <>
      <rect x="3.5" y="7" width="12.5" height="9" rx="2" />
      <path d="m16 10.2 4.5-2.2v7L16 12.8" />
    </>
  ),
  externalLink: (
    <>
      <path d="M14.5 5H19v4.5M10.5 13.5 19 5" />
      <path d="M18 13.5V18a1.5 1.5 0 0 1-1.5 1.5H6.5A1.5 1.5 0 0 1 5 18V8a1.5 1.5 0 0 1 1.5-1.5H11" />
    </>
  ),

  // 조명·날씨
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2M6 6l1.4 1.4M16.6 16.6 18 18M6 18l1.4-1.4M16.6 7.4 18 6" />
    </>
  ),
  sunset: (
    <>
      <path d="M7.5 15a4.5 4.5 0 0 1 9 0" />
      <path d="M12 6v2M4 15h16M7 18.5h10" />
    </>
  ),
  moon: <path d="M19 14.8A7.2 7.2 0 0 1 9.2 5a7.2 7.2 0 1 0 9.8 9.8Z" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  cloudSun: (
    <>
      <path d="M13 6.5a3 3 0 0 1 5.4 1.8" />
      <path d="M7.5 18.5h8.5a3.5 3.5 0 0 0 .4-7 4.8 4.8 0 0 0-9.1-1A3.6 3.6 0 0 0 7.5 18.5Z" />
    </>
  ),
  cloud: <path d="M7.5 18h9a3.8 3.8 0 0 0 .5-7.6 5.3 5.3 0 0 0-10.1-1.2A4 4 0 0 0 7.5 18Z" />,
  cloudRain: (
    <>
      <path d="M7.5 15h9a3.6 3.6 0 0 0 .5-7.2 5 5 0 0 0-9.6-1A3.8 3.8 0 0 0 7.5 15Z" />
      <path d="M9 18l-.8 2M12.5 18l-.8 2M16 18l-.8 2" />
    </>
  ),
  cloudSnow: (
    <>
      <path d="M7.5 15h9a3.6 3.6 0 0 0 .5-7.2 5 5 0 0 0-9.6-1A3.8 3.8 0 0 0 7.5 15Z" />
      <path d="M9 18.5h.01M12.5 19.5h.01M16 18.5h.01" strokeWidth={2.2} />
    </>
  ),
  droplet: (
    <path d="M12 3.8C9 7.8 6 11.2 6 14.5a6 6 0 0 0 12 0c0-3.3-3-6.7-6-10.7Z" />
  ),

  // 레이어·카테고리
  building: (
    <>
      <path d="M5.5 20V5.5A1.5 1.5 0 0 1 7 4h6.5A1.5 1.5 0 0 1 15 5.5V20" />
      <path d="M15 10.5h3.5V20M3.5 20h17" />
    </>
  ),
  mountain: <path d="M3.5 19 9.5 7.5 13.8 14l2.7-4 4 9H3.5Z" />,
  layers: (
    <>
      <path d="M12 4.5 4 8.8 12 13l8-4.2-8-4.3Z" />
      <path d="M4 13l8 4.2 8-4.2M4 17l8 4 8-4" />
    </>
  ),
  car: (
    <>
      <path d="M5 13 6.8 8a1.8 1.8 0 0 1 1.7-1.2h7A1.8 1.8 0 0 1 17.2 8L19 13v4.5h-2v-1H7v1H5V13Z" />
      <path d="M5 13h14" />
    </>
  ),
  bus: (
    <>
      <rect x="5" y="4.5" width="14" height="13.5" rx="2.5" />
      <path d="M5 11.5h14M7.5 18v1.8M16.5 18v1.8M8.5 14.8h.01M15.5 14.8h.01" />
    </>
  ),
  medical: (
    <>
      <rect x="4.5" y="4.5" width="15" height="15" rx="3.5" />
      <path d="M12 8.5v7M8.5 12h7" />
    </>
  ),
  zap: <path d="M13 3.5 6 13h5.5L10.5 20.5 18 11h-5.5L13 3.5Z" />,
  factory: <path d="M4 20v-9.5l5 3.2v-3.2l5 3.2V6.5h6V20H4Z" />,
  shield: (
    <>
      <path d="M12 4 5.5 6.6v5.2c0 4.3 2.8 7.5 6.5 8.8 3.7-1.3 6.5-4.5 6.5-8.8V6.6L12 4Z" />
      <path d="M9.5 12.2 11.2 14l3.5-3.8" />
    </>
  ),
  utensils: (
    <>
      <path d="M7 4.5v6a2 2 0 0 0 4 0v-6M9 4.5v15" />
      <path d="M16 4.5v15M16 4.5a2.5 2.5 0 0 1 2.5 2.5v4.5H16" />
    </>
  ),
  shoppingBag: (
    <>
      <path d="M6 8.5h12l-1 10.5a1.5 1.5 0 0 1-1.5 1.4h-7A1.5 1.5 0 0 1 7 19L6 8.5Z" />
      <path d="M9.5 8.5V7a2.5 2.5 0 0 1 5 0v1.5" />
    </>
  ),
  recycle: (
    <>
      <path d="M8 17.5H5.5a1.5 1.5 0 0 1-1.3-2.2l2-3.5M16 17.5h2.5a1.5 1.5 0 0 0 1.3-2.2l-2-3.5M9.5 7.5 10.8 5a1.5 1.5 0 0 1 2.4 0l1.8 3.2" />
      <path d="m10 15.5 2 2-2 2" />
    </>
  ),
  mapHome: (
    <>
      <path d="M12 20.5s6-5.2 6-10.2a6 6 0 1 0-12 0c0 5 6 10.2 6 10.2Z" />
      <circle cx="12" cy="10.2" r="2" />
    </>
  ),
  newspaper: (
    <>
      <path d="M5 5.5h11v13a1.5 1.5 0 0 1-1.5 1.5h-8A1.5 1.5 0 0 1 5 18.5v-13Z" />
      <path d="M16 9.5h3v9a1.5 1.5 0 0 1-1.5 1.5h-2M8.5 9.5h4M8.5 13h4" />
    </>
  ),
  map: (
    <>
      <path d="M4 6.5 9 4.5l6 2 5-2v13l-5 2-6-2-5 2v-13Z" />
      <path d="M9 4.5v13M15 6.5v13" />
    </>
  ),
  waves: (
    <>
      <path d="M4 10c1.8-1.4 3.6-1.4 5.3 0s3.6 1.4 5.4 0 3.5-1.4 5.3 0" />
      <path d="M4 15c1.8-1.4 3.6-1.4 5.3 0s3.6 1.4 5.4 0 3.5-1.4 5.3 0" />
    </>
  ),
  city: (
    <>
      <path d="M4.5 20V10h4.5v10M9 20V5.5h6V20M15 20v-7.5h4.5V20M3.5 20h17" />
    </>
  ),
  landmark: (
    <>
      <path d="M4 9.5 12 5l8 4.5H4Z" />
      <path d="M6.5 10v8M12 10v8M17.5 10v8M4 18.5h16" />
    </>
  ),
  train: (
    <>
      <rect x="6" y="4.5" width="12" height="13" rx="2.8" />
      <path d="M6 11.5h12M9 17.5 7 20.5M15 17.5l2 3" />
    </>
  ),
  menu: <path d="M4.5 7h15M4.5 12h15M4.5 17h15" />,
  check: <path d="m5.5 12.5 4.2 4.2 8.8-9" />,
  coffee: (
    <>
      <path d="M5 9.5h11v5a4.5 4.5 0 0 1-4.5 4.5h-2A4.5 4.5 0 0 1 5 14.5v-5Z" />
      <path d="M16 10.5h1.8a2.2 2.2 0 0 1 0 4.4H16M8.5 5.5v1.6M12.5 5.5v1.6" />
    </>
  ),
  graduationCap: (
    <>
      <path d="M3.5 9.5 12 5.5l8.5 4L12 13.5 3.5 9.5Z" />
      <path d="M7 11.4v4.4c0 1.4 2.2 2.7 5 2.7s5-1.3 5-2.7v-4.4M20.5 9.5v5" />
    </>
  ),
  cart: (
    <>
      <path d="M4 6h2.2l1.6 8.5h9.6l1.8-6.2H7" />
      <circle cx="9.5" cy="18.2" r="1.3" />
      <circle cx="16.5" cy="18.2" r="1.3" />
    </>
  ),
  book: (
    <>
      <path d="M5.5 5.5h5A2.5 2.5 0 0 1 13 8v11a2 2 0 0 0-2-2H5.5v-11.5Z" />
      <path d="M18.5 5.5h-5A2.5 2.5 0 0 0 11 8v11a2 2 0 0 1 2-2h5.5v-11.5Z" />
    </>
  ),
  tunnel: (
    <>
      <path d="M4 19.5h16" />
      <path d="M5.5 19.5v-7a6.5 6.5 0 0 1 13 0v7" />
      <path d="M8.5 19.5v-5.2a3.5 3.5 0 0 1 7 0v5.2" />
      <path d="M12 14.5v1.6M12 18v1.5" />
    </>
  ),
  heart: (
    <path d="M12 20s-7-4.4-7-10a4.2 4.2 0 0 1 7-3.1A4.2 4.2 0 0 1 19 10c0 5.6-7 10-7 10Z" />
  ),
  baby: (
    <>
      <circle cx="12" cy="12.5" r="7.5" />
      <path d="M12 5c1.5 0 2.2 1 1.6 2.2-.5.9-1.6 1-1.6 1M9.5 11.8h.01M14.5 11.8h.01" />
      <path d="M9.8 15.2a3 3 0 0 0 4.4 0" />
    </>
  ),
  tree: (
    <>
      <path d="M12 4 6.5 11.5h3.3L6 16.5h12l-3.8-5h3.3L12 4Z" />
      <path d="M12 16.5V20" />
    </>
  ),
  creditCard: (
    <>
      <rect x="3.5" y="6" width="17" height="12" rx="2.2" />
      <path d="M3.5 10.2h17M7.5 14.5h3.5" />
    </>
  ),
  star: (
    <path d="m12 4 2.4 5 5.6.8-4 3.9.9 5.5-4.9-2.6-4.9 2.6.9-5.5-4-3.9 5.6-.8L12 4Z" />
  ),
  phone: (
    <path d="M6.6 4.5h2.6l1.2 3.4-1.8 1.5a11.5 11.5 0 0 0 6 6l1.5-1.8 3.4 1.2v2.6a1.8 1.8 0 0 1-2 1.8A15.5 15.5 0 0 1 4.8 6.5a1.8 1.8 0 0 1 1.8-2Z" />
  ),
  copy: (
    <>
      <rect x="8.5" y="8.5" width="10.5" height="11" rx="2" />
      <path d="M6 15.5H5.5a1.5 1.5 0 0 1-1.5-1.5V6a1.5 1.5 0 0 1 1.5-1.5h8A1.5 1.5 0 0 1 15 6v.5" />
    </>
  ),
  share: (
    <>
      <circle cx="17.5" cy="5.5" r="2.3" />
      <circle cx="6.5" cy="12" r="2.3" />
      <circle cx="17.5" cy="18.5" r="2.3" />
      <path d="m8.6 10.8 6.8-4M8.6 13.2l6.8 4" />
    </>
  ),
  compass: (
    <>
      <circle cx="12" cy="12" r="8.2" />
      <path d="m15.6 8.4-2.1 5.1-5.1 2.1 2.1-5.1 5.1-2.1Z" />
    </>
  ),
  calendar: (
    <>
      <rect x="4" y="5.5" width="16" height="14" rx="2.2" />
      <path d="M8 3.8v3.2M16 3.8v3.2M4 10h16" />
    </>
  ),
  printer: (
    <>
      <path d="M7.5 8V4.5h9V8" />
      <rect x="4" y="8" width="16" height="8" rx="2" />
      <rect x="7.5" y="13.5" width="9" height="6" rx="1" fill="var(--surface)" />
    </>
  ),
  parking: (
    <>
      <rect x="4.5" y="4.5" width="15" height="15" rx="3.5" />
      <path d="M9.8 16V8h3a2.4 2.4 0 0 1 0 4.8H9.8" />
    </>
  ),
  snowflake: (
    <>
      <path d="M12 3.5v17M4.6 7.8l14.8 8.4M19.4 7.8 4.6 16.2" />
      <path d="m10 5.2 2 1.8 2-1.8M10 18.8l2-1.8 2 1.8" />
    </>
  ),
  bellOff: (
    <>
      <path d="M9.2 5.6A4.7 4.7 0 0 1 16.7 10v3.5l1.3 2H6l1.3-2V10c0-.6.1-1.2.3-1.7" />
      <path d="M10 18.5a2 2 0 0 0 4 0M4.5 4.5l15 15" />
    </>
  ),
  chevronDown: <path d="m6.5 9.5 5.5 5.5 5.5-5.5" />,
  chevronUp: <path d="m6.5 14.5 5.5-5.5 5.5 5.5" />,
  chevronRight: <path d="m9.5 6.5 5.5 5.5-5.5 5.5" />,
  download: (
    <>
      <path d="M12 4.5v10M8 11l4 4 4-4" />
      <path d="M5 18.5h14" />
    </>
  ),
  wind: (
    <>
      <path d="M4 9.5h10.5a2.2 2.2 0 1 0-2.2-2.2" />
      <path d="M4 13.5h13.5a2.3 2.3 0 1 1-2.3 2.3" />
      <path d="M4 17.2h6.8" />
    </>
  ),
};

export type IconName = keyof typeof PATHS;

export const MODE_ICON: Record<ModeId, { name: IconName; color: string }> = {
  weather: { name: "cloudSun", color: "#0284c7" },
  medical: { name: "medical", color: "#e11d48" },
  transit: { name: "bus", color: "#0284c7" },
  food: { name: "utensils", color: "#ea580c" },
  life: { name: "shoppingBag", color: "#0d9488" },
  waste: { name: "recycle", color: "#0d9488" },
  dong: { name: "mapHome", color: "#2563eb" },
  news: { name: "newspaper", color: "#0891b2" },
};

export const THEME_PRESET_ICON: Record<string, IconName> = {
  default: "layers",
  commute: "train",
  medical: "medical",
  kids: "baby",
  leisure: "mountain",
  settler: "home",
};

export const FILTER_ICON: Record<MapFilterId, IconName> = {
  transit: "bus",
  futureRail: "train",
  devZones: "city",
  underpasses: "tunnel",
  trails: "mountain",
  traffic: "car",
  cctv: "cctv",
  parkingEv: "zap",
  childcare: "baby",
  food: "utensils",
  cafe: "coffee",
  hospital: "medical",
  aed: "heart",
  gov: "landmark",
  parkWc: "tree",
  currency: "creditCard",
  school: "graduationCap",
  mart: "cart",
  library: "book",
};

export const LAYER_ICON: Record<PublicLayerId, IconName> = {
  buildings: "building",
  terrain: "mountain",
  weatherFx: "cloudSun",
  flights: "plane",
  dong3d: "layers",
  traffic: "car",
  cctv: "cctv",
  transit: "bus",
  futureRail: "train",
  devZones: "city",
  underpasses: "tunnel",
  trails: "mountain",
  medical: "medical",
  library: "book",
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
  twin: "cube",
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
  size = 18,
  className,
  strokeWidth = 1.75,
  filled = false,
}: {
  name: IconName;
  size?: number;
  className?: string;
  strokeWidth?: number;
  filled?: boolean;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? "currentColor" : "none"}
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
