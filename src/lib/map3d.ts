/**
 * 의왕 인사이드 3D 중심 지도(MapLibre GL WebGL) 설정·레이어·조명·성능 티어·프리셋 정의.
 *
 * 브라우저는 기기마다 GPU 성능 차이가 크다. 하드웨어 코어 수·메모리·모션
 * 선호도를 바탕으로 기본 화질을 자동 선택하고, 사용자가 언제든 고화질/표준/절전·
 * 조명(낮/노을/야경)·평면(0°)으로 전환할 수 있게 분리했다.
 */

import { getSunPosition } from "./astronomy";

export type MapEngineMode = "3d" | "2d";

export type QualityTier = "auto" | "high" | "medium" | "low";
export type ResolvedQuality = "high" | "medium" | "low";

export type LightingMood = "auto" | "day" | "sunset" | "night" | "twin";
/** twin = 야간 디지털 트윈. 자동 판정에는 들어가지 않고 직접 골라야 켜진다 */
export type ResolvedMood = "day" | "sunset" | "night" | "twin";

/** 지도 3D 날씨 시각 효과 모드 (실시간 기상청 / 눈·설경 미리보기 / 비 미리보기) */
export type WeatherPreviewMode = "live" | "snow" | "rain";

/**
 * 배경 지도(OpenFreeMap) 색. 조명 모드마다 지도를 통째로 다시 칠한다.
 *
 * 예전에는 낮 색으로 고정한 지도 위에 어두운 베일을 덮어 밤을 흉내 냈다.
 * 그러면 흰 도로가 회색으로 비쳐 탁해진다. 바탕부터 다시 칠해야 깨끗하다.
 */
export interface BasePalette {
  background: string;
  residential: string;
  /** 학교·병원·운동장·묘지·모래·비행장 등 기타 토지 */
  landMisc: string;
  wood: string;
  grass: string;
  park: string;
  water: string;
  waterLine: string;
  /** 고속도로·간선 */
  roadMajor: string;
  roadMajorCasing: string;
  /** 보조간선·연결로 */
  roadMid: string;
  roadMidCasing: string;
  /** 이면도로·골목 */
  roadMinor: string;
  roadMinorCasing: string;
  path: string;
  rail: string;
  boundary: string;
  labelText: string;
  labelHalo: string;
  /** 시·군 이름 */
  placeText: string;
  waterLabel: string;
}

export interface MoodSpec {
  id: ResolvedMood;
  label: string;
  emoji: string;
  lightColor: string;
  lightIntensity: number;
  lightPosition: [number, number, number];
  skyColor: string;
  horizonColor: string;
  fogColor: string;
  /** 높이별 [0m, 10m, 22m, 42m, 70m] 건축 자재 톤 */
  buildingColors: [string, string, string, string, string];
  /** 의왕시 경계 밖 인접 시(안양·군포·수원·과천) 3D 건물의 저채도·반투명 배경 톤 */
  outsideBuildingColors: [string, string, string, string, string];
  outsideBuildingOpacity: number;
  outsideFootprintFill: string;
  outsideFootprintOutline: string;
  footprintFill: string;
  footprintOutline: string;
  /** 조명 태양 방향에 연동되는 건물 바닥 그림자 오프셋 [dx, dy] 및 불투명도 */
  shadowTranslate: [number, number];
  shadowOpacity: number;
  hillshadeHighlight: string;
  hillshadeShadow: string;
  hillshadeAccent: string;
  maskColor: string;
  maskOpacityDim: number;
  maskOpacitySoft: number;
  borderGlow: string;
  borderCore: string;
  /** 배경 지도 색 */
  base: BasePalette;
  /** 지형 위 안개가 시작되는 지점 (0 = 화면 중심, 1 = 지평선) */
  fogGroundBlend: number;
  /** 인접 시 바깥을 덮어 사라지게 하는 원경 색 */
  farFadeColor: string;
  /** 디지털 트윈 연출(건물 윤곽 발광·교통 빛줄기)을 켠다 */
  twin: boolean;
}

