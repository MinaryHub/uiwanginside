import type { CategoryKey } from "./uiwang";
import type { WeatherAlert } from "./alerts";

export interface Place {
  id: string;
  name: string;
  category: CategoryKey;
  categoryName: string;
  phone: string;
  address: string;
  roadAddress: string;
  lat: number;
  lng: number;
  distance: number | null;
  url: string;
}

/** 모두 실제 데이터 출처다. 샘플/가짜 데이터는 표시하지 않는다. */
export type PlaceSource = "kakao" | "osm" | "public";

export interface PlacesPayload {
  places: Place[];
  source: PlaceSource;
  /**
   * 화면 안에 실제로 존재하는 곳의 수.
   * places 보다 클 수 있다 — 카카오가 한 번에 주는 양에 한도가 있어서다.
   * 얼마나 덜 보여주고 있는지 사용자에게 알리는 데 쓴다.
   */
  total?: number;
}

export interface SearchPayload {
  places: Place[];
}

export interface BusRoutePayload {
  /** 노선별 연속 도로 구간 목록 (경계 밖 우회로 인한 직선 점프 없이 구간별로 분리) */
  paths: Record<string, [number, number][][]>;
}

export interface WeatherNow {
  temp: number | null;
  humidity: number | null;
  rain1h: number | null;
  /** 1시간 신적설 (cm, 기상청 SNO 해석) */
  snow1h?: number | null;
  windSpeed: number | null;
  /** 풍향 (기상청 VEC, 0~360°, 바람이 불어오는 방위) */
  windDir?: number | null;
  /** 강수형태 코드 해석 */
  precipitation: string;
  sky: string;
  observedAt: string;
}

export interface WeatherForecastItem {
  time: string;
  temp: number | null;
  humidity?: number | null;
  sky: string;
  precipitation: string;
  /** 1시간 신적설 예보 (cm) */
  snow1h?: number | null;
  pop: number | null;
}

export interface WeatherPayload {
  now: WeatherNow | null;
  forecast: WeatherForecastItem[];
  /** 지금 의왕에 발효 중인 기상특보 */
  alerts: WeatherAlert[];
  source: "kma";
  updatedAt: string;
}

export type { WeatherAlert };

export interface NewsItem {
  title: string;
  link: string;
  description: string;
  publishedAt: string;
  source: string;
}

export interface NewsPayload {
  items: NewsItem[];
  source: "naver" | "google-rss";
  updatedAt: string;
}

export type IncidentKind = "accident" | "construction" | "closure" | "weather" | "etc";

export interface Incident {
  id: string;
  kind: IncidentKind;
  type: string;
  message: string;
  road: string;
  lat: number | null;
  lng: number | null;
  startedAt: string;
}

export interface TrafficLink {
  id: string;
  name: string;
  speed: number;
  /** 원활 / 서행 / 정체 */
  level: "smooth" | "slow" | "congested";
  lat: number | null;
  lng: number | null;
}

/**
 * 격자 칸 하나에서 잰 도로별 속도.
 * 좌표가 없는 ITS 소통정보를 지도에 올리기 위한 최소 단위다 —
 * "이 도로의 이 칸 언저리가 이 속도" 까지가 알 수 있는 전부다.
 */
export interface RoadSpeed {
  road: string;
  tile: number;
  /** 통행시간으로 가중한 공간평균속도 (km/h) */
  speed: number;
  /** 이 칸에서 집계에 쓰인 링크 수 */
  links: number;
}

export interface TrafficPayload {
  incidents: Incident[];
  links: TrafficLink[];
  /** 지도에 그릴 구간별 속도 */
  speeds: RoadSpeed[];
  source: "its" | "gits";
  updatedAt: string;
}

/** OSM 에서 가져온 도로 한 조각의 형상 */
export interface RoadWay {
  name: string;
  /** 도시고속·고속도로 — 소통상태 기준이 다르다 */
  expressway: boolean;
  path: [number, number][];
}

export interface RoadsPayload {
  roads: RoadWay[];
  updatedAt: string;
}

export interface BusArrival {
  routeId: string;
  routeName: string;
  /** 종점 방향 — 같은 노선의 상·하행을 구분해준다 */
  destName: string;
  /** 초 단위 예정 시간 */
  predictSec: number | null;
  predictSec2: number | null;
  remainSeats: number | null;
  /** 혼잡도 0=정보없음 1=여유 2=보통 3=혼잡 4=매우혼잡 */
  crowded: number | null;
  /** 남은 정류소 수 */
  stationsLeft: number | null;
  plateNo: string;
  lowPlate: boolean;
}

