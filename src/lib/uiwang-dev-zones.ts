/**
 * 의왕시 주요 지역 개발 정보 (3기 신도시 · 공공주택지구 · 도시개발 · 첨단산업단지).
 *
 * 국토교통부·LH·경기도·의왕시 공식 발표 자료(2026년 12월 기준)를 바탕으로
 * 의왕 전역의 핵심 개발지구 9곳의 위치·경계(개략 사업구역)·규모·추진 단계를 정리했다.
 */

import type { LatLng } from "./busPath";
import type { FutureRailStation } from "./futureRail";

export type DevZoneCategory = "newtown" | "housing" | "urban" | "industry";

export interface UiwangDevZone {
  id: string;
  name: string;
  shortName: string;
  category: DevZoneCategory;
  categoryLabel: string;
  color: string;
  dong: string;
  /** 사업 면적 표기 */
  areaLabel: string;
  /** 계획 세대수 또는 핵심 규모 표기 */
  scaleLabel: string;
  /** 사업 기간 또는 목표 시점 */
  periodLabel: string;
  /** 현재 추진 단계 요약 */
  status: string;
  /** 0~100 추진 진척도 (4단계 타임라인 시각화용) */
  progressPct: number;
  /** 사업 시행자 */
  implementer: string;
  summary: string;
  highlights: string[];
  /** 연계 예정 철도역 ID (futureRail.ts 연동) */
  linkedStationId?: FutureRailStation["id"];
  linkedTransitNote: string;
  /** 구역 중심점 (마커·라벨 위치) */
  center: { lat: number; lng: number };
  /** 클릭 시 3D 카메라 프레이밍 */
  camera: { lat: number; lng: number; zoom: number; pitch: number; bearing: number };
  /** [lat, lng][] 구역 개략 경계 폴리곤 (닫힌 링) */
  polygon: LatLng[];
}

export const DEV_ZONE_CATEGORY_META: Record<
  DevZoneCategory,
  { label: string; color: string }
> = {
  newtown: { label: "3기 신도시·대규모 택지", color: "#ec4899" },
  housing: { label: "공공주택지구", color: "#f59e0b" },
  urban: { label: "도시개발·복합", color: "#10b981" },
  industry: { label: "첨단산업·일자리", color: "#3b82f6" },
};