export const MOOD_SPECS: Record<ResolvedMood, MoodSpec> = {
  day: {
    id: "day",
    label: "낮",
    emoji: "☀️",
    lightColor: "#f4f9ff",
    lightIntensity: 0.68,
    lightPosition: [1.45, 215, 34],
    skyColor: "#5aaef0",
    horizonColor: "#dff1ff",
    fogColor: "#edf5fc",
    buildingColors: ["#edf3f9", "#e0ebf5", "#cde0f2", "#a5ccf0", "#76b3ea"],
    outsideBuildingColors: ["#8d9fb3", "#8395aa", "#788aa0", "#6d8096", "#62758c"],
    outsideBuildingOpacity: 0.22,
    outsideFootprintFill: "#9aaaba",
    outsideFootprintOutline: "rgba(71, 85, 105, 0.12)",
    footprintFill: "#e4ecf5",
    footprintOutline: "rgba(30, 58, 95, 0.22)",
    shadowTranslate: [3.2, 2.8],
    shadowOpacity: 0.14,
    hillshadeHighlight: "#f8fcff",
    hillshadeShadow: "#354f6b",
    hillshadeAccent: "#506f8f",
    // 시 바깥은 회색으로 누르지 않고 밝은 안개로 지운다 — 건축 모형의 흰 받침처럼
    maskColor: "#dbe7f3",
    maskOpacityDim: 0.74,
    maskOpacitySoft: 0.6,
    borderGlow: "#38bdf8",
    borderCore: "#0ea5e9",
    base: {
      background: "#e7ecf2",
      residential: "#e3e9f0",
      landMisc: "#dfe6ee",
      wood: "#cce0d1",
      grass: "#d6e8da",
      park: "#cde3d3",
      water: "#9bc9e8",
      waterLine: "#84bce0",
      roadMajor: "#d0dce8",
      roadMajorCasing: "#9cb0c4",
      roadMid: "#fbfcfe",
      roadMidCasing: "#b9c7d6",
      roadMinor: "#f4f7fa",
      roadMinorCasing: "#d0dae4",
      path: "#cfd8e1",
      rail: "#b2bfce",
      boundary: "#aebbc9",
      labelText: "#4f5e70",
      labelHalo: "#f5f8fb",
      placeText: "#283548",
      waterLabel: "#3f769e",
    },
    fogGroundBlend: 0.62,
    farFadeColor: "#e4ebf3",
    twin: false,
  },
  sunset: {
    id: "sunset",
    label: "노을",
    emoji: "🌅",
    lightColor: "#ffdcc2",
    lightIntensity: 0.66,
    lightPosition: [1.6, 248, 25],
    skyColor: "#39528c",
    horizonColor: "#f2a988",
    fogColor: "#f5e3d8",
    buildingColors: ["#f0e8e6", "#e4dce8", "#cfd4e8", "#a9bee3", "#7fa3db"],
    outsideBuildingColors: ["#85849a", "#7b7a90", "#706f86", "#65647c", "#5b5a72"],
    outsideBuildingOpacity: 0.2,
    outsideFootprintFill: "#8e8da1",
    outsideFootprintOutline: "rgba(71, 85, 105, 0.12)",
    footprintFill: "#e8e0e2",
    footprintOutline: "rgba(71, 85, 105, 0.22)",
    shadowTranslate: [5.4, 2.2],
    shadowOpacity: 0.18,
    hillshadeHighlight: "#ffebd8",
    hillshadeShadow: "#43496b",
    hillshadeAccent: "#6e6b8a",
    maskColor: "#8d7f9d",
    maskOpacityDim: 0.62,
    maskOpacitySoft: 0.48,
    borderGlow: "#7dd3fc",
    borderCore: "#38bdf8",
    base: {
      background: "#e8e0dc",
      residential: "#e4dcd9",
      landMisc: "#e0d8d6",
      wood: "#ccd6c8",
      grass: "#d5ddd0",
      park: "#ced8ca",
      water: "#9db6d6",
      waterLine: "#88a4cb",
      roadMajor: "#d2c8c7",
      roadMajorCasing: "#a7999f",
      roadMid: "#fcf7f3",
      roadMidCasing: "#c8bab7",
      roadMinor: "#f5efec",
      roadMinorCasing: "#d7cdc9",
      path: "#cfc5c2",
      rail: "#b9adb1",
      boundary: "#b0a4ac",
      labelText: "#5f535d",
      labelHalo: "#f5efec",
      placeText: "#362b3f",
      waterLabel: "#536991",
    },
    fogGroundBlend: 0.6,
    farFadeColor: "#eedfd6",
    twin: false,
  },
  night: {
    id: "night",
    label: "야경",
    emoji: "🌙",
    // 푸른 달빛을 세게 주면 창문의 전구색까지 파랗게 물든다 — 중성에 가까운 흰빛으로
    lightColor: "#e3e6ee",
    lightIntensity: 0.72,
    lightPosition: [1.3, 165, 44],
    // 밤이라도 도시는 불빛에 둘러싸여 있다 — 하늘·바닥·도로를 예전의 두 배쯤 밝게 (2026-12)
    // 지평선 가까이 도시 불빛이 하늘을 물들인다(빛 공해) — 멀리서 봐도 도시가 깨어 있게
    skyColor: "#0e1c38",
    horizonColor: "#5b4f80",
    fogColor: "#2a2f55",
    buildingColors: ["#26395a", "#304b74", "#3c6396", "#4e84c0", "#6aaeee"],
    outsideBuildingColors: ["#1a2740", "#1f2e4a", "#243656", "#2a3e62", "#30476e"],
    outsideBuildingOpacity: 0.26,
    outsideFootprintFill: "#17223a",
    outsideFootprintOutline: "rgba(71, 85, 105, 0.14)",
    footprintFill: "#1c2a46",
    footprintOutline: "rgba(56, 189, 248, 0.26)",
    shadowTranslate: [2.2, 2.6],
    shadowOpacity: 0.24,
    hillshadeHighlight: "#4a6d9e",
    hillshadeShadow: "#0e1729",
    hillshadeAccent: "#1e3457",
    maskColor: "#08101f",
    maskOpacityDim: 0.42,
    maskOpacitySoft: 0.3,
    borderGlow: "#22d3ee",
    borderCore: "#38bdf8",
    base: {
      background: "#131e34",
      residential: "#17233c",
      landMisc: "#16223a",
      wood: "#12262e",
      grass: "#142831",
      park: "#142a34",
      water: "#0e2646",
      waterLine: "#1e497c",
      roadMajor: "#3a4f72",
      roadMajorCasing: "#101a2e",
      roadMid: "#314261",
      roadMidCasing: "#101a2e",
      roadMinor: "#25344f",
      roadMinorCasing: "#101a2e",
      path: "#273650",
      rail: "#3b4c69",
      boundary: "#485972",
      labelText: "#aebbd0",
      labelHalo: "#131e34",
      placeText: "#e2e8f0",
      waterLabel: "#7ca6d4",
    },
    fogGroundBlend: 0.55,
    farFadeColor: "#17294b",
    twin: false,
  },
  twin: {
    id: "twin",
    label: "디지털 트윈",
    emoji: "🌐",
    lightColor: "#a5e9ff",
    lightIntensity: 0.42,
    lightPosition: [1.3, 200, 40],
    skyColor: "#020617",
    horizonColor: "#0b3a5c",
    fogColor: "#030b18",
    // 트윈 건물 팔레트는 buildings3d.ts 의 twin 분기가 정한다. 아래는 OSM 대체용
    buildingColors: ["#0a1d2e", "#0d2940", "#0f3a5a", "#14527c", "#1b6c9e"],
    outsideBuildingColors: ["#061322", "#08192b", "#0a2035", "#0c2840", "#0e304c"],
    outsideBuildingOpacity: 0.32,
    outsideFootprintFill: "#071425",
    outsideFootprintOutline: "rgba(34, 211, 238, 0.10)",
    footprintFill: "#071a2b",
    footprintOutline: "rgba(103, 232, 249, 0.85)",
    shadowTranslate: [2.0, 2.4],
    shadowOpacity: 0.3,
    hillshadeHighlight: "#0f2f47",
    hillshadeShadow: "#000308",
    hillshadeAccent: "#06182a",
    maskColor: "#000208",
    maskOpacityDim: 0.6,
    maskOpacitySoft: 0.45,
    borderGlow: "#22d3ee",
    borderCore: "#67e8f9",
    base: {
      background: "#03070f",
      residential: "#050b16",
      landMisc: "#050b15",
      wood: "#040d15",
      grass: "#050e17",
      park: "#050f19",
      water: "#031424",
      waterLine: "#0b4a70",
      roadMajor: "#0e7490",
      roadMajorCasing: "#03070f",
      roadMid: "#0b4f69",
      roadMidCasing: "#03070f",
      roadMinor: "#0a2b40",
      roadMinorCasing: "#03070f",
      path: "#082233",
      rail: "#155e75",
      boundary: "#0e3a52",
      labelText: "#67c7dd",
      labelHalo: "#020617",
      placeText: "#a5f3fc",
      waterLabel: "#3fa3c9",
    },
    fogGroundBlend: 0.5,
    farFadeColor: "#030b18",
    twin: true,
  },
};

