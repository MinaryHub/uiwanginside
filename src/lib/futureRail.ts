/**
 * 의왕시 미래 광역철도망 (GTX-C · 동탄인덕원선 · 월곶~판교선) 3D 오버레이 데이터.
 *
 * 노선 선형은 OpenStreetMap 실측 건설 선로(`railway=construction`, ODbL)와
 * 경부선·과천선 실측 선로를 결합해 추출했으며, 정차역·착공·개통 목표는
 * 국토교통부·국가철도공단·의왕시 공식 발표 기준을 따른다.
 */

import type { LatLng } from "./busPath";

export type FutureRailLineId = "gtxc" | "indong" | "wolpan";

export interface FutureRailLine {
  id: FutureRailLineId;
  name: string;
  shortName: string;
  badge: string;
  color: string;
  glowColor: string;
  status: string;
  startedAt: string;
  targetOpen: string;
  /** 사업 진척 단계(0~100, UI 마일스톤 바 표시용) */
  progressPct: number;
  corridor: string;
  lengthKm: number;
  uiwangHighlight: string;
  commuteEffect: string;
  note: string;
  /** [lat, lng][] 실측 선형 */
  path: LatLng[];
}

export interface FutureRailStation {
  id: string;
  name: string;
  /** 공식 명칭 확정 여부 (false = 가칭) */
  tentative?: boolean;
  lineIds: FutureRailLineId[];
  primaryLineId: FutureRailLineId;
  lat: number;
  lng: number;
  dong: string;
  inUiwang: boolean;
  transfers: string[];
  locationHint: string;
  summary: string;
  commuteNote: string;
}

export const FUTURE_RAIL_LINES: FutureRailLine[] = [
  {
    id: "gtxc",
    name: "GTX-C (수도권 광역급행철도 C노선)",
    shortName: "GTX-C",
    badge: "GTX-C",
    color: "#8b5cf6",
    glowColor: "#c4b5fd",
    status: "실착공 (공사 중)",
    startedAt: "2026년 9월 실착공",
    targetOpen: "2031년 하반기 목표",
    progressPct: 38,
    corridor: "양주 덕정 ~ 삼성 ~ 과천 ~ 인덕원 ~ 금정 ~ 의왕 ~ 수원",
    lengthKm: 86.5,
    uiwangHighlight: "의왕역 정차 확정 (경부선 지상 공용 · 대심도 급행 직결)",
    commuteEffect: "의왕역 → 삼성역 약 25분대 · 양재·청량리 직통",
    note: "기존 1호선 의왕역에 GTX-C 급행이 정차하며, 인접 인덕원·금정역과 함께 강남·도심 30분 생활권을 엽니다.",
    path: [[37.42195,126.98517],[37.41985,126.98325],[37.41804,126.98204],[37.41545,126.9808],[37.41355,126.98009],[37.41139,126.97962],[37.40979,126.97919],[37.40716,126.97844],[37.40163,126.97697],[37.39986,126.9767],[37.39755,126.97367],[37.39598,126.96881],[37.39431,126.96386],[37.39039,126.95228],[37.38901,126.94819],[37.38545,126.94356],[37.38433,126.94168],[37.38335,126.94002],[37.38176,126.93926],[37.38005,126.93911],[37.37729,126.94097],[37.37876,126.9393],[37.37655,126.94151],[37.37485,126.9425],[37.37231,126.9434],[37.36972,126.94454],[37.36771,126.94567],[37.36606,126.94645],[37.36423,126.94729],[37.3625,126.9481],[37.35811,126.94854],[37.35519,126.94835],[37.35045,126.94842],[37.34772,126.94834],[37.34433,126.94833],[37.33984,126.94839],[37.33495,126.9483],[37.33101,126.94785],[37.32763,126.94772],[37.32391,126.9478],[37.32083,126.9482],[37.31802,126.94826],[37.31413,126.94934],[37.31092,126.9511],[37.30738,126.95385],[37.30427,126.95835],[37.30162,126.96209],[37.30046,126.96965]],
  },
  {
    id: "indong",
    name: "동탄인덕원선 (인동선 복선전철)",
    shortName: "인동선",
    badge: "인동선",
    color: "#f97316",
    glowColor: "#fdba74",
    status: "공사 중 (의왕 3·4공구)",
    startedAt: "2024년 8월 의왕 구간 착공",
    targetOpen: "2029년 하반기 목표",
    progressPct: 54,
    corridor: "인덕원 ~ 계원예대 ~ 호계 ~ 오전 ~ 의왕시청 ~ 북수원 ~ 동탄",
    lengthKm: 34.6,
    uiwangHighlight: "내손(계원예대)·오전·고천(의왕시청) 3개 신설역 남북 관통",
    commuteEffect: "의왕시청 → 인덕원 약 10분대 · 동탄 SRT 환승 연계",
    note: "그동안 철도 공백지대였던 내손·오전·고천 생활권을 경수대로·흥안대로 지하로 관통하는 의왕의 핵심 종축 철도입니다.",
    path: [[37.4094,126.97813],[37.40463,126.97646],[37.40178,126.97674],[37.39968,126.97693],[37.39833,126.97704],[37.39661,126.97656],[37.38941,126.97345],[37.388,126.97296],[37.3859,126.97263],[37.38226,126.97219],[37.38071,126.97168],[37.37623,126.96887],[37.3745,126.96752],[37.37327,126.96606],[37.37122,126.96145],[37.37054,126.95966],[37.36949,126.95832],[37.36648,126.95816],[37.36509,126.95872],[37.36015,126.96375],[37.35821,126.96591],[37.35706,126.96728],[37.35579,126.96853],[37.3531,126.971],[37.35153,126.97211],[37.34869,126.97371],[37.34523,126.97568],[37.3422,126.97787],[37.34111,126.97874],[37.33981,126.97954],[37.33549,126.98084],[37.33036,126.98363],[37.32865,126.98466],[37.32733,126.98543],[37.32565,126.98629],[37.32421,126.98688],[37.32218,126.98749],[37.32037,126.98789],[37.31809,126.98821],[37.31516,126.98838],[37.31378,126.98866],[37.31244,126.98948],[37.31136,126.99058],[37.30788,126.99794],[37.30609,127.00182],[37.30474,127.00404]],
  },
  {
    id: "wolpan",
    name: "월곶~판교선 (경강선 복선전철)",
    shortName: "월판선",
    badge: "월판선",
    color: "#06b6d4",
    glowColor: "#67e8f9",
    status: "공사 중 (의왕 9공구)",
    startedAt: "2024년 8월 의왕 구간 착공",
    targetOpen: "2029년 목표",
    progressPct: 56,
    corridor: "시흥 월곶 ~ KTX 광명 ~ 안양 ~ 인덕원 ~ 청계백운호수 ~ 서판교 ~ 판교",
    lengthKm: 39.8,
    uiwangHighlight: "청계·백운밸리 생활권에 청계백운호수역(가칭) 신설",
    commuteEffect: "청계백운호수 → 판교 약 10분대 · KTX 광명역 직통",
    note: "청계동 안양판교로 하부를 통과해 판교 테크노밸리와 서부권(광명·인천 송도)을 동서로 직접 연결합니다.",
    path: [[37.39886,126.93586],[37.39879,126.94053],[37.39883,126.94385],[37.39943,126.94565],[37.40141,126.94863],[37.40194,126.95061],[37.40449,126.9649],[37.40485,126.97058],[37.4029,126.97546],[37.40157,126.97726],[37.39879,126.97998],[37.39597,126.98372],[37.39434,126.98594],[37.39224,126.98807],[37.3904,126.99186],[37.38925,126.99599],[37.38832,127.0006],[37.38802,127.00251],[37.38772,127.00583],[37.38747,127.01033],[37.38762,127.01794],[37.38815,127.02886],[37.38864,127.04257],[37.38925,127.04999],[37.38987,127.05468],[37.39017,127.05749]],
  },
];