export const UIWANG_DEV_ZONES: UiwangDevZone[] = [
  {
    id: "ugn-3rd",
    name: "의왕·군포·안산 3기 신도시 (의왕 권역)",
    shortName: "3기 신도시(의왕)",
    category: "newtown",
    categoryLabel: "3기 신도시",
    color: "#ec4899",
    dong: "초평동 · 월암동 · 삼동 서측",
    areaLabel: "596.8만㎡ (의왕 39%)",
    scaleLabel: "총 41,518세대 (의왕 ~1.5만)",
    periodLabel: "2023 ~ 2031년 목표",
    status: "지구계획 승인 · 공공주택 발주",
    progressPct: 45,
    implementer: "국토교통부 · 경기도 · LH · GH",
    summary:
      "의왕·군포·안산 3개 시에 걸쳐 여의도 2배 규모로 조성되는 3기 신도시입니다. 의왕시 면적 비중이 약 39%로 가장 크며, 왕송호수 서측·초평동 일원에 약 1.5만 세대와 자족·환승 거점이 들어섭니다.",
    highlights: ["GTX-C 의왕역 환승축", "약 10만명 계획 자족신도시", "LH 공공분양 착수"],
    linkedStationId: "st-uiwang-gtx",
    linkedTransitNote: "1호선·GTX-C 의왕역 복합환승센터 및 간선급행버스(BRT) 연계",
    center: { lat: 37.3118, lng: 126.9356 },
    camera: { lat: 37.3122, lng: 126.9378, zoom: 13.7, pitch: 52, bearing: 14 },
    polygon: [
      [37.3208, 126.9332],
      [37.3194, 126.9395],
      [37.3142, 126.9412],
      [37.3064, 126.9418],
      [37.3028, 126.9376],
      [37.3036, 126.9308],
      [37.3106, 126.9288],
      [37.3176, 126.9302],
      [37.3208, 126.9332],
    ],
  },
  {
    id: "ojeon-wanggok",
    name: "의왕 오전·왕곡 공공주택지구",
    shortName: "오전·왕곡지구",
    category: "newtown",
    categoryLabel: "신규 공공택지",
    color: "#f43f5e",
    dong: "오전동 · 왕곡동 일원",
    areaLabel: "187.8만㎡",
    scaleLabel: "약 14,000세대",
    periodLabel: "2026 지구지정 · 2027 계획승인",
    status: "지구지정 완료 (2026.09)",
    progressPct: 30,
    implementer: "국토교통부 · LH",
    summary:
      "경수대로 동측 오전동·왕곡동 일원(백운산 서측 자락)에 1.4만 세대 규모로 추진되는 수도권 신규 공공주택지구입니다. 2026년 9월 지구지정이 완료되어 2027년 지구계획 승인을 목표로 신속 추진 중입니다.",
    highlights: ["2026.09 지구지정 완료", "친환경 숲세권 대규모 주거축", "인동선 더블역세권 배후"],
    linkedStationId: "st-ojeon",
    linkedTransitNote: "동탄인덕원선 오전역(가칭)·의왕시청역(가칭) 및 과천봉담로 인접",
    center: { lat: 37.3488, lng: 126.9852 },
    camera: { lat: 37.3485, lng: 126.9845, zoom: 14.0, pitch: 54, bearing: -18 },
    polygon: [
      [37.3562, 126.9792],
      [37.3554, 126.9895],
      [37.3496, 126.9936],
      [37.3428, 126.9912],
      [37.3418, 126.9818],
      [37.3468, 126.9782],
      [37.3524, 126.9776],
      [37.3562, 126.9792],
    ],
  },
  {
    id: "gocheon",
    name: "의왕 고천 공공주택지구 (고천행복타운)",
    shortName: "고천지구",
    category: "housing",
    categoryLabel: "공공주택지구",
    color: "#f59e0b",
    dong: "고천동 (의왕시청 일원)",
    areaLabel: "54.3만㎡",
    scaleLabel: "약 4,600세대",
    periodLabel: "2015 ~ 2026년 마무리",
    status: "조성·입주 진행 · 복합청사 추진",
    progressPct: 84,
    implementer: "LH · 의왕시",
    summary:
      "의왕시청을 중심으로 행정·문화·주거가 결합된 의왕 중부 핵심 행정복합타운입니다. 신혼희망타운·민간분양 입주와 함께 문화원·수영장을 품은 의왕복합청사 건립이 추진되고 있습니다.",
    highlights: ["의왕시청 행정복합타운", "의왕고천수변공원", "의왕복합청사 조성"],
    linkedStationId: "st-gocheon",
    linkedTransitNote: "동탄인덕원선 의왕시청역(가칭) 지구 중심 관통",
    center: { lat: 37.3466, lng: 126.9712 },
    camera: { lat: 37.3465, lng: 126.9715, zoom: 14.8, pitch: 55, bearing: -14 },
    polygon: [
      [37.3504, 126.9668],
      [37.3502, 126.9746],
      [37.3462, 126.9762],
      [37.3426, 126.9752],
      [37.3430, 126.9672],
      [37.3472, 126.9656],
      [37.3504, 126.9668],
    ],
  },
  {
    id: "wolam",
    name: "의왕 월암 공공주택지구",
    shortName: "월암지구",
    category: "housing",
    categoryLabel: "공공주택지구",
    color: "#f59e0b",
    dong: "월암동 일원",
    areaLabel: "52.5만㎡",
    scaleLabel: "약 3,500세대 · 자족 7.9만㎡",
    periodLabel: "2018 ~ 2027년 목표",
    status: "부지조성 · 공공주택 공사 중",
    progressPct: 65,
    implementer: "LH (한국토지주택공사)",
    summary:
      "왕송호수 동측과 과천봉담로·영동고속도로 결절점에 조성되는 공공주택지구입니다. 신혼희망타운 등 3,500여 세대와 함께 7.9만㎡ 규모의 첨단 자족시설용지가 함께 개발됩니다.",
    highlights: ["자족시설용지 7.9만㎡", "과천봉담·영동고속도로 인접", "왕송호수 생활권"],
    linkedStationId: "st-uiwang-gtx",
    linkedTransitNote: "1호선·GTX-C 의왕역 및 월암IC 광역도로망 연계",
    center: { lat: 37.3102, lng: 126.9612 },
    camera: { lat: 37.3102, lng: 126.9608, zoom: 14.6, pitch: 54, bearing: 16 },
    polygon: [
      [37.3144, 126.9572],
      [37.3138, 126.9650],
      [37.3082, 126.9658],
      [37.3052, 126.9618],
      [37.3064, 126.9562],
      [37.3112, 126.9556],
      [37.3144, 126.9572],
    ],
  },
  {
    id: "chopyeong",
    name: "의왕 초평 공공주택지구",
    shortName: "초평지구",
    category: "urban",
    categoryLabel: "공공주택(조성완료)",
    color: "#10b981",
    dong: "초평동 (왕송호수 북측)",
    areaLabel: "39.2만㎡",
    scaleLabel: "약 3,000세대",
    periodLabel: "2016 ~ 2025 조성 완료",
    status: "조성 완료 · 입주 진행",
    progressPct: 93,
    implementer: "LH (한국토지주택공사)",
    summary:
      "의왕역 남서측과 왕송호수 북측 사이에 조성된 신혼희망타운·공공지원 민간임대 주거단지입니다. 남측 3기 신도시 및 의왕역 생활권과 맞닿은 의왕 남부 신흥 주거지입니다.",
    highlights: ["의왕역 도보권", "왕송호수 생태공원 인접", "입주 및 생활인프라 정착"],
    linkedStationId: "st-uiwang-gtx",
    linkedTransitNote: "1호선·GTX-C 의왕역 도보 10분대 접근",
    center: { lat: 37.3178, lng: 126.9436 },
    camera: { lat: 37.3178, lng: 126.9442, zoom: 14.9, pitch: 54, bearing: 20 },
    polygon: [
      [37.3212, 126.9408],
      [37.3208, 126.9468],
      [37.3156, 126.9472],
      [37.3148, 126.9412],
      [37.3182, 126.9396],
      [37.3212, 126.9408],
    ],
  },
  {
    id: "cheonggye2",
    name: "의왕 청계2 공공주택지구",
    shortName: "청계2지구",
    category: "housing",
    categoryLabel: "공공주택지구",
    color: "#f59e0b",
    dong: "포일동 · 청계동 일원",
    areaLabel: "26.5만㎡",
    scaleLabel: "1,807세대 (4,562명)",
    periodLabel: "2024 ~ 2028년 입주 목표",
    status: "부지조성 · 주택 착공 진행",
    progressPct: 58,
    implementer: "LH (한국토지주택공사)",
    summary:
      "포일동·청계동 안양판교로변(백운중학교 인근)에 조성되는 역세권 공공주택지구입니다. 월곶~판교선 청계백운호수역(가칭) 개통과 맞물려 판교·인덕원 직주근접 주거지로 주목받고 있습니다.",
    highlights: ["월판선 초역세권", "신혼희망·민간분양·주상복합", "판교 IT밸리 10분대"],
    linkedStationId: "st-cheonggye",
    linkedTransitNote: "월곶~판교선 청계백운호수역(가칭) 지구 인접 신설",
    center: { lat: 37.3898, lng: 126.9958 },
    camera: { lat: 37.3895, lng: 126.9965, zoom: 14.9, pitch: 55, bearing: -12 },
    polygon: [
      [37.3924, 126.9906],
      [37.3922, 127.0002],
      [37.3878, 127.0006],
      [37.3874, 126.9912],
      [37.3924, 126.9906],
    ],
  },
  {
    id: "baegun-valley",
    name: "백운지식문화밸리 (백운밸리 · 종합병원/복합개발)",
    shortName: "백운밸리",
    category: "urban",
    categoryLabel: "도시개발사업",
    color: "#10b981",
    dong: "학의동 (백운호수 남동측)",
    areaLabel: "95.4만㎡",
    scaleLabel: "약 4,080세대 + 복합상업·의료",
    periodLabel: "주거 완료 · 종합병원/복합용지 추진",
    status: "주거 조성 완료 · 종합병원 유치 추진",
    progressPct: 86,
    implementer: "의왕백운PFV · 의왕도시공사",
    summary:
      "백운호수 수변과 바라산 자락에 조성된 의왕 대표 친환경 명품 주거·상업단지입니다. 4,080세대 입주와 롯데프리미엄아울렛(타임빌라스) 개장에 이어 종합병원 및 잔여 복합용지 개발이 추진 중입니다.",
    highlights: ["타임빌라스 의왕", "종합병원 유치 추진", "백운호수 생태공원"],
    linkedStationId: "st-cheonggye",
    linkedTransitNote: "월판선 청계백운호수역(가칭) 및 과천봉담로 청계IC 인접",
    center: { lat: 37.3742, lng: 127.0112 },
    camera: { lat: 37.3745, lng: 127.0102, zoom: 14.7, pitch: 56, bearing: -24 },
    polygon: [
      [37.3782, 127.0072],
      [37.3776, 127.0158],
      [37.3712, 127.0172],
      [37.3696, 127.0114],
      [37.3728, 127.0056],
      [37.3782, 127.0072],
    ],
  },
  {
    id: "poil-tech",
    name: "포일2지구 첨단산업 · 기업유치 클러스터",
    shortName: "포일2 첨단산업",
    category: "industry",
    categoryLabel: "첨단산업 거점",
    color: "#3b82f6",
    dong: "포일동 (인덕원IT밸리 일원)",
    areaLabel: "도시지원용지 3필지(1.03만㎡+)",
    scaleLabel: "반도체 · AI · 로봇 · 바이오 기업",
    periodLabel: "2026.12 기업 유치 공모 진행",
    status: "첨단기업 유치 공모 진행 중",
    progressPct: 62,
    implementer: "의왕시 · LH",
    summary:
      "인덕원IT밸리·농협통합IT센터가 집적된 포일2지구 일원에 반도체·AI·미래모빌리티·로봇·바이오 등 고부가가치 첨단기업을 유치해 북부 경제자립 거점으로 키우는 핵심 산업개발 사업입니다.",
    highlights: ["반도체·AI·로봇 우대 유치", "인덕원IT밸리 집적지", "쿼드러플 인덕원역 배후"],
    linkedStationId: "st-indeogwon",
    linkedTransitNote: "4호선·GTX-C·인동선·월판선 인덕원역 및 청계백운호수역(가칭) 인접",
    center: { lat: 37.4004, lng: 126.9910 },
    camera: { lat: 37.4002, lng: 126.9905, zoom: 15.0, pitch: 54, bearing: 10 },
    polygon: [
      [37.4034, 126.9876],
      [37.4032, 126.9952],
      [37.3976, 126.9950],
      [37.3978, 126.9872],
      [37.4034, 126.9876],
    ],
  },
  {
    id: "technopark",
    name: "의왕테크노파크 · 부곡 첨단산업단지",
    shortName: "의왕테크노파크",
    category: "industry",
    categoryLabel: "일반산업단지",
    color: "#2563eb",
    dong: "이동 · 부곡동 일원",
    areaLabel: "15.9만㎡",
    scaleLabel: "200여 첨단·물류·제조기업 입주",
    periodLabel: "2021 준공 · 배후 산단 확장",
    status: "운영 중 · 남부 자족거점",
    progressPct: 95,
    implementer: "의왕시 · 의왕테크노파크PFV",
    summary:
      "의왕시 최초의 일반산업단지로, 의왕ICD·현대차그룹 의왕연구소·철도특구와 연계된 남부 산업·물류·R&D 핵심 거점입니다. 인근 월암지구 자족용지와 함께 일자리 벨트를 이룹니다.",
    highlights: ["의왕 최초 산업단지", "지식산업센터·물류 R&D", "영동·과천봉담로 직결"],
    linkedStationId: "st-uiwang-gtx",
    linkedTransitNote: "1호선·GTX-C 의왕역 및 북수원/부곡IC 광역 물류축 연계",
    center: { lat: 37.3306, lng: 126.9562 },
    camera: { lat: 37.3305, lng: 126.9560, zoom: 15.1, pitch: 54, bearing: 18 },
    polygon: [
      [37.3338, 126.9532],
      [37.3336, 126.9592],
      [37.3278, 126.9590],
      [37.3280, 126.9530],
      [37.3338, 126.9532],
    ],
  },
];