/** 실제 의왕시 태양 고도각(일출·일몰 박명 포함) 기준으로 낮·노을·야경 자동 판정 */
export function resolveLightingMood(mood: LightingMood): ResolvedMood {
  if (mood !== "auto") return mood;
  const sun = getSunPosition(new Date());
  if (sun.altitudeDeg > 6.5) return "day";
  if (sun.altitudeDeg >= -4.5) return "sunset";
  return "night";
}

export interface QualitySpec {
  id: ResolvedQuality;
  label: string;
  desc: string;
  maxPixelRatio: number;
  terrain: boolean;
  hillshade: boolean;
  sky: boolean;
  buildingMinZoom: number;
  buildingFadeZoom: number;
}

export const QUALITY_SPECS: Record<ResolvedQuality, QualitySpec> = {
  high: {
    id: "high",
    label: "고화질",
    desc: "전역 정밀 3D 건축물·옥상 코어 · 산악 입체지형 · 그림자",
    maxPixelRatio: 2,
    terrain: true,
    hillshade: true,
    sky: true,
    buildingMinZoom: 11.0,
    buildingFadeZoom: 12.0,
  },
  medium: {
    id: "medium",
    label: "표준",
    desc: "전역 정밀 3D 건축물 · 산악 음영 (균형 잡힌 60fps)",
    maxPixelRatio: 1.75,
    terrain: false,
    hillshade: true,
    sky: true,
    buildingMinZoom: 11.2,
    buildingFadeZoom: 12.2,
  },
  low: {
    id: "low",
    label: "절전",
    desc: "근거리 3D 건물만 표시 · 배터리·저사양 최적화",
    maxPixelRatio: 1.15,
    terrain: false,
    hillshade: false,
    sky: false,
    buildingMinZoom: 12.6,
    buildingFadeZoom: 13.4,
  },
};

