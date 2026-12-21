/**
 * 의왕시 지하차도 · 도로 터널 · 보행 지하보도 3D 및 지하 투시(X-Ray) 데이터.
 *
 * 선형과 입·출구 좌표는 OpenFreeMap/OSM 실측 벡터 타일(`brunnel=tunnel`)에서
 * 추출해 지도 위 실제 도로·철도·보행로 선형과 정확히 일치시켰다.
 * 실시간 CCTV 연계 ID는 경기도교통정보센터(GITS, `gitsCctv.ts`) 실측 ID를 사용한다.
 */

import type { LatLng } from "./busPath";
import type { WeatherNow } from "./types";

export type UnderpassKind = "underpass" | "tunnel" | "pedestrian";

export interface UiwangUnderpass {
  id: string;
  name: string;
  shortName: string;
  kind: UnderpassKind;
  kindLabel: string;
  dong: string;
  road: string;
  /** X-Ray 모드 코어 색상 */
  color: string;
  /** X-Ray 모드 외곽 발광 색상 */
  glowColor: string;
  /** 총 연장 (m) */
  lengthM: number;
  /** 통과 높이 제한 (m) */
  clearanceM: number;
  /** 차로/통로 폭 (3D 입·출구 포털 및 지하차도 폭 생성용, m) */
  widthM: number;
  /** 차로 수 또는 보행 안내 */
  lanesLabel: string;
  /** 집중호우 시 저지대 침수 주의 대상 여부 (지하차도·박스형 암거) */
  floodProne: boolean;
  /** 연계 GITS 실시간 CCTV ID (`gits:XXXX`) */
  linkedCctvIds: string[];
  summary: string;
  highlights: string[];
  /** [lat, lng][] 실측 중심선 (시작점=입구1, 끝점=입구2) */
  path: LatLng[];
}

export const UNDERPASS_KIND_META: Record<
  UnderpassKind,
  { label: string; color: string; glow: string }
> = {
  underpass: { label: "지하차도", color: "#06b6d4", glow: "#67e8f9" },
  tunnel: { label: "도로 터널", color: "#38bdf8", glow: "#93c5fd" },
  pedestrian: { label: "보행 지하보도", color: "#10b981", glow: "#6ee7b7" },
};