export const FUTURE_RAIL_LINE_MAP: Record<FutureRailLineId, FutureRailLine> = Object.fromEntries(
  FUTURE_RAIL_LINES.map((l) => [l.id, l]),
) as Record<FutureRailLineId, FutureRailLine>;

export const FUTURE_RAIL_STATIONS: FutureRailStation[] = [
  {
    id: "st-uiwang-gtx",
    name: "의왕역 (GTX-C)",
    lineIds: ["gtxc"],
    primaryLineId: "gtxc",
    lat: 37.32083,
    lng: 126.9482,
    dong: "부곡동",
    inUiwang: true,
    transfers: ["수도권 1호선"],
    locationHint: "의왕시 철도박물관로 · 현 의왕역",
    summary: "기존 1호선 의왕역에 GTX-C 급행열차 정차가 확정되어 의왕 남부·3기 신도시 광역 허브로 격상됩니다.",
    commuteNote: "의왕역 → 삼성역 약 25분대 (기존 1시간 10분대 대비 절반 이상 단축)",
  },
  {
    id: "st-gocheon",
    name: "의왕시청역",
    tentative: true,
    lineIds: ["indong"],
    primaryLineId: "indong",
    lat: 37.34523,
    lng: 126.97568,
    dong: "고천동",
    inUiwang: true,
    transfers: [],
    locationHint: "경수대로 고천사거리 · 의왕시청 앞",
    summary: "의왕시청·고천 공공주택지구 중심부에 신설되는 지하 역사로, 행정·주거 핵심 거점을 철도로 연결합니다.",
    commuteNote: "고천 → 인덕원 약 10분대 · 수원·동탄 방면 직통",
  },
  {
    id: "st-ojeon",
    name: "오전역",
    tentative: true,
    lineIds: ["indong"],
    primaryLineId: "indong",
    lat: 37.35579,
    lng: 126.96853,
    dong: "오전동",
    inUiwang: true,
    transfers: [],
    locationHint: "경수대로 오전사거리 일대",
    summary: "오전동 주거·산업 밀집지와 오전·왕곡지구의 숙원 지하철역으로 출퇴근 버스 환승 부담을 크게 줄입니다.",
    commuteNote: "오전동 → 인덕원(4호선·GTX-C·월판선 환승) 약 7~8분대",
  },
  {
    id: "st-kaywon",
    name: "계원예대역",
    tentative: true,
    lineIds: ["indong"],
    primaryLineId: "indong",
    lat: 37.3849,
    lng: 126.97245,
    dong: "내손동",
    inUiwang: true,
    transfers: [],
    locationHint: "흥안대로·내손로 교차로 · 계원예술대 인근",
    summary: "내손1·2동 대단지와 계원예술대·안양농수산물시장 생활권을 아우르는 지하 4층 규모 신설 역사입니다.",
    commuteNote: "내손동 → 인덕원 1정거장(약 3분) · 강남·판교 환승 급단축",
  },
  {
    id: "st-cheonggye",
    name: "청계백운호수역",
    tentative: true,
    lineIds: ["wolpan"],
    primaryLineId: "wolpan",
    lat: 37.38832,
    lng: 127.0006,
    dong: "청계동",
    inUiwang: true,
    transfers: [],
    locationHint: "안양판교로·청계로 교차로 · 백운호수 입구",
    summary: "청계지구·포일·백운밸리에서 판교 테크노밸리와 인덕원을 잇는 월곶~판교선 9공구 신설 역사입니다.",
    commuteNote: "청계 → 판교역 약 10분대 · 인덕원역 1정거장",
  },
  {
    id: "st-indeogwon",
    name: "인덕원역",
    lineIds: ["gtxc", "indong", "wolpan"],
    primaryLineId: "gtxc",
    lat: 37.40163,
    lng: 126.97697,
    dong: "인접 환승거점 (안양)",
    inUiwang: false,
    transfers: ["4호선", "GTX-C", "인동선", "월판선"],
    locationHint: "안양 인덕원사거리 · 의왕 내손·포일 북측 관문",
    summary: "4호선에 GTX-C·인동선·월판선이 모두 만나는 쿼드러플 환승 허브로 의왕 전역 철도망의 핵심 결절점입니다.",
    commuteNote: "의왕 신설역 대부분에서 1~3정거장으로 4개 광역철도 환승",
  },
  {
    id: "st-geumjeong",
    name: "금정역",
    lineIds: ["gtxc"],
    primaryLineId: "gtxc",
    lat: 37.37231,
    lng: 126.9434,
    dong: "인접 환승거점 (군포)",
    inUiwang: false,
    transfers: ["1호선", "4호선", "GTX-C"],
    locationHint: "군포 금정동 · 의왕 서측 환승 거점",
    summary: "1·4호선과 GTX-C가 만나는 서남권 트리플 환승역으로 의왕역에서 북쪽으로 한 정거장(GTX 기준) 거리입니다.",
    commuteNote: "의왕역 ↔ 금정역 GTX-C 약 4~5분대",
  },
  {
    id: "st-hogye",
    name: "호계사거리역",
    tentative: true,
    lineIds: ["indong"],
    primaryLineId: "indong",
    lat: 37.37032,
    lng: 126.95921,
    dong: "인접 구간 (안양 호계)",
    inUiwang: false,
    transfers: [],
    locationHint: "안양 호계사거리 · 오전동 북측 인접",
    summary: "인동선 계원예대역(가칭)과 오전역(가칭) 사이에 들어서는 인접 역사입니다.",
    commuteNote: "오전·내손 생활권과 안양 평촌·호계권 직접 연결",
  },
];