export function detectAutoQuality(): ResolvedQuality {
  if (typeof window === "undefined") return "medium";
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (reduced) return "low";

  const nav = navigator as Navigator & { deviceMemory?: number };
  const cores = nav.hardwareConcurrency ?? 4;
  const mem = nav.deviceMemory ?? 4;
  const isSmallMobile = window.innerWidth < 640;

  if (cores <= 2 || mem <= 2) return "low";
  if (isSmallMobile) return cores >= 6 && mem >= 6 ? "high" : "medium";
  if (cores >= 6 && mem >= 6) return "high";
  return "medium";
}

export function resolveQuality(tier: QualityTier): QualitySpec {
  return QUALITY_SPECS[tier === "auto" ? detectAutoQuality() : tier];
}

export function isWebGLSupported(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    const gl =
      canvas.getContext("webgl2", { failIfMajorPerformanceCaveat: false }) ||
      canvas.getContext("webgl", { failIfMajorPerformanceCaveat: false });
    return !!gl;
  } catch {
    return false;
  }
}

/**
 * 다중 선택 지도 필터 + 상황별 테마 프리셋.
 */
export type MapFilterId =
  | "transit"
  | "futureRail"
  | "devZones"
  | "underpasses"
  | "trails"
  | "traffic"
  | "cctv"
  | "food"
  | "cafe"
  | "hospital"
  | "aed"
  | "childcare"
  | "gov"
  | "school"
  | "mart"
  | "library"
  | "parkingEv"
  | "parkWc"
  | "currency";