export const UIWANG_UNDERPASSES: UiwangUnderpass[] = [
  // ── 지하차도 (5) ──
  {
    id: "gocheon-underpass",
    name: "고천지하차도",
    shortName: "고천지하차도",
    kind: "underpass",
    kindLabel: "지하차도",
    dong: "고천동",
    road: "경수대로 (국도 1호선)",
    color: "#06b6d4",
    glowColor: "#67e8f9",
    lengthM: 350,
    clearanceM: 4.5,
    widthM: 18,
    lanesLabel: "왕복 4차로",
    floodProne: true,
    linkedCctvIds: ["gits:6662", "gits:1696"],
    summary:
      "국도 1호선 경수대로 고천사거리 하부를 입체 관통하는 핵심 지하차도입니다. 봉담과천로 의왕IC 방면 진입 시 지하차도 우측 지상 차로를 이용해야 합니다.",
    highlights: ["고천사거리 무신호 통과", "왕복 4차로 박스형", "호우 시 배수 펌프 가동 구간"],
    path: [
      [37.34554, 126.97545],
      [37.34522, 126.97563],
      [37.34469, 126.97598],
      [37.34429, 126.97622],
      [37.34384, 126.97656],
      [37.34283, 126.97734],
    ],
  },
  {
    id: "icd-underpass",
    name: "복합물류지하차도",
    shortName: "복합물류지하차도",
    kind: "underpass",
    kindLabel: "지하차도",
    dong: "이동 · 부곡동",
    road: "의왕ICD · 경부선 하부 연결도로",
    color: "#06b6d4",
    glowColor: "#67e8f9",
    lengthM: 750,
    clearanceM: 4.5,
    widthM: 15,
    lanesLabel: "왕복 4차로",
    floodProne: true,
    linkedCctvIds: ["gits:6661"],
    summary:
      "의왕 내륙컨테이너기지(ICD)와 경부선 철로 하부를 동서로 통과하는 장대 지하차도입니다. 군포 당정동과 의왕 부곡·이동 생활권을 직접 연결합니다.",
    highlights: ["의왕 최장 750m 지하차도", "경부선·화물기지 하부 횡단", "화물·일반차량 공용"],
    path: [
      [37.33101, 126.94503],
      [37.33054, 126.94924],
      [37.33007, 126.95345],
    ],
  },
  {
    id: "obong-underpass",
    name: "오봉지하차도 (창말로)",
    shortName: "오봉지하차도",
    kind: "underpass",
    kindLabel: "지하차도",
    dong: "이동 · 부곡동",
    road: "창말로 (의왕ICD 제1터미널 옆)",
    color: "#06b6d4",
    glowColor: "#67e8f9",
    lengthM: 130,
    clearanceM: 3.5,
    widthM: 11,
    lanesLabel: "왕복 2차로",
    floodProne: true,
    linkedCctvIds: ["gits:6661"],
    summary:
      "부곡IC 입구 교차로와 의왕ICD 제1터미널 인근을 잇는 철도 하부 통로암거형 지하차도입니다. 통과높이 3.5m 제한이 있어 대형 화물차량 진입에 각별한 주의가 필요합니다.",
    highlights: ["높이제한 3.5m 주의", "철도 통로암거 구조", "호우 시 저지대 침수 주의"],
    path: [
      [37.32925, 126.95611],
      [37.32884, 126.95664],
      [37.32842, 126.95717],
    ],
  },
  {
    id: "baegun-underpass",
    name: "백운호수삼거리지하차도",
    shortName: "백운호수지하차도",
    kind: "underpass",
    kindLabel: "지하차도",
    dong: "학의동",
    road: "백운로 (봉담과천로 하부)",
    color: "#06b6d4",
    glowColor: "#67e8f9",
    lengthM: 95,
    clearanceM: 4.5,
    widthM: 16,
    lanesLabel: "왕복 4차로",
    floodProne: true,
    linkedCctvIds: ["gits:6670", "gits:7575"],
    summary:
      "봉담과천로 하부를 통과해 내손·포일 방면과 백운밸리·백운호수·롯데프리미엄아울렛을 직결하는 핵심 지하차도입니다.",
    highlights: ["백운밸리·호수 진입 관문", "봉담과천로 하부 입체교차", "주말 나들이 차량 집중 구간"],
    path: [
      [37.37868, 126.99787],
      [37.37876, 126.99839],
      [37.37883, 126.99891],
    ],
  },
  {
    id: "pyeongchon-underpass",
    name: "평촌지하도로",
    shortName: "평촌지하도로",
    kind: "underpass",
    kindLabel: "지하차도",
    dong: "내손동",
    road: "흥안대로 (인덕원 방면)",
    color: "#06b6d4",
    glowColor: "#67e8f9",
    lengthM: 310,
    clearanceM: 4.5,
    widthM: 20,
    lanesLabel: "왕복 6차로",
    floodProne: true,
    linkedCctvIds: ["gits:537", "gits:6668"],
    summary:
      "내손동·포일동과 평촌·인덕원을 남북으로 잇는 흥안대로 핵심 지하차도입니다. 하부로 동탄인덕원선 복선전철 노선이 교차·병행합니다.",
    highlights: ["흥안대로 남북 간선 축", "왕복 6차로 광폭 지하차도", "인동선 지하철도 인접 구간"],
    path: [
      [37.38539, 126.9726],
      [37.38678, 126.97272],
      [37.38813, 126.97279],
      [37.38884, 126.97299],
    ],
  },

  // ── 도로 터널 (7) ──
  {
    id: "uiwang-tunnel",
    name: "의왕터널",
    shortName: "의왕터널",
    kind: "tunnel",
    kindLabel: "도로 터널",
    dong: "청계동 · 학의동",
    road: "봉담과천로 (지방도 309호선)",
    color: "#38bdf8",
    glowColor: "#93c5fd",
    lengthM: 450,
    clearanceM: 4.8,
    widthM: 24,
    lanesLabel: "왕복 8차로 (쌍굴)",
    floodProne: false,
    linkedCctvIds: ["gits:1685", "gits:1688", "gits:1689", "gits:1690", "gits:1600"],
    summary:
      "봉담과천로 의왕요금소 북측~청계IC 사이 백운산 자락을 관통하는 쌍굴 터널입니다. 입구와 터널 내부 차로별 실시간 CCTV가 촘촘히 설치되어 있습니다.",
    highlights: ["봉담과천로 핵심 병목 구간", "터널 입구·내부 CCTV 9대 연동", "서울↔수원 출퇴근 간선"],
    path: [
      [37.36096, 126.99905],
      [37.36216, 126.99938],
      [37.36334, 126.99962],
      [37.3645, 126.99965],
    ],
  },
  {
    id: "gwacheon-tunnel",
    name: "과천터널 (구·신터널)",
    shortName: "과천터널",
    kind: "tunnel",
    kindLabel: "도로 터널",
    dong: "청계동 · 포일동 북단",
    road: "봉담과천로 (의왕↔과천 경계)",
    color: "#38bdf8",
    glowColor: "#93c5fd",
    lengthM: 520,
    clearanceM: 4.8,
    widthM: 24,
    lanesLabel: "왕복 8차로 (구·신터널)",
    floodProne: false,
    linkedCctvIds: ["gits:1590", "gits:1589", "gits:1587", "gits:1585"],
    summary:
      "의왕시 북단 학의JC에서 과천·사당 방면으로 넘어가는 구·신 병렬 터널입니다. 터널 내 실시간 소통 영상을 즉시 확인할 수 있습니다.",
    highlights: ["의왕↔과천 관문 터널", "구·신터널 내부 CCTV 6대", "사당·강남 방면 직결"],
    path: [
      [37.40182, 127.00094],
      [37.40321, 126.99958],
      [37.40487, 126.99839],
      [37.40674, 126.99684],
    ],
  },
  {
    id: "hagui-tunnel",
    name: "학의터널",
    shortName: "학의터널",
    kind: "tunnel",
    kindLabel: "도로 터널",
    dong: "청계동 · 학의동",
    road: "안양판교로 · 백운밸리 연결도로",
    color: "#38bdf8",
    glowColor: "#93c5fd",
    lengthM: 350,
    clearanceM: 4.5,
    widthM: 18,
    lanesLabel: "왕복 4차로 (쌍굴)",
    floodProne: false,
    linkedCctvIds: ["gits:6669", "gits:7577"],
    summary:
      "백운밸리 남측과 청계동·안양판교로(월판선 청계백운호수역 예정지 인근)를 남북으로 직결하는 쌍굴 터널입니다.",
    highlights: ["백운밸리↔청계동 직결", "월판선 지하철도와 교차 통과", "왕복 4차로 쌍굴"],
    path: [
      [37.38647, 127.01126],
      [37.38746, 127.01132],
      [37.3884, 127.01148],
      [37.3896, 127.01214],
    ],
  },
  {
    id: "cheonggye-tunnel",
    name: "청계터널",
    shortName: "청계터널",
    kind: "tunnel",
    kindLabel: "도로 터널",
    dong: "청계동 동단",
    road: "수도권제1순환고속도로",
    color: "#38bdf8",
    glowColor: "#93c5fd",
    lengthM: 540,
    clearanceM: 4.8,
    widthM: 26,
    lanesLabel: "왕복 8차로",
    floodProne: false,
    linkedCctvIds: ["gits:2374", "gits:92215", "gits:14"],
    summary:
      "청계요금소 동측에서 판교JC 방면으로 청계산 능선을 통과하는 수도권제1순환고속도로 핵심 터널입니다.",
    highlights: ["청계요금소↔판교JC 연결", "터널 CCTV 실시간 연계", "수도권 동남부 순환축"],
    path: [
      [37.39386, 127.03461],
      [37.39428, 127.0372],
      [37.39469, 127.04059],
    ],
  },
  {
    id: "cheonggyesan-tunnel",
    name: "청계산터널 (2·3터널)",
    shortName: "청계산터널",
    kind: "tunnel",
    kindLabel: "도로 터널",
    dong: "청계동 북동부",
    road: "제2경인고속도로 (안양~성남)",
    color: "#38bdf8",
    glowColor: "#93c5fd",
    lengthM: 1650,
    clearanceM: 4.8,
    widthM: 22,
    lanesLabel: "왕복 6차로 (장대터널)",
    floodProne: false,
    linkedCctvIds: ["gits:5466", "gits:5468", "gits:5467", "gits:5465"],
    summary:
      "북청계IC 동측에서 청계산 남사면 깊은 지중을 동서로 관통해 성남 판교 방면으로 이어지는 장대 고속도로 터널군입니다.",
    highlights: ["의왕 최장 산악 장대터널", "북청계IC·2·3터널 CCTV 연계", "안양↔판교·성남 고속 직결"],
    path: [
      [37.3985, 127.00875],
      [37.39832, 127.0115],
      [37.3984, 127.014],
      [37.39882, 127.0181],
      [37.39952, 127.0238],
    ],
  },
  {
    id: "gubongsan-tunnel",
    name: "구봉산터널",
    shortName: "구봉산터널",
    kind: "tunnel",
    kindLabel: "도로 터널",
    dong: "월암동 · 초평동 서단",
    road: "평택파주고속도로 (수원~광명)",
    color: "#38bdf8",
    glowColor: "#93c5fd",
    lengthM: 960,
    clearanceM: 4.8,
    widthM: 22,
    lanesLabel: "왕복 6차로 (쌍굴)",
    floodProne: false,
    linkedCctvIds: ["gits:5176", "gits:5177"],
    summary:
      "의왕 서남단 월암·초평동 구봉산 하부를 관통해 수원 호매실과 군포·광명 방면을 연결하는 고속도로 터널입니다.",
    highlights: ["수원~광명 고속도로 핵심 터널", "광명·수원 방면 양방향 CCTV", "의왕 서남권 광역 교통축"],
    path: [
      [37.30946, 126.93166],
      [37.31365, 126.93048],
      [37.31782, 126.9293],
    ],
  },
  {
    id: "morak-tunnel",
    name: "모락터널",
    shortName: "모락터널",
    kind: "tunnel",
    kindLabel: "도로 터널",
    dong: "오전동",
    road: "모락산 자락 생활도로",
    color: "#38bdf8",
    glowColor: "#93c5fd",
    lengthM: 56,
    clearanceM: 4.2,
    widthM: 10,
    lanesLabel: "왕복 2차로",
    floodProne: false,
    linkedCctvIds: ["gits:6666"],
    summary:
      "오전동 주거지와 모락산 능선 하부를 잇는 생활권 소규모 터널로, 보행·등산로 접근성과 지역 교통을 함께 지원합니다.",
    highlights: ["오전동 모락산 자락 생활 터널", "모락산 등산로 인접", "왕복 2차로"],
    path: [
      [37.3597, 126.97006],
      [37.35991, 126.96998],
      [37.36005, 126.96968],
    ],
  },

  // ── 보행 지하보도 (3) ──
  {
    id: "bugok-rail-ped",
    name: "부곡·철도박물관 지하보도",
    shortName: "부곡철도 지하보도",
    kind: "pedestrian",
    kindLabel: "보행 지하보도",
    dong: "부곡동 · 월암동",
    road: "경부선 철로 하부 보행 통로",
    color: "#10b981",
    glowColor: "#6ee7b7",
    lengthM: 62,
    clearanceM: 2.6,
    widthM: 5,
    lanesLabel: "보행자·자전거 전용",
    floodProne: true,
    linkedCctvIds: ["gits:7578"],
    summary:
      "경부선 선로로 단절된 부곡동·왕송호수 방면과 월암동·철도박물관 방면을 안전하게 연결하는 보행 지하보도입니다.",
    highlights: ["경부선 하부 안전 보행 횡단", "철도박물관·왕송호수 연결", "차량 진입 금지"],
    path: [
      [37.31363, 126.9493],
      [37.31393, 126.94988],
    ],
  },
  {
    id: "wolam-krri-ped",
    name: "월암·철도기술원 지하보도",
    shortName: "철도기술원 지하보도",
    kind: "pedestrian",
    kindLabel: "보행 지하보도",
    dong: "월암동",
    road: "철도박물관로 하부 보행 통로",
    color: "#10b981",
    glowColor: "#6ee7b7",
    lengthM: 50,
    clearanceM: 2.5,
    widthM: 4.5,
    lanesLabel: "보행자 전용",
    floodProne: true,
    linkedCctvIds: ["gits:7578"],
    summary:
      "한국철도기술연구원 및 월암지구 일대 간선도로 하부를 안전하게 건널 수 있는 보행 지하통로입니다.",
    highlights: ["철도기술원삼거리 인접", "보행 안전 지하 횡단", "월암 공공주택지구 생활권"],
    path: [
      [37.31486, 126.95753],
      [37.31477, 126.95807],
    ],
  },
  {
    id: "naeson-hagui-ped",
    name: "내손·학의천 지하보도",
    shortName: "학의천 지하보도",
    kind: "pedestrian",
    kindLabel: "보행 지하보도",
    dong: "내손동 · 포일동",
    road: "수도권제1순환고속도로 하부 보행 통로",
    color: "#10b981",
    glowColor: "#6ee7b7",
    lengthM: 51,
    clearanceM: 2.6,
    widthM: 5,
    lanesLabel: "보행·산책로 연결",
    floodProne: true,
    linkedCctvIds: ["gits:537"],
    summary:
      "수도권제1순환고속도로 하부를 통과해 내손동 주거단지와 학의천 산책로·포일 생활권을 이어주는 보행 지하보도입니다.",
    highlights: ["학의천 산책로 직결", "고속도로 하부 안전 통로", "강우 시 하천 인접 주의"],
    path: [
      [37.38224, 126.98627],
      [37.38264, 126.98598],
    ],
  },
];

