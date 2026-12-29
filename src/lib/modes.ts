import type { CategoryKey } from "./uiwang";

/**
 * 목적별 모드.
 *
 * 시민은 "전부" 가 아니라 "지금 필요한 것" 을 찾으러 온다. 목적을 고르면
 * 지도 레이어와 시트 내용이 함께 정해진다.
 *
 * 예전에는 지도 위 모드 넷과, 요약줄에서 여는 탭 창(뉴스·날씨·미세먼지·
 * 사고·진료·쓰레기·인구), 동 고르기 메뉴가 따로 있었다. 들어가는 길이
 * 여러 갈래라 어디에 무엇이 있는지 외워야 했다. 지금은 하단 메뉴 한 줄이
 * 전부다. 아무것도 고르지 않은 상태가 '둘러보기' 다.
 */

/**
 * 하단 메뉴 하나하나가 곧 모드다. 메뉴는 한 단계뿐이다 — 누르면 바로 내용이
 * 나오고, 그 안에 또 고를 탭이나 하위 메뉴를 두지 않는다.
 */
export type ModeId =
  | "weather"
  | "medical"
  | "transit"
  | "food"
  | "life"
  | "waste"
  | "dong"
  | "news";

/** 시트에 띄울 내용 */
export type CardId =
  | "settler"
  | "emergency"
  | "industry"
  | "compare"
  | "weather"
  | "air"
  | "shelter"
  | "medical"
  | "subway"
  | "traffic"
  | "cctv"
  | "transit"
  | "ev"
  | "currency"
  | "libraries"
  | "waste"
  | "population"
  | "history"
  | "notices"
  | "news";

export interface MapLayers {
  places: boolean;
  bus: boolean;
  incidents: boolean;
  traffic: boolean;
  /** 도로 CCTV — 모두 고속도로 위라 교통 모드에서만 의미가 있다 */
  cctv: boolean;
}

export interface ModeDef {
  id: ModeId;
  label: string;
  /** 메뉴 그림. 글자를 못 읽어도 알아볼 수 있어야 한다 */
  icon: string;
  /** 메뉴 칸 바탕색 — 메뉴마다 다르게 해 위치로도 기억되게 한다 */
  tint: string;
  /** 시트 상단 한 줄 설명 */
  hint: string;
  categories: CategoryKey[];
  /**
   * categories 를 목록으로도 보일지. 기본은 보인다.
   * 우리 동네처럼 지도에 점만 찍고 내용은 통계로 보여줄 때 끈다.
   */
  list?: boolean;
  layers: MapLayers;
  cards: CardId[];
}

const NO_LAYERS: MapLayers = {
  places: false,
  bus: false,
  incidents: false,
  traffic: false,
  cctv: false,
};

export const MODES: ModeDef[] = [
  {
    id: "weather",
    label: "날씨·공기",
    icon: "☀️",
    tint: "#e6f4fe",
    hint: "지금 날씨 · 공기 · 무더위·한파 쉼터",
    categories: [],
    layers: NO_LAYERS,
    cards: ["air", "weather", "shelter"],
  },
  {
    id: "medical",
    label: "응급·의료",
    icon: "🏥",
    tint: "#fee9ee",
    hint: "응급실 병상 · 심야·휴일·소아 병원·약국 · AED",
    categories: ["HP8", "PM9", "AED"],
    layers: { ...NO_LAYERS, places: true },
    cards: ["emergency", "medical"],
  },
  {
    id: "transit",
    label: "교통·1호선",
    icon: "🚌",
    tint: "#dff1fd",
    hint: "1호선 의왕역 · 버스 도착 · 공영주차 · 전기차 충전",
    categories: ["SW8", "PKG"],
    layers: { places: true, bus: true, incidents: true, traffic: true, cctv: true },
    cards: ["subway", "transit", "traffic", "ev", "cctv"],
  },
  {
    id: "food",
    label: "맛집",
    icon: "🍜",
    tint: "#fef1e6",
    hint: "음식점 · 카페 · 의왕사랑상품권 가맹점",
    categories: ["FD6", "CE7"],
    layers: { ...NO_LAYERS, places: true },
    cards: ["currency"],
  },
  {
    id: "life",
    label: "생활·전입",
    icon: "📢",
    tint: "#e2f5f1",
    hint: "전입·무인민원 · 장난감도서관 · 시정공지 · 도서관 · 상품권",
    categories: [],
    layers: NO_LAYERS,
    cards: ["settler", "notices", "libraries", "waste", "currency"],
  },
  {
    id: "waste",
    label: "쓰레기",
    icon: "♻️",
    tint: "#e0f6f3",
    hint: "버리는 날과 버리는 법",
    categories: [],
    layers: NO_LAYERS,
    cards: ["waste"],
  },
  {
    id: "dong",
    label: "의왕 정보",
    icon: "🏘️",
    tint: "#e5effc",
    hint: "인구 · 연도별 변화 · 6개 행정동 현황 · 산업",
    categories: ["MFG"],
    list: false,
    layers: NO_LAYERS,
    cards: ["population", "history", "compare", "industry"],
  },
  {
    id: "news",
    label: "뉴스",
    icon: "📰",
    tint: "#eaf2fb",
    hint: "의왕시 실시간 지역 뉴스",
    categories: [],
    layers: NO_LAYERS,
    cards: ["news"],
  },
];

export const MODE_MAP = Object.fromEntries(MODES.map((m) => [m.id, m])) as Record<
  ModeId,
  ModeDef
>;

export function isModeId(v: string | null): v is ModeId {
  return v !== null && v in MODE_MAP;
}