export interface MapFilterMeta {
  id: MapFilterId;
  label: string;
  color: string;
  placeCategory?: "FD6" | "CE7" | "HP8" | "PO3" | "SC4" | "MT1" | "KIDS" | "AED" | "PKG" | "PARK";
  placeCategories?: Array<
    "FD6" | "CE7" | "HP8" | "PO3" | "SC4" | "MT1" | "KIDS" | "AED" | "KIOSK" | "PKG" | "PARK" | "WC"
  >;
}

export const MAP_FILTERS: MapFilterMeta[] = [
  { id: "transit", label: "대중교통", color: "#0284c7" },
  { id: "futureRail", label: "미래철도", color: "#8b5cf6" },
  { id: "devZones", label: "지역개발", color: "#ec4899" },
  { id: "underpasses", label: "지하 투시", color: "#06b6d4" },
  { id: "trails", label: "등산·산책", color: "#16a34a" },
  { id: "traffic", label: "교통상황", color: "#d97706" },
  { id: "cctv", label: "CCTV", color: "#0891b2" },
  { id: "parkingEv", label: "주차·충전", color: "#0d9488", placeCategory: "PKG", placeCategories: ["PKG"] },
  { id: "childcare", label: "육아·보육", color: "#db2777", placeCategory: "KIDS", placeCategories: ["KIDS"] },
  { id: "school", label: "학교", color: "#0f766e", placeCategory: "SC4", placeCategories: ["SC4"] },
  { id: "library", label: "도서관", color: "#2563eb" },
  { id: "hospital", label: "병원", color: "#e11d48", placeCategory: "HP8", placeCategories: ["HP8"] },
  { id: "aed", label: "AED·쉼터", color: "#f43f5e", placeCategory: "AED", placeCategories: ["AED"] },
  { id: "gov", label: "관공서·민원", color: "#4f46e5", placeCategory: "PO3", placeCategories: ["PO3", "KIOSK"] },
  { id: "parkWc", label: "공원·화장실", color: "#15803d", placeCategory: "PARK", placeCategories: ["PARK", "WC"] },
  { id: "currency", label: "지역화폐", color: "#0f766e" },
  { id: "food", label: "음식점", color: "#ea580c", placeCategory: "FD6", placeCategories: ["FD6"] },
  { id: "cafe", label: "카페", color: "#b45309", placeCategory: "CE7", placeCategories: ["CE7"] },
  { id: "mart", label: "마트", color: "#0284c7", placeCategory: "MT1", placeCategories: ["MT1"] },
];

export const ALL_MAP_FILTER_IDS: MapFilterId[] = MAP_FILTERS.map((f) => f.id);

/** 초기 화면 기본 활성 필터 — 지하 투시(X-Ray)를 제외한 주요 생활·교통·도시 정보를 모두 켠 상태로 시작한다 */
export const DEFAULT_MAP_FILTERS: MapFilterId[] = [
  "transit",
  "futureRail",
  "devZones",
  "trails",
  "traffic",
  "cctv",
  "food",
  "cafe",
  "hospital",
  "gov",
  "school",
  "mart",
  "library",
];

export interface MapThemePreset {
  id: string;
  label: string;
  emoji: string;
  desc: string;
  filters: MapFilterId[];
}