export const UIWANG_UNDERPASS_MAP: Record<string, UiwangUnderpass> = Object.fromEntries(
  UIWANG_UNDERPASSES.map((u) => [u.id, u]),
);

export function getUiwangUnderpassById(id: string): UiwangUnderpass | undefined {
  return UIWANG_UNDERPASS_MAP[id];
}

export const UNDERPASS_COUNTS = {
  total: UIWANG_UNDERPASSES.length,
  underpass: UIWANG_UNDERPASSES.filter((u) => u.kind === "underpass").length,
  tunnel: UIWANG_UNDERPASSES.filter((u) => u.kind === "tunnel").length,
  pedestrian: UIWANG_UNDERPASSES.filter((u) => u.kind === "pedestrian").length,
};

/** 실시간 기상 기준 지하차도 침수 주의 단계 판정 */
export type UnderpassFloodLevel = "normal" | "wet" | "caution";

export function getUnderpassFloodStatus(weather: WeatherNow | null | undefined): {
  level: UnderpassFloodLevel;
  label: string;
  detail: string;
} {
  if (!weather) {
    return { level: "normal", label: "정상", detail: "실시간 기상 대기 중" };
  }
  const rain = weather.rain1h ?? 0;
  const precip = weather.precipitation ?? "";
  const isRaining = rain > 0 || /비|소나기|빗방울|진눈깨비/.test(precip);
  if (rain >= 10) {
    return {
      level: "caution",
      label: "침수 주의",
      detail: `시간당 ${rain.toFixed(1)}mm 강우 · 저지대 지하차도 통제·우회 확인`,
    };
  }
  if (isRaining) {
    return {
      level: "wet",
      label: "우천 주의",
      detail:
        rain > 0
          ? `시간당 ${rain.toFixed(1)}mm 강수 · 노면 미끄럼·배수 주의`
          : `${precip} · 지하차도 진입 시 감속 권장`,
    };
  }
  return { level: "normal", label: "양호", detail: "강수 없음 · 통행 정상" };
}