export const UIWANG_FUTURE_STATION_COUNT = FUTURE_RAIL_STATIONS.filter((s) => s.inUiwang).length;

export function getFutureRailStationById(id: string): FutureRailStation | undefined {
  return FUTURE_RAIL_STATIONS.find((s) => s.id === id);
}

export function buildFutureRailLinesGeoJSON(
  selectedLineId?: FutureRailLineId | null,
): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: FUTURE_RAIL_LINES.map((line) => ({
      type: "Feature",
      properties: {
        id: line.id,
        name: line.shortName,
        badge: line.badge,
        color: line.color,
        glowColor: line.glowColor,
        selected: selectedLineId === line.id ? 1 : 0,
      },
      geometry: {
        type: "LineString",
        coordinates: line.path.map(([lat, lng]) => [lng, lat]),
      },
    })),
  };
}

export function buildFutureRailStationsGeoJSON(
  selectedStationId?: string | null,
): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: FUTURE_RAIL_STATIONS.map((st) => {
      const line = FUTURE_RAIL_LINE_MAP[st.primaryLineId];
      const label = st.tentative ? `${st.name}(가칭)` : st.name;
      return {
        type: "Feature",
        properties: {
          id: st.id,
          name: st.name,
          label,
          badge: st.lineIds.length > 1 ? "환승허브" : line.badge,
          color: line.color,
          inUiwang: st.inUiwang ? 1 : 0,
          selected: selectedStationId === st.id ? 1 : 0,
        },
        geometry: {
          type: "Point",
          coordinates: [st.lng, st.lat],
        },
      };
    }),
  };
}