export const MAP_THEME_PRESETS: MapThemePreset[] = [
  {
    id: "default",
    label: "기본",
    emoji: "🗺️",
    desc: "주요 도시·교통·생활 정보 통합 보기",
    filters: DEFAULT_MAP_FILTERS,
  },
  {
    id: "commute",
    label: "출퇴근",
    emoji: "🚇",
    desc: "실시간 버스·1호선 · 도로 소통 · CCTV · 공영주차·충전",
    filters: ["transit", "traffic", "cctv", "parkingEv"],
  },
  {
    id: "medical",
    label: "의료·안전",
    emoji: "🏥",
    desc: "진료중 병원·응급실 · 자동심장충격기(AED)·쉼터 · CCTV",
    filters: ["hospital", "aed", "cctv"],
  },
  {
    id: "kids",
    label: "육아·교육",
    emoji: "👶",
    desc: "장난감도서관·어린이집·유치원 · 초중고 · 도서관 · 공원·화장실",
    filters: ["childcare", "school", "library", "parkWc", "hospital"],
  },
  {
    id: "leisure",
    label: "주말·여가",
    emoji: "🥾",
    desc: "등산·호수 둘레길 · 공원·화장실 · 맛집·카페 · 주차·상품권",
    filters: ["trails", "parkWc", "cafe", "food", "parkingEv", "currency"],
  },
  {
    id: "settler",
    label: "전입·개발",
    emoji: "🏠",
    desc: "9대 개발지구 · 미래철도 · 관공서·24시 무인민원발급기 · 학군·마트",
    filters: ["devZones", "futureRail", "gov", "transit", "school", "mart"],
  },
];

export const MAP_FILTER_MAP = Object.fromEntries(
  MAP_FILTERS.map((f) => [f.id, f]),
) as Record<MapFilterId, MapFilterMeta>;

export type PublicLayerId =
  | "buildings"
  | "terrain"
  | "weatherFx"
  | "flights"
  | "dong3d"
  | "traffic"
  | "cctv"
  | "transit"
  | "futureRail"
  | "devZones"
  | "underpasses"
  | "trails"
  | "medical"
  | "library"
  | "ev"
  | "factories"
  | "civic";

export type PublicLayerState = Record<PublicLayerId, boolean>;

export interface PublicLayerMeta {
  id: PublicLayerId;
  label: string;
  shortLabel: string;
  emoji: string;
  color: string;
  source: string;
  desc: string;
}