/** 중심선 중점 좌표 반환 */
export function getUnderpassCenter(u: UiwangUnderpass): { lat: number; lng: number } {
  const mid = u.path[Math.floor(u.path.length / 2)];
  return { lat: mid[0], lng: mid[1] };
}

/** 미터 단위 오프셋으로 [lng, lat] 생성 */
function offsetLngLat(
  lat: number,
  lng: number,
  eastM: number,
  northM: number,
): [number, number] {
  const mPerDegLat = 111_320;
  const mPerDegLng = 111_320 * Math.cos((lat * Math.PI) / 180);
  return [lng + eastM / mPerDegLng, lat + northM / mPerDegLat];
}

/** 로컬 평면 직사각형 폴리곤 생성 (중심 lat/lng, 진행 방향 단위벡터 ux/uy, 길이 lenM, 폭 widM) */
function makeOrientedRect(
  lat: number,
  lng: number,
  ux: number,
  uy: number,
  forwardOffsetM: number,
  sideOffsetM: number,
  lenM: number,
  widM: number,
): [number, number][] {
  // 우측 직교 벡터 (rx, ry) = (uy, -ux)
  const rx = uy;
  const ry = -ux;
  const hl = lenM / 2;
  const hw = widM / 2;
  const corners: [number, number][] = [
    [forwardOffsetM - hl, sideOffsetM - hw],
    [forwardOffsetM + hl, sideOffsetM - hw],
    [forwardOffsetM + hl, sideOffsetM + hw],
    [forwardOffsetM - hl, sideOffsetM + hw],
  ];
  const ring = corners.map(([f, s]) =>
    offsetLngLat(lat, lng, ux * f + rx * s, uy * f + ry * s),
  );
  ring.push(ring[0]);
  return ring;
}

