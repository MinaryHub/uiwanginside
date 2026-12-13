/**
 * 의왕 인사이드 3D 중심 지도(MapLibre GL WebGL) 설정·레이어·조명·성능 티어·프리셋 정의.
 *
 * 브라우저는 기기마다 GPU 성능 차이가 크다. 하드웨어 코어 수·메모리·모션
 * 선호도를 바탕으로 기본 화질을 자동 선택하고, 사용자가 언제든 고화질/표준/절전·
 * 조명(낮/노을/야경)·평면(0°)으로 전환할 수 있게 분리했다.
 */

export type MapEngineMode = "3d" | "2d";

export type QualityTier = "auto" | "high" | "medium" | "low";
export type ResolvedQuality = "high" | "medium" | "low";

export type LightingMood = "auto" | "day" | "sunset" | "night";
export type ResolvedMood = "day" | "sunset" | "night";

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
  borderCasing: string;
  borderCore: string;
}

export const MOOD_SPECS: Record<ResolvedMood, MoodSpec> = {
  day: {
    id: "day",
    label: "낮",
    emoji: "☀️",
    lightColor: "#fffaf0",
    lightIntensity: 0.66,
    lightPosition: [1.45, 215, 34],
    skyColor: "#6cb2ee",
    horizonColor: "#eaf4ff",
    fogColor: "#f4f8fc",
    buildingColors: ["#f6f0e6", "#ebe3d5", "#dce5f0", "#bfd4ea", "#97bce3"],
    footprintFill: "#eae4da",
    footprintOutline: "rgba(51, 65, 85, 0.44)",
    shadowTranslate: [3.4, 3.0],
    shadowOpacity: 0.16,
    hillshadeHighlight: "#fffdf5",
    hillshadeShadow: "#3e536b",
    hillshadeAccent: "#5c738c",
    maskColor: "#0f1b2d",
    maskOpacityDim: 0.36,
    maskOpacitySoft: 0.22,
    borderGlow: "#ff7a1a",
    borderCasing: "#ffffff",
    borderCore: "#d9480f",
  },
  sunset: {
    id: "sunset",
    label: "노을",
    emoji: "🌅",
    lightColor: "#ffd6a5",
    lightIntensity: 0.68,
    lightPosition: [1.6, 248, 25],
    skyColor: "#4e5d9e",
    horizonColor: "#f6b08a",
    fogColor: "#fce7d4",
    buildingColors: ["#f8ebdc", "#f0dbc5", "#e2d1dc", "#c4c2e0", "#9ba8d6"],
    footprintFill: "#efe1cf",
    footprintOutline: "rgba(96, 68, 52, 0.4)",
    shadowTranslate: [5.6, 2.2],
    shadowOpacity: 0.2,
    hillshadeHighlight: "#ffebd2",
    hillshadeShadow: "#524666",
    hillshadeAccent: "#826882",
    maskColor: "#1c1429",
    maskOpacityDim: 0.4,
    maskOpacitySoft: 0.26,
    borderGlow: "#ff922b",
    borderCasing: "#fff8f0",
    borderCore: "#e8590c",
  },
  night: {
    id: "night",
    label: "야경",
    emoji: "🌙",
    lightColor: "#a5ccff",
    lightIntensity: 0.48,
    lightPosition: [1.3, 165, 44],
    skyColor: "#0b1326",
    horizonColor: "#1d2e52",
    fogColor: "#142038",
    buildingColors: ["#26344d", "#314466", "#3e5884", "#5072a8", "#6d96d1"],
    footprintFill: "#1a2438",
    footprintOutline: "rgba(147, 197, 253, 0.38)",
    shadowTranslate: [2.2, 2.6],
    shadowOpacity: 0.24,
    hillshadeHighlight: "#3b5175",
    hillshadeShadow: "#090f1c",
    hillshadeAccent: "#182640",
    maskColor: "#050912",
    maskOpacityDim: 0.56,
    maskOpacitySoft: 0.4,
    borderGlow: "#ffa94d",
    borderCasing: "#ffe8cc",
    borderCore: "#ff7a1a",
  },
};