export const PUBLIC_LAYERS: PublicLayerMeta[] = [
  {
    id: "buildings",
    label: "3D 건물",
    shortLabel: "건물",
    emoji: "🏢",
    color: "#0284c7",
    source: "Overture · OSM 전역",
    desc: "의왕 전역 5,800+ 정밀 3D 건축물·옥상 코어·클릭 상세",
  },
  {
    id: "terrain",
    label: "산악 지형",
    shortLabel: "지형",
    emoji: "⛰️",
    color: "#0d9488",
    source: "SRTM 고도 DEM",
    desc: "청계산·백운산·모락산 3D 기복",
  },
  {
    id: "weatherFx",
    label: "구름·바람·해·달",
    shortLabel: "구름·바람",
    emoji: "🌬️",
    color: "#0284c7",
    source: "기상청·천문 계산",
    desc: "의왕시 실시간 구름·풍향/풍속 흐름·비·눈과 해 일조·달 위상·달빛 동기화",
  },
  {
    id: "flights",
    label: "상공 항공기",
    shortLabel: "항공기",
    emoji: "✈️",
    color: "#0284c7",
    source: "실시간 ADS-B",
    desc: "의왕시 관내 상공 통과·진입 실시간 항공기 항적·고도·속도",
  },
  {
    id: "dong3d",
    label: "행정동 3D",
    shortLabel: "동3D",
    emoji: "🏘️",
    color: "#0284c7",
    source: "행안부·ODCloud",
    desc: "6개 동 인구·공장·인프라 입체 비교",
  },
  {
    id: "transit",
    label: "대중교통",
    shortLabel: "대중교통",
    emoji: "🚌",
    color: "#0284c7",
    source: "GBIS·TAGO·서울",
    desc: "의왕 전 노선 버스 · 정류소 422곳 · 1호선 전동차",
  },
  {
    id: "futureRail",
    label: "미래 철도망",
    shortLabel: "미래철도",
    emoji: "🚄",
    color: "#8b5cf6",
    source: "국토부·국가철도공단·OSM",
    desc: "GTX-C(의왕역) · 인동선(계원예대·오전·의왕시청) · 월판선(청계백운호수) 3D 노선",
  },
  {
    id: "devZones",
    label: "지역 개발지구",
    shortLabel: "지역개발",
    emoji: "🏗️",
    color: "#ec4899",
    source: "국토부·LH·의왕시",
    desc: "의왕·군포·안산 3기 신도시, 오전·왕곡, 고천·월암·초평·청계2, 백운밸리, 포일2·테크노파크 구역",
  },
  {
    id: "underpasses",
    label: "지하 투시 (X-Ray)",
    shortLabel: "지하 투시",
    emoji: "🚇",
    color: "#06b6d4",
    source: "OSM·GITS CCTV·국토부",
    desc: "지하차도·도로 터널·보행 지하보도·대심도 지하철도 X-Ray 투시 및 3D 입·출구·침수주의",
  },
  {
    id: "trails",
    label: "등산·호수 산책로",
    shortLabel: "등산·산책",
    emoji: "🥾",
    color: "#16a34a",
    source: "OSM·Copernicus DEM",
    desc: "청계산·모락산·백운산·바라산 등산로 및 백운·왕송호수 둘레길 고도 단면",
  },
  {
    id: "traffic",
    label: "교통상황",
    shortLabel: "교통상황",
    emoji: "🚗",
    color: "#d97706",
    source: "경기도교통정보센터·ITS",
    desc: "실시간 도로 정체(원활·서행·정체) · 돌발사고",
  },
  {
    id: "cctv",
    label: "CCTV",
    shortLabel: "CCTV",
    emoji: "📹",
    color: "#0891b2",
    source: "경기도교통정보센터",
    desc: "의왕 시내·고속도로 실시간 CCTV 57대",
  },
  {
    id: "medical",
    label: "병원",
    shortLabel: "병원",
    emoji: "🏥",
    color: "#e11d48",
    source: "국립중앙의료원",
    desc: "응급실 가용 병상·진료중 병의원/약국",
  },
  {
    id: "library",
    label: "도서관",
    shortLabel: "도서관",
    emoji: "📚",
    color: "#2563eb",
    source: "의왕시 공공도서관",
    desc: "의왕시 공공도서관 위치·열람석·운영시간",
  },
  {
    id: "ev",
    label: "전기차 충전",
    shortLabel: "충전",
    emoji: "⚡",
    color: "#0d9488",
    source: "한국환경공단",
    desc: "충전 가능 대수·급속/완속 현황",
  },
  {
    id: "factories",
    label: "제조업·공장",
    shortLabel: "공장",
    emoji: "🏭",
    color: "#0284c7",
    source: "의왕시 ODCloud",
    desc: "등록 공장 클러스터·업종 분포",
  },
  {
    id: "civic",
    label: "쉼터·상품권",
    shortLabel: "쉼터·상품권",
    emoji: "🛡️",
    color: "#0d9488",
    source: "쉼터·상품권",
    desc: "재난 쉼터·의왕사랑상품권",
  },
];

export const DEFAULT_LAYERS_3D: PublicLayerState = {
  buildings: true,
  terrain: true,
  weatherFx: true,
  flights: true,
  dong3d: false,
  traffic: true,
  cctv: true,
  transit: true,
  futureRail: true,
  devZones: true,
  underpasses: false,
  trails: true,
  medical: true,
  library: true,
  ev: false,
  factories: false,
  civic: false,
};

export type Dong3DMetric = "population" | "density" | "factories" | "ev";

export const DONG_METRIC_META: Record<
  Dong3DMetric,
  { label: string; unit: string; colorLow: string; colorHigh: string }