/**
 * 지하차도·터널·지하보도 중심선 GeoJSON 생성.
 */
export function buildUnderpassLinesGeoJSON(
  selectedId: string | null | undefined,
  floodLevel: UnderpassFloodLevel = "normal",
): GeoJSON.FeatureCollection {
  const floodAlert = floodLevel === "caution" || floodLevel === "wet";
  return {
    type: "FeatureCollection",
    features: UIWANG_UNDERPASSES.map((u) => {
      const warn = floodAlert && u.floodProne;
      return {
        type: "Feature",
        geometry: {
          type: "LineString",
          coordinates: u.path.map(([lat, lng]) => [lng, lat]),
        },
        properties: {
          id: u.id,
          name: u.name,
          shortName: u.shortName,
          kind: u.kind,
          color: warn && floodLevel === "caution" ? "#f59e0b" : u.color,
          glowColor: warn && floodLevel === "caution" ? "#fde047" : u.glowColor,
          widthM: u.widthM,
          floodWarn: warn ? 1 : 0,
          selected: selectedId === u.id ? 1 : 0,
        },
      };
    }),
  };
}

/**
 * 모든 지하차도·터널·지하보도 양 끝 입·출구 3D 포털 구조물(상부 콘크리트 아치/헤드월 + 좌·우 날개벽 + 어두운 진입부) GeoJSON.
 *
 * 각 엔드포인트의 실제 도로 방위각에 수직 정렬되어 3D 지도에서 입·출구가 건축적으로 또렷하게 드러난다.
 */