/** KST(UTC+9) 시각 기준으로 낮·노을·야경 자동 판정 */
export function resolveLightingMood(mood: LightingMood): ResolvedMood {
  if (mood !== "auto") return mood;
  const kstHour = new Date(Date.now() + 9 * 3600_000).getUTCHours();
  if (kstHour >= 17 && kstHour <= 19) return "sunset";
  if (kstHour >= 20 || kstHour < 6) return "night";
  return "day";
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
    buildingMinZoom: 11.6,
    buildingFadeZoom: 12.6,
  },
  medium: {
    id: "medium",
    label: "표준",
    desc: "전역 정밀 3D 건축물 · 산악 음영 (균형 잡힌 60fps)",
    maxPixelRatio: 1.75,
    terrain: false,
    hillshade: true,
    sky: true,
    buildingMinZoom: 11.8,
    buildingFadeZoom: 12.8,
  },
  low: {
    id: "low",
    label: "절전",
    desc: "근거리 3D 건물만 표시 · 배터리·저사양 최적화",
    maxPixelRatio: 1.15,
    terrain: false,
    hillshade: false,
    sky: false,
    buildingMinZoom: 13.0,
    buildingFadeZoom: 13.8,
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

export type PublicLayerId =
  | "buildings"
  | "terrain"
  | "dong3d"
  | "traffic"
  | "transit"
  | "medical"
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
    color: "#4f6d9a",
    source: "Overture · OSM 전역",
    desc: "의왕 전역 5,800+ 정밀 3D 건축물·옥상 코어·클릭 상세",
  },
  {
    id: "terrain",
    label: "산악 지형",
    shortLabel: "지형",
    emoji: "⛰️",
    color: "#3f7d4c",
    source: "SRTM 고도 DEM",
    desc: "청계산·백운산·모락산 3D 기복",
  },
  {
    id: "dong3d",
    label: "행정동 3D",
    shortLabel: "동3D",
    emoji: "🏘️",
    color: "#7c3aed",
    source: "행안부·ODCloud",
    desc: "6개 동 인구·공장·인프라 입체 비교",
  },
  {
    id: "transit",
    label: "전 시내 버스·1호선",
    shortLabel: "버스·1호선",
    emoji: "🚌",
    color: "#1c7ed6",
    source: "GBIS·TAGO·서울",
    desc: "의왕 전 노선(시내·마을·광역·공항) · 정류소 422곳 · 1호선 전동차",
  },
  {
    id: "traffic",
    label: "실시간 교통정체 · CCTV",
    shortLabel: "교통정체·CCTV",
    emoji: "🚗",
    color: "#0284c7",
    source: "경기도교통정보센터·ITS",
    desc: "실시간 도로 정체(원활·서행·정체) · 돌발사고 · 경기 CCTV 57대",
  },
  {
    id: "medical",
    label: "의료·응급",
    shortLabel: "의료",
    emoji: "🏥",
    color: "#d92626",
    source: "국립중앙의료원",
    desc: "응급실 가용 병상·진료중 병의원/약국",
  },
  {
    id: "ev",
    label: "전기차 충전",
    shortLabel: "충전",
    emoji: "⚡",
    color: "#16a34a",
    source: "한국환경공단",
    desc: "충전 가능 대수·급속/완속 현황",
  },
  {
    id: "factories",
    label: "제조업·공장",
    shortLabel: "공장",
    emoji: "🏭",
    color: "#ea580c",
    source: "의왕시 ODCloud",
    desc: "등록 공장 클러스터·업종 분포",
  },
  {
    id: "civic",
    label: "쉼터·도서관",
    shortLabel: "쉼터·도서관",
    emoji: "🛡️",
    color: "#0d9488",
    source: "쉼터·도서관·상품권",
    desc: "재난 쉼터·공공도서관·의왕사랑상품권",
  },
];

export const DEFAULT_LAYERS_3D: PublicLayerState = {
  buildings: true,
  terrain: true,
  dong3d: false,
  traffic: true,
  transit: true,
  medical: true,
  ev: true,
  factories: false,
  civic: true,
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
    lat: 37.352,
    lng: 126.976,
    zoom: 12.6,
    pitch: 50,
    bearing: -14,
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