export function getUiwangDevZoneById(id: string): UiwangDevZone | undefined {
  return UIWANG_DEV_ZONES.find((z) => z.id === id);
}

export function buildDevZonesPolygonsGeoJSON(
  selectedZoneId?: string | null,
): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: UIWANG_DEV_ZONES.map((z) => ({
      type: "Feature",
      properties: {
        id: z.id,
        name: z.shortName,
        category: z.category,
        categoryLabel: z.categoryLabel,
        color: z.color,
        status: z.status,
        scaleLabel: z.scaleLabel,
        selected: selectedZoneId === z.id ? 1 : 0,
      },
      geometry: {
        type: "Polygon",
        coordinates: [z.polygon.map(([lat, lng]) => [lng, lat])],
      },
    })),
  };
}

export function buildDevZonesAnchorsGeoJSON(
  selectedZoneId?: string | null,
): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: UIWANG_DEV_ZONES.map((z) => ({
      type: "Feature",
      properties: {
        id: z.id,
        name: z.shortName,
        categoryLabel: z.categoryLabel,
        color: z.color,
        scaleLabel: z.scaleLabel,
        status: z.status,
        selected: selectedZoneId === z.id ? 1 : 0,
      },
      geometry: {
        type: "Point",
        coordinates: [z.center.lng, z.center.lat],
      },
    })),
  };
}