export interface BusStop {
  /** 정류소 번호(ARS) — 표지판에 적힌 숫자 */
  stationId: string;
  mobileNo: string;
  name: string;
  lat: number;
  lng: number;
  distance: number | null;
  arrivals?: BusArrival[];
  /** 이 정류소를 경유하는 노선 번호 목록 (도착정보 지연 시에도 경유 노선 표시) */
  routes?: string[];
}

export interface TransitPayload {
  stops: BusStop[];
  /** gbis = 실시간 도착정보 · osm = 위치만 (도착시간 없음) */
  source: "gbis" | "osm";
  updatedAt: string;
}

export interface BusPosition {
  vehicleNo: string;
  /** 현재(또는 직전) 정류소 */
  nodeName: string;
  nodeOrder: number | null;
  lat: number;
  lng: number;
  /** 정류소 순번 기반 주행 방위각 (도, 0=북·시계방향) */
  heading?: number | null;
  /** GBIS 차량 상태 코드 (0=통과, 1=정류소 도착, 2=정류소 출발·운행중) */
  stateCd?: number | null;
  /** 다음 정류소 좌표 (실시간 전방 보정 상한 계산용) */
  nextLat?: number | null;
  nextLng?: number | null;
  /** 현재 정류소 → 다음 정류소 간격 (m) */
  stopGapM?: number | null;
  /** 혼잡도 1=여유 2=보통 3=혼잡 4=매우혼잡. GBIS 만 제공 */
  crowded?: number | null;
  remainSeats?: number | null;
  lowPlate?: boolean;
}

export interface BusPositionsPayload {
  routeId: string;
  routeName: string;
  /** 노선 분류: 시내·마을·광역/직행·공항 */
  category?: "city" | "village" | "express" | "airport";
  positions: BusPosition[];
  /** 조회에 쓴 도시 (노선 소속). GBIS 경로에서는 비어 있다 */
  cityName: string;
  /** 위치를 어디서 얻었는지 */
  source: "gbis" | "tago";
  /** 운행 중이지만 좌표를 못 구한 대수 (수도권 밖 구간) */
  unresolved: number;
  /** 상류 API 에서 실제 관측·수신한 시각 (Unix ms — 실시간 위치 지연 보정용) */
  observedAt?: number;
  updatedAt: string;
}

/** 여러 노선의 실시간 위치를 한 번에 */
export interface BusFleetPayload {
  routes: BusPositionsPayload[];
  /** 스캔 대상 의왕 전체 노선 수 */
  totalRoutes?: number;
  /** 의왕 경계 내부 실시간 운행 버스 총 대수 */
  totalBuses?: number;
  /** 스냅샷 실제 관측 시각 (Unix ms) */
  observedAt?: number;
  updatedAt: string;
}

export type AirGrade = "좋음" | "보통" | "나쁨" | "매우나쁨";

export interface AirStation {
  name: string;
  pm10: number | null;
  pm25: number | null;
  o3: number | null;
  no2: number | null;
  pm10Grade: AirGrade | null;
  pm25Grade: AirGrade | null;
  /** 통합대기환경지수 */
  khai: number | null;
  khaiGrade: AirGrade | null;
  measuredAt: string;
}

/** 에어코리아 대기질 예보 — 경기남부 권역 (의왕이 속한 권역) */
export interface AirForecast {
  /** YYYY-MM-DD */
  date: string;
  pm10: AirGrade | null;
  pm25: AirGrade | null;
}

export interface AirPayload {
  /** 오늘·내일 예보. 예보 조회가 실패하면 비어 있다 — 측정값은 그대로 나온다 */
  forecast?: AirForecast[];
  /** 예보 발표 시각 ("2026-11-17 17시 발표") */
  forecastAt?: string;
  stations: AirStation[];
  source: "airkorea";
  updatedAt: string;
}

export interface DayHours {
  start: string;
  close: string;
}

export interface MedicalPlace {
  id: string;
  kind: "hospital" | "pharmacy";
  name: string;
  address: string;
  phone: string;
  lat: number | null;
  lng: number | null;
  category: string;
  /** 진료과목·비고 안내 (소아청소년과 등 과목 필터링용) */
  subjects?: string;
  /** 오늘 진료 시작/종료 (HH:MM). 정보 없으면 빈 문자열 */
  todayStart: string;
  todayClose: string;
  /** 요일별 진료시간 (1=월 … 7=일, 8=공휴일) */
  weeklyHours?: Record<number, DayHours>;
  /** 지금 진료 중인지. 시간 정보가 없으면 null */
  openNow: boolean | null;
}

