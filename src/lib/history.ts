/**
 * 의왕의 시간 — 인구·고령화·산업 변화와 행정 연혁.
 *
 * 인구 이력은 scripts/fetch-history.mjs 가 행정안전부 원자료에서 굳힌
 * uiwang-history-data.ts 를 쓴다. 여기 손으로 적은 수치(산업·연혁)는
 * 출처를 함께 적고, 확인되지 않은 숫자는 넣지 않는다.
 */
import {
  CITY_HISTORY_KEY,
  HISTORY_FETCHED_AT,
  HISTORY_YEARS,
  POPULATION_HISTORY,
  type RegionHistory,
} from "./uiwang-history-data";

export { HISTORY_YEARS, HISTORY_FETCHED_AT, POPULATION_HISTORY, type RegionHistory };

export const CITY_HISTORY: RegionHistory = POPULATION_HISTORY[CITY_HISTORY_KEY];

export const POP_HISTORY_SOURCE =
  "행정안전부 주민등록 인구통계 (매년 12월 말, 외국인 제외)";

/** 비율(%) — 소수 첫째 자리 */
export function share(part: number, whole: number): number {
  return whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0;
}

/** 시작 대비 증감률(%) */
export function changePct(from: number, to: number): number {
  return from > 0 ? Math.round(((to - from) / from) * 1000) / 10 : 0;
}

/**
 * 사업체·종사자 수 (의왕시, 매년 말 기준).
 *
 * 출처: 안산시 통계 「경기도 시군별 통계 — 사업체」 표의 의왕시 행
 *   https://www.ansan.go.kr/stat/common/cntnts/selectContents.do?cntnts_id=C0001017
 * 2020년부터 사업체조사가 행정자료를 쓰는 등록 기반 조사로 바뀌어,
 * 2019년과 2020년 사이 급증은 실제 변화가 아니라 조사 방식 차이다.
 * 화면에 그 경계를 반드시 함께 표시한다.
 */
export const INDUSTRY_HISTORY = {
  years: [2019, 2020, 2021, 2022, 2023],
  establishments: [9_204, 13_244, 13_761, 13_983, 14_240],
  workers: [55_075, 57_485, 61_890, 61_545, 63_289],
  /** 이 연도부터 조사 방식이 다르다 */
  methodBreakYear: 2020,
  source: "안산시 통계 「경기도 시군별 통계 — 사업체」",
  sourceUrl:
    "https://www.ansan.go.kr/stat/common/cntnts/selectContents.do?cntnts_id=C0001017",
} as const;

export interface TimelineEvent {
  /** 표시용 시점 (연도 또는 연·월·일) */
  when: string;
  title: string;
  detail?: string;
}

/**
 * 행정 연혁.
 * 출처: 한국민족문화대백과사전 「의왕시」 (한국학중앙연구원, 2024-07-16 수정본)
 *   https://encykorea.aks.ac.kr/Article/E0043340
 */
export const TIMELINE: TimelineEvent[] = [
  {
    when: "1914",
    title: "수원군 의왕면 출범",
    detail: "행정구역 개편으로 광주군 의곡면·왕륜면이 합쳐짐",
  },
  { when: "1936", title: "일왕면으로 이름 바뀜", detail: "수원군 일왕면" },
  { when: "1949", title: "화성군에 편입" },
  {
    when: "1963",
    title: "시흥군 의왕면",
    detail: "일왕면 9개 리가 의왕면이 되어 시흥군에 편입",
  },
  { when: "1980.12.1", title: "의왕읍 승격" },
  {
    when: "1983",
    title: "월암·초평 편입, 동부출장소 신설",
    detail: "2월 15일 화성군 월암리·초평리 편입, 3월 1일 동부출장소 신설",
  },
  {
    when: "1989.1.1",
    title: "의왕시 승격",
    detail: "늘어난 인구와 행정 수요로 시흥군에서 분리",
  },
  {
    when: "1994",
    title: "시 경계 조정",
    detail: "안양시 동안구 평촌동 일부·군포시 당정동 일부 편입",
  },
  { when: "2007", title: "한자 이름 변경", detail: "儀旺市 → 義王市" },
];

export const TIMELINE_SOURCE = "한국민족문화대백과사전 「의왕시」";
export const TIMELINE_SOURCE_URL = "https://encykorea.aks.ac.kr/Article/E0043340";