> = {
  population: {
    label: "인구",
    unit: "명",
    colorLow: "#ddd6fe",
    colorHigh: "#6d28d9",
  },
  density: {
    label: "인구밀도",
    unit: "명/km²",
    colorLow: "#fde68a",
    colorHigh: "#c2410c",
  },
  factories: {
    label: "제조업",
    unit: "곳",
    colorLow: "#fed7aa",
    colorHigh: "#ea580c",
  },
  ev: {
    label: "충전소",
    unit: "곳",
    colorLow: "#bbf7d0",
    colorHigh: "#15803d",
  },
};

export interface CameraPreset {
  id: string;
  label: string;
  emoji: string;
  lat: number;
  lng: number;
  zoom: number;
  pitch: number;
  bearing: number;
}

export const CAMERA_PRESETS: CameraPreset[] = [
  {
    id: "city",
    label: "의왕 전체",
    emoji: "🗺️",
    lat: 37.358,
    lng: 126.988,
    zoom: 12.1,
    pitch: 42,
    bearing: -16,
  },
  {
    id: "baegun",
    label: "백운호수",
    emoji: "🏞️",
    lat: 37.3775,
    lng: 127.0015,
    zoom: 15.2,
    pitch: 58,
    bearing: -26,
  },
  {
    id: "naeson",
    label: "내손·포일",
    emoji: "🏙️",
    lat: 37.3865,
    lng: 126.9855,
    zoom: 15.6,
    pitch: 56,
    bearing: 16,
  },
  {
    id: "gocheon",
    label: "고천·시청",
    emoji: "🏛️",
    lat: 37.3448,
    lng: 126.9683,
    zoom: 15.5,
    pitch: 55,
    bearing: -14,
  },
  {
    id: "wangsong",
    label: "왕송·의왕역",
    emoji: "🚆",
    lat: 37.3195,
    lng: 126.9495,
    zoom: 15.1,
    pitch: 56,
    bearing: 24,
  },
  {
    id: "moraksan",
    label: "모락산·오전",
    emoji: "⛰️",
    lat: 37.3595,
    lng: 126.9825,
    zoom: 15.0,
    pitch: 58,
    bearing: -34,
  },
];

export interface FocusTarget3D {
  lat: number;
  lng: number;
  zoom: number;
  pitch?: number;
  seq: number;
}

export interface PickedBuilding {
  lat: number;
  lng: number;
  heightM: number | null;
  minHeightM: number | null;
  estimatedFloors: number | null;
  /** 건축물대장과 이어진 건물이면 그 값 (이때 estimatedFloors 도 대장의 지상층수다) */
  register: { underground: number; year: number | null } | null;
  elevationM: number | null;
  dong: string | null;
  osmName: string | null;
  buildingClass: string | null;
  featureId: string | number | null;
}

export interface NearbyCivicItem {
  kind: "park" | "parking" | "toilet" | "factory";
  name: string;
  detail: string;
  distanceM: number;
  lat: number;
  lng: number;
}

export interface BuildingInfoPayload {
  lat: number;
  lng: number;
  dong: string | null;
  buildingName: string;
  roadAddress: string;
  lotAddress: string;
  source: "kakao" | "osm" | "local";
  nearby: NearbyCivicItem[];
  updatedAt: string;
}

/** 카카오맵 level (1=가장 확대 ~ 12=가장 축소) ↔ MapLibre WebGL zoom 변환 */
export function kakaoLevelToZoom(level: number): number {
  return Math.max(10.8, Math.min(18.6, 21.0 - level));
}

export function zoomToKakaoLevel(zoom: number): number {
  return Math.max(1, Math.min(12, Math.round(21.0 - zoom)));
}

/** spanM(가운데에서 보일 반경 m) → 3D 포커스용 적정 WebGL 줌 */
export function spanToZoom3D(spanM: number): number {
  if (spanM <= 240) return 16.5;
  if (spanM <= 350) return 16.0;
  if (spanM <= 550) return 15.2;
  return 14.4;
}