export interface MedicalPayload {
  places: MedicalPlace[];
  /** 1=월 … 7=일 */
  day: number;
  source: "nmc";
  updatedAt: string;
}

export interface AptTradeRecord {
  aptName: string;
  dong: string;
  jibun: string;
  areaM2: number;
  floor: number;
  priceManwon: number;
  priceLabel: string;
  dealDate: string;
  buildYear: number | null;
}

export interface AptTradePayload {
  matchedAptName: string | null;
  trades: AptTradeRecord[];
  configured: boolean;
  subscribed: boolean;
  updatedAt: string;
}

/** 응급실 한 곳 — 국립중앙의료원 응급의료정보 조회서비스 */
export interface EmergencyRoom {
  id: string;
  name: string;
  /** 권역응급의료센터·지역응급의료센터·지역응급의료기관 등 */
  level: string;
  address: string;
  /** 응급실 직통 번호. 없으면 대표 번호 */
  phone: string;
  lat: number;
  lng: number;
  /** 의왕시청에서 직선거리 (m) */
  distance: number;
  /**
   * 응급실 일반 가용병상. 0 이하이면 포화다 (음수는 대기 환자 수만큼 넘친 것).
   * null 은 기관이 실시간 값을 보내지 않은 경우다.
   */
  beds: number | null;
  /** 응급실 기준 병상 수 */
  totalBeds: number | null;
  ct: boolean | null;
  mri: boolean | null;
  ventilator: boolean | null;
  /** 기관이 값을 갱신한 시각 (ISO). 오래됐으면 화면에 그대로 알린다 */
  reportedAt: string | null;
}

export interface EmergencyPayload {
  rooms: EmergencyRoom[];
  source: "nmc";
  updatedAt: string;
}

/** 등록 공장 1건 — 좌표는 지오코딩 전에는 null 일 수 있다 */
export interface FactoryItem {
  name: string;
  industry: string;
  employees: number | null;
  product: string;
  address: string;
  dong: string;
  lat: number | null;
  lng: number | null;
}

export interface FactoriesPayload {
  asOf: string | null;
  factories: FactoryItem[];
  source: "odcloud" | "snapshot";
  updatedAt: string;
}

/** 전기차 충전소 1개소 (충전기들을 statId 기준으로 집계) */
export interface EvStation {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  dong: string;
  operator: string;
  useTime: string;
  parkingFree: boolean | null;
  /** 외부인 이용 제한 여부 */
  limitYn: boolean;
  limitDetail: string;
  /** 현재 충전 가능(대기) 기기 수 */
  available: number;
  /** 현재 충전 중인 기기 수 */
  charging: number;
  /** 전체 기기 수 */
  total: number;
  fastCount: number;
  slowCount: number;
  maxOutputKw: number | null;
}

export interface EvChargersPayload {
  stations: EvStation[];
  source: "keco";
  updatedAt: string;
}

export type ShelterKind = "heat" | "cold" | "quake";

export interface ShelterItem {
  id: string;
  kind: ShelterKind;
  name: string;
  facilityType: string;
  address: string;
  lat: number;
  lng: number;
  dong: string;
  capacity: number | null;
  useHours: string;
  coolingInfo: string;
}

export interface SheltersPayload {
  shelters: ShelterItem[];
  source: "safetydata" | "mois";
  updatedAt: string;
}

export interface LibraryItem {
  id: string;
  name: string;
  kind: string;
  address: string;
  phone: string;
  lat: number | null;
  lng: number | null;
  dong: string;
  seats: number | null;
  books: number | null;
  weekdayHours: string;
  weekendHours: string;
  closedDays: string;
  homepage: string;
}

export interface LibrariesPayload {
  libraries: LibraryItem[];
  source: "gg" | "odcloud";
  updatedAt: string;
}

export type CityNoticeKind = "event" | "notice" | "recruit";

export interface CityNoticeItem {
  id: string;
  kind: CityNoticeKind;
  title: string;
  summary: string;
  period: string;
  place: string;
  fee: string;
  source: string;
  publishedAt: string;
  url: string;
}

export interface NoticesPayload {
  items: CityNoticeItem[];
  source: "gg+naver" | "gg" | "naver";
  updatedAt: string;
}