export function buildUnderpassPortals3DGeoJSON(
  selectedId: string | null | undefined,
  xrayMode: boolean,
): {
  structures: GeoJSON.FeatureCollection;
  throats: GeoJSON.FeatureCollection;
} {
  const structureFeatures: GeoJSON.Feature[] = [];
  const throatFeatures: GeoJSON.Feature[] = [];

  for (const u of UIWANG_UNDERPASSES) {
    if (u.path.length < 2) continue;
    const isSel = selectedId === u.id;
    const isPed = u.kind === "pedestrian";
    const roadW = u.widthM;
    const pillarW = isPed ? 1.4 : 2.4;
    const beamDepth = isPed ? 2.6 : 4.2;
    const clearH = isPed ? 2.9 : 4.4;
    const roofH = isPed ? 4.3 : 6.4;

    const beamColor = isSel
      ? u.color
      : xrayMode
        ? u.color
        : isPed
          ? "#334155"
          : "#475569";
    const pillarColor = isSel
      ? u.glowColor
      : xrayMode
        ? u.glowColor
        : "#64748b";

    // 양 끝 2개 입·출구 생성 (idx=0은 진입 방향 안쪽, idx=last는 반대 방향 안쪽)
    const endpoints: { p: LatLng; inward: LatLng }[] = [
      { p: u.path[0], inward: u.path[1] },
      { p: u.path[u.path.length - 1], inward: u.path[u.path.length - 2] },
    ];

    for (const { p, inward } of endpoints) {
      const mPerDegLat = 111_320;
      const mPerDegLng = 111_320 * Math.cos((p[0] * Math.PI) / 180);
      const dx = (inward[1] - p[1]) * mPerDegLng;
      const dy = (inward[0] - p[0]) * mPerDegLat;
      const len = Math.hypot(dx, dy);
      if (len < 0.5) continue;
      // ux, uy: 터널 안쪽으로 향하는 단위벡터
      const ux = dx / len;
      const uy = dy / len;

      // 1) 상부 포털 헤드월(보) — 도로 위를 가로지르는 콘크리트 입구 프레임
      structureFeatures.push({
        type: "Feature",
        geometry: {
          type: "Polygon",
          coordinates: [
            makeOrientedRect(p[0], p[1], ux, uy, beamDepth * 0.35, 0, beamDepth, roadW + pillarW * 2),
          ],
        },
        properties: {
          id: u.id,
          kind: u.kind,
          part: "beam",
          base: clearH,
          height: roofH,
          color: beamColor,
          selected: isSel ? 1 : 0,
        },
      });

      // 2) 좌·우 포털 날개벽(기둥)
      for (const side of [-1, 1]) {
        structureFeatures.push({
          type: "Feature",
          geometry: {
            type: "Polygon",
            coordinates: [
              makeOrientedRect(
                p[0],
                p[1],
                ux,
                uy,
                beamDepth * 0.2,
                side * (roadW / 2 + pillarW / 2),
                beamDepth * 1.4,
                pillarW,
              ),
            ],
          },
          properties: {
            id: u.id,
            kind: u.kind,
            part: "pillar",
            base: 0,
            height: roofH - 0.2,
            color: pillarColor,
            selected: isSel ? 1 : 0,
          },
        });
      }

      // 3) 지면 어두운 진입부(터널 입구 음영 슬롯)
      throatFeatures.push({
        type: "Feature",
        geometry: {
          type: "Polygon",
          coordinates: [
            makeOrientedRect(p[0], p[1], ux, uy, isPed ? 4 : 7, 0, isPed ? 10 : 16, roadW * 0.92),
          ],
        },
        properties: {
          id: u.id,
          kind: u.kind,
          color: xrayMode ? u.color : "#0f172a",
        },
      });
    }
  }

  return {
    structures: { type: "FeatureCollection", features: structureFeatures },
    throats: { type: "FeatureCollection", features: throatFeatures },
  };
}

