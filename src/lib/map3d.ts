/**
 * 의왕 인사이드 3D 지도(MapLibre GL WebGL) 설정·레이어·성능 티어·프리셋 정의.
 *
 * 브라우저는 기기마다 GPU 성능 차이가 크다. 하드웨어 코어 수·메모리·모션
 * 선호도를 바탕으로 기본 화질을 자동 선택하고, 사용자가 언제든 고화질/표준/절전
 * 또는 2D 카카오맵으로 전환할 수 있게 분리했다.
 */

export type MapEngineMode = "3d" | "2d";

export type QualityTier = "auto" | "high" | "medium" | "low";
export type ResolvedQuality = "high" | "medium" | "low";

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
    desc: "3D 건물 · 산악 입체지형 · 음영 · 대기 효과",
    maxPixelRatio: 2,
    terrain: true,
    hillshade: true,
    sky: true,
    buildingMinZoom: 13.0,
    buildingFadeZoom: 14.0,
  },
  medium: {
    id: "medium",
    label: "표준",
    desc: "3D 건물 · 산악 음영 (균형 잡힌 60fps)",
    maxPixelRatio: 1.5,
    terrain: false,
    hillshade: true,
    sky: true,
    buildingMinZoom: 13.3,
    buildingFadeZoom: 14.3,
  },
  low: {
    id: "low",
    label: "절전",
    desc: "근거리 3D 건물만 표시 · 배터리·저사양 최적화",
    maxPixelRatio: 1,
    terrain: false,
    hillshade: false,
    sky: false,
    buildingMinZoom: 14.4,
    buildingFadeZoom: 15.2,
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
  emoji: string;
  color: string;
  source: string;
  desc: string;
}

export const PUBLIC_LAYERS: PublicLayerMeta[] = [
  {
    id: "buildings",
    label: "3D 건물",
    emoji: "🏢",
    color: "#4f6d9a",
    source: "OSM · 높이/층수",
    desc: "건축물 높이별 입체·클릭 상세",
  },
  {
    id: "terrain",
    label: "산악 지형",
    emoji: "⛰️",
    color: "#3f7d4c",
    source: "SRTM 고도 DEM",
    desc: "청계산·백운산·모락산 3D 기복",
  },
  {
    id: "dong3d",
    label: "행정동 3D",
    emoji: "🏘️",
    color: "#7c3aed",
    source: "행안부·ODCloud",
    desc: "6개 동 인구·공장·인프라 입체 비교",
  },
  {
    id: "traffic",
    label: "실시간 교통",
    emoji: "🚗",
    color: "#e03131",
    source: "ITS 국토부",
    desc: "도로 소통 속도·돌발·고속도로 CCTV",
  },
  {
    id: "transit",
    label: "버스·1호선",
    emoji: "🚌",
    color: "#1c7ed6",
    source: "GBIS·TAGO·서울",
    desc: "실시간 버스·정류소·의왕역 1호선",
  },
  {
    id: "medical",
    label: "의료·응급",
    emoji: "🏥",
    color: "#d92626",
    source: "국립중앙의료원",
    desc: "응급실 가용 병상·진료중 병의원/약국",
  },
  {
    id: "ev",
    label: "전기차 충전",
    emoji: "⚡",
    color: "#16a34a",
    source: "한국환경공단",
    desc: "충전 가능 대수·급속/완속 현황",
  },
  {
    id: "factories",
    label: "제조업·공장",
    emoji: "🏭",
    color: "#ea580c",
    source: "의왕시 ODCloud",
    desc: "등록 공장 클러스터·업종 분포",
  },
  {
    id: "civic",
    label: "쉼터·도서관·상품권",
    emoji: "🛡️",
    color: "#0d9488",
    source: "행안부·경기데이터",
    desc: "재난 쉼터·공공도서관·의왕사랑상품권",
  },
];

export const DEFAULT_LAYERS_3D: PublicLayerState = {
  buildings: true,
  terrain: true,
  dong3d: false,
  traffic: true,
  transit: false,
  medical: false,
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
    lat: 37.352,
    lng: 126.976,
    zoom: 12.6,
    pitch: 46,
    bearing: -12,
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

/** 카카오맵 level (1=가장 확대 ~ 14=가장 축소) ↔ MapLibre WebGL zoom 변환 */
export function kakaoLevelToZoom(level: number): number {
  return Math.max(10.5, Math.min(18.5, 19.3 - level));
}

export function zoomToKakaoLevel(zoom: number): number {
  return Math.max(1, Math.min(12, Math.round(19.3 - zoom)));
}