/** 의왕역(1호선) 실시간 열차 도착 1건 */
export interface SubwayArrival {
  id: string;
  /** 실제 열차 번호 (예: "0654", realtimePosition 과 매칭용) */
  trainNo?: string;
  /** "up"=상행(서울/구로/광운대 방면), "down"=하행(수원/천안/신창 방면) */
  direction: "up" | "down";
  /** 예: "광운대행 - 당정방면" */
  trainLineNm: string;
  /** 예: "전역 도착", "3분 후 (군포)" */
  arvlMsg: string;
  /** 도착 예정 초 (0 이면 곧 도착/진입) */
  etaSec: number | null;
  /** 서울 열린데이터광장 도착/운행 상태 코드 (0:진입, 1:도착, 2:출발, 3:전역출발, 4:전역진입, 5:전역도착, 99:운행중) */
  statusCode?: number | null;
  /** 현재 열차가 위치한 역명 (예: "당정", "의왕", "성균관대") */
  currentStation?: string;
  /** "급행" | "일반" | "특급" | "ITX" 등 */
  trainType: string;
  /** 마지막 열차 여부 */
  isLast: boolean;
  /** 수신 시각 원문 ("YYYY-MM-DD HH:mm:ss" KST) */
  receivedAt: string;
  /** 실제 코레일/서울교통공사 관측 시각 (Unix ms — recptnDt 기준) */
  observedAt?: number;
}

/** 경부선 의왕 구간(금정~군포~당정~의왕~성균관대~화서) 실시간 1호선 통합 열차 1편성 */
export interface SubwayLiveTrain {
  /** 열차 고유 키 (예: "up:0654") */
  id: string;
  trainNo: string;
  direction: "up" | "down";
  /** 종착역명 (예: "광운대", "신창", "서동탄") */
  destination: string;
  /** "일반" | "급행" | "특급" | "ITX" */
  trainType: string;
  /** 현재 기준 역명 (예: "군포", "당정", "의왕", "성균관대") */
  stationName: string;
  /** 0:진입, 1:도착(정차), 2:출발, 3:전역출발, 4:전역진입, 5:전역도착, 99:운행중 */
  statusCode: number;
  /** 의왕역 도착 예정 초 (의왕역을 이미 통과한 열차는 null) */
  etaSec: number | null;
  /** 상태 표시 문구 */
  arvlMsg: string;
  isLast: boolean;
  /** 실제 상류 관측 시각 (Unix ms, recptnDt 파싱) */
  observedAt: number;
  source: "position+arrival" | "position" | "arrival";
}

export interface SubwayPayload {
  stationName: string;
  lineName: string;
  lat: number;
  lng: number;
  up: SubwayArrival[];
  down: SubwayArrival[];
  /** realtimePosition + realtimeStationArrival 통합 실시간 열차 목록 (의왕 통과 후 열차 포함) */
  trains?: SubwayLiveTrain[];
  source: "seoul-live" | "seoul-sample";
  /** 가장 최근 관측 시각 (Unix ms) */
  observedAt?: number;
  updatedAt: string;
}

/** 의왕사랑상품권(경기지역화폐) 가맹점 1건 */
export interface LocalCurrencyMerchant {
  id: string;
  name: string;
  industry: string;
  category: "food" | "cafe" | "mart" | "medical" | "life";
  address: string;
  dong: string;
  lat: number | null;
  lng: number | null;
  phone: string;
}

export interface LocalCurrencyPayload {
  merchants: LocalCurrencyMerchant[];
  totalCount: number;
  source: "gg";
  updatedAt: string;
}

/** 의왕시 관내 상공·진입 항로를 비행 중인 실시간 항공기 1편 (ADS-B) */
export interface Aircraft {
  icao: string;
  callsign: string;
  airline: string;
  registration: string;
  aircraftType: string;
  aircraftLabel: string;
  lat: number;
  lng: number;
  /** 기압고도 (ft) */
  altFt: number;
  /** 기압고도 (m) */
  altM: number;
  /** 대지속도 (kt) */
  speedKt: number;
  /** 대지속도 (km/h) */
  speedKmh: number;
  /** 비행 방위각 (도, 0=북·시계방향) */
  heading: number;
  /** 상승/하강률 (ft/min) */
  verticalRateFpm: number;
  verticalStatus: "climbing" | "descending" | "level";
  /** 현재 의왕시 행정경계 상공 내부 여부 */
  inUiwang: boolean;
  /** 의왕시 상공 진입까지 예상 시간(초, 이미 상공 내부면 0) */
  etaToUiwangSec: number | null;
  /** 관측 시각 (Unix ms) */
  observedAt: number;
}

export interface FlightsPayload {
  aircraft: Aircraft[];
  overheadCount: number;
  source: "adsb.lol" | "adsb.fi";
  observedAt: number;
  updatedAt: string;
}

export interface ApiEnvelope<T> {
  /** false = 데이터를 가져오지 못했다. 이때 data 는 비어 있다. */
  ok: boolean;
  data: T;
  /** ok:false 인 이유. 화면에 그대로 노출한다. */
  notice?: string;
}