/**
 * 지하차도·터널·지하보도 중앙 앵커·라벨 GeoJSON.
 */
export function buildUnderpassAnchorsGeoJSON(
  selectedId: string | null | undefined,
  floodLevel: UnderpassFloodLevel = "normal",
): GeoJSON.FeatureCollection {
  const showFloodTag = floodLevel === "caution";
  return {
    type: "FeatureCollection",
    features: UIWANG_UNDERPASSES.map((u) => {
      const c = getUnderpassCenter(u);
      const warn = showFloodTag && u.floodProne;
      const badge = warn ? `${u.shortName} · 침수주의` : u.shortName;
      return {
        type: "Feature",
        geometry: { type: "Point", coordinates: [c.lng, c.lat] },
        properties: {
          id: u.id,
          name: badge,
          kind: u.kind,
          kindLabel: u.kindLabel,
          color: warn ? "#f59e0b" : u.color,
          cctvCount: u.linkedCctvIds.length,
          selected: selectedId === u.id ? 1 : 0,
        },
      };
    }),
  };
}

/**
 * 실시간 3D 버스가 지하차도·도로 터널 구간을 통과 중인지 판정한다.
 * (터널·지하차도 내부 주행 시 3D 버스를 반투명하게 표현해 지하 통과감을 높인다)
 */
const ROAD_UNDERPASS_BOXES = UIWANG_UNDERPASSES.filter((u) => u.kind !== "pedestrian").map((u) => {
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  for (const [lat, lng] of u.path) {
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
  }
  const pad = 0.00035;
  return {
    path: u.path,
    thresholdM: u.widthM * 0.7 + 10,
    minLat: minLat - pad,
    maxLat: maxLat + pad,
    minLng: minLng - pad,
    maxLng: maxLng + pad,
  };
});

export function isPointInRoadUnderpass(lat: number, lng: number): boolean {
  const mPerDegLat = 111_320;
  const mPerDegLng = 111_320 * Math.cos((lat * Math.PI) / 180);

  for (const box of ROAD_UNDERPASS_BOXES) {
    if (lat < box.minLat || lat > box.maxLat || lng < box.minLng || lng > box.maxLng) continue;
    for (let i = 1; i < box.path.length; i++) {
      const [aLat, aLng] = box.path[i - 1];
      const [bLat, bLng] = box.path[i];
      const ax = (aLng - lng) * mPerDegLng;
      const ay = (aLat - lat) * mPerDegLat;
      const bx = (bLng - lng) * mPerDegLng;
      const by = (bLat - lat) * mPerDegLat;
      const vx = bx - ax;
      const vy = by - ay;
      const lenSq = vx * vx + vy * vy;
      const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, -(ax * vx + ay * vy) / lenSq)) : 0;
      const px = ax + t * vx;
      const py = ay + t * vy;
      if (px * px + py * py <= box.thresholdM * box.thresholdM) return true;
    }
  }
  return false;
}
