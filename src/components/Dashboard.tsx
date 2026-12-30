"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
  type TouchEvent,
} from "react";
import { useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import useSWR, { SWRConfig } from "swr";
import { swrFetcher } from "@/lib/fetcher";
import { useDebounced } from "@/lib/useDebounced";
import { parseUrlState, useSyncUrl } from "@/lib/urlState";
import { LANDMARKS } from "@/lib/uiwang";
import { UIWANG_BBOX } from "@/lib/uiwang-boundary";
import { DONG_BBOX, type LatLngBox } from "@/lib/dong-boundaries";
import { MODE_MAP, type ModeId, type CardId } from "@/lib/modes";
import type { CategoryKey } from "@/lib/uiwang";
import type { RouteSegments } from "@/lib/busPath";
import { playArrivalChime, type BusAlertTarget, type FiredBusAlert } from "@/lib/busAlert";
import { useMyLocation } from "@/lib/useMyLocation";
import {
  buildSegments,
  LEVEL_COLOR,
  LEVEL_LABEL,
  type TrafficSegment,
} from "@/lib/traffic";
import { FACTORY_SUMMARY, industryGroup, summarizeFactories } from "@/lib/factories";
import { formatDistance } from "@/lib/format";
import { windCardinal16Ko } from "@/lib/wind";
import type { Cctv, CctvPayload } from "@/lib/cctvTypes";
import { timeAgo } from "@/components/ui";
import type { LandmarkItem } from "@/components/KakaoMap";
import type {
  ApiEnvelope,
  Aircraft,
  FlightsPayload,
  Place,
  BusStop,
  Incident,
  MedicalPlace,
  EmergencyRoom,
  FactoryItem,
  FactoriesPayload,
  EvStation,
  EvChargersPayload,
  ShelterItem,
  SheltersPayload,
  LibraryItem,
  LibrariesPayload,
  NoticesPayload,
  SubwayPayload,
  LocalCurrencyMerchant,
  LocalCurrencyPayload,
  PlacesPayload,
  WeatherNow,
  WeatherPayload,
  AirPayload,
  MedicalPayload,
  EmergencyPayload,
  NewsPayload,
  TrafficPayload,
  TransitPayload,
  BusPositionsPayload,
  BusFleetPayload,
  RoadsPayload,
} from "@/lib/types";
import type { InitialTransitData } from "@/lib/initialTransit";
import {
  useSavedStops,
  useHomeDong,
  useOnboardingDismissed,
  useFontScale,
  toggleSavedStop,
  removeSavedStop,
  setHomeDong,
  dismissOnboarding,
  setFontScale,
  type SavedStop,
} from "@/lib/preferences";
import Link from "next/link";
import Icon, { MODE_ICON, weatherIconName } from "@/components/Icon";
import DirectionsBar from "@/components/DirectionsBar";
import { overallGrade } from "@/lib/air";
import { humidityInfoFromPct } from "@/lib/humidity";
import SummaryStrip, { type InfoTab } from "@/components/SummaryStrip";
import PlaceDetailCard from "@/components/PlaceDetailCard";
import StopCard from "@/components/StopCard";
import CctvCard from "@/components/CctvCard";
import UnifiedSearchBar from "@/components/UnifiedSearchBar";
import DongCard from "@/components/DongCard";
import MapCard from "@/components/MapCard";
import BuildingCard from "@/components/BuildingCard";
import FutureRailCard from "@/components/FutureRailCard";
import TrailCard from "@/components/TrailCard";
import DevZoneCard from "@/components/DevZoneCard";
import UnderpassCard from "@/components/UnderpassCard";
import LayerControl3D from "@/components/LayerControl3D";
import QuickLayerBar from "@/components/QuickLayerBar";
import Map3DLegend from "@/components/Map3DLegend";
import InstallHint from "@/components/InstallHint";
import {
  FUTURE_RAIL_LINE_MAP,
  UIWANG_FUTURE_STATION_COUNT,
  type FutureRailLineId,
  type FutureRailStation,
} from "@/lib/futureRail";
import { UIWANG_TRAILS, type UiwangTrail } from "@/lib/uiwang-trails";
import { UIWANG_DEV_ZONES, type UiwangDevZone } from "@/lib/uiwang-dev-zones";
import {
  UIWANG_UNDERPASSES,
  getUnderpassCenter,
  type UiwangUnderpass,
} from "@/lib/underpasses";
import type { ChildcareItem, CivilKioskItem } from "@/lib/uiwang-civic-plus";
import PlacesPanel from "@/components/panels/PlacesPanel";
import WeatherPanel from "@/components/panels/WeatherPanel";
import AirPanel from "@/components/panels/AirPanel";
import MedicalPanel from "@/components/panels/MedicalPanel";
import EmergencyPanel from "@/components/panels/EmergencyPanel";
import TrafficPanel from "@/components/panels/TrafficPanel";
import TransitPanel from "@/components/panels/TransitPanel";
import CctvPanel from "@/components/panels/CctvPanel";
import NewsPanel from "@/components/panels/NewsPanel";
import WastePanel from "@/components/panels/WastePanel";
import PopulationPanel from "@/components/panels/PopulationPanel";
import HistoryPanel from "@/components/panels/HistoryPanel";
import IndustryPanel from "@/components/panels/IndustryPanel";
import EvChargersPanel from "@/components/panels/EvChargersPanel";
import ShelterPanel from "@/components/panels/ShelterPanel";
import LibrariesPanel from "@/components/panels/LibrariesPanel";
import NoticesPanel from "@/components/panels/NoticesPanel";
import DongComparePanel from "@/components/panels/DongComparePanel";
import SubwayPanel from "@/components/panels/SubwayPanel";
import LocalCurrencyPanel from "@/components/panels/LocalCurrencyPanel";
import NewResidentPanel from "@/components/panels/NewResidentPanel";
import BuildBadge from "@/components/BuildBadge";
import {
  CAMERA_PRESETS,
  DEFAULT_LAYERS_3D,
  DEFAULT_MAP_FILTERS,
  MAP_FILTER_MAP,
  resolveLightingMood,
  spanToZoom3D,
  type CameraPreset,
  type Dong3DMetric,
  type FocusTarget3D,
  type LightingMood,
  type MapEngineMode,
  type MapFilterId,
  type PickedBuilding,
  type PublicLayerId,
  type PublicLayerState,
  type QualityTier,
  type WeatherPreviewMode,
} from "@/lib/map3d";

const KakaoMap = dynamic(() => import("@/components/KakaoMap"), { ssr: false });
const Map3D = dynamic(() => import("@/components/Map3D"), { ssr: false });

/**
 * 빈 값은 모듈 상수로 고정한다.
 * JSX 안에서 [] 나 {} 를 쓰면 렌더마다 새 참조가 만들어져, 지도의
 * 마커 effect 가 매번 다시 돌고 전체 마커가 지워졌다 다시 그려진다.
 * 15초마다 오는 버스 위치 갱신이 화면 전체를 깜빡이게 만든 원인이었다.
 */
const NO_PLACES: Place[] = [];
const NO_INCIDENTS: Incident[] = [];
const NO_STOPS: BusStop[] = [];
const NO_MEDICAL: MedicalPayload["places"] = [];
const NO_EMERGENCY: EmergencyRoom[] = [];
const NO_LANDMARKS: typeof LANDMARKS = [];
const NO_SEGMENTS: TrafficSegment[] = [];
const NO_CCTVS: Cctv[] = [];
const NO_BUSES: BusPositionsPayload[] = [];
const NO_PATHS: Record<string, RouteSegments> = {};
const NO_EV: EvStation[] = [];
const NO_SHELTERS: ShelterItem[] = [];
const NO_LIBRARIES: LibraryItem[] = [];
const NO_FACTORIES: FactoryItem[] = [];
const NO_CURRENCY: LocalCurrencyMerchant[] = [];

/** 정류소 도착정보(/api/transit)는 약 330m 격자로 묶어 WASD·드래그 탐색 중 GBIS 연쇄 호출을 줄인다 */
const snapTransitCoord = (v: number) => (Math.round(v / 0.003) * 0.003).toFixed(3);
const roundRect = (rect: string) =>
  rect
    .split(",")
    .map((v) => {
      const n = Number(v);
      return Number.isFinite(n) ? n.toFixed(3) : v;
    })
    .join(",");

const POLL = {
  weather: 10 * 60_000,
  air: 10 * 60_000,
  medical: 10 * 60_000,
  // 응급실 병상·교통 소통은 기관 갱신 주기에 맞춰 여유 있게 조회한다
  emergency: 90_000,
  traffic: 90_000,
  transit: 30_000,
  news: 5 * 60_000,
  // 서버 공용 캐시(12~15초)에 맞춰 15초마다 갱신해 실시간 주행감과 한도 효율을 동시에 유지한다
  busPositions: 15_000,
};

/**
 * 동시 접속 시 공공 API 429/한도 초과가 발생해도 브라우저 자동 재시도 폭주를 막고,
 * 백그라운드 탭·오프라인 폴링을 차단해 서버·API 호출량을 최소화한다.
 */
const SWR_GLOBAL_CONFIG = {
  shouldRetryOnError: false,
  refreshWhenHidden: false,
  refreshWhenOffline: false,
  revalidateOnFocus: false,
  revalidateOnReconnect: false,
  dedupingInterval: 15_000,
};

/**
 * 실시간 대중교통(버스·1호선·정류소 도착) 전용 상시 동기화 SWR 옵션.
 * 화면을 보는 동안에는 끊김 없이 동기화하고, 탭 복귀·네트워크 복구·일시 오류 시 즉시 재동기화하되
 * 백그라운드 탭에서는 폴링을 멈춰 불필요한 API 호출을 차단한다.
 */
const LIVE_TRANSIT_SWR = {
  keepPreviousData: true,
  refreshWhenHidden: false,
  refreshWhenOffline: false,
  revalidateOnFocus: true,
  revalidateOnReconnect: true,
  shouldRetryOnError: true,
  errorRetryCount: 2,
  errorRetryInterval: 5_000,
} as const;

const WARM_FLEET_KEY = "uiwang:fleet:warm:v1";
const WARM_FLEET_MAX_AGE_MS = 30 * 60_000;
const WARM_SUBWAY_KEY = "uiwang:subway:warm:v1";
const WARM_SUBWAY_MAX_AGE_MS = 10 * 60_000;

let warmFleetMemo: ApiEnvelope<BusFleetPayload> | undefined;
let warmFleetLoaded = false;
const warmFleetListeners = new Set<() => void>();

let warmSubwayMemo: ApiEnvelope<SubwayPayload> | undefined;
let warmSubwayLoaded = false;
const warmSubwayListeners = new Set<() => void>();

function subscribeWarmFleet(listener: () => void) {
  warmFleetListeners.add(listener);
  return () => {
    warmFleetListeners.delete(listener);
  };
}
const getServerWarmFleet = (): ApiEnvelope<BusFleetPayload> | undefined => undefined;

function subscribeWarmSubway(listener: () => void) {
  warmSubwayListeners.add(listener);
  return () => {
    warmSubwayListeners.delete(listener);
  };
}
const getServerWarmSubway = (): ApiEnvelope<SubwayPayload> | undefined => undefined;

function readStorageItem(key: string): string | null {
  try {
    return window.localStorage.getItem(key) ?? window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function getWarmBusFleetSnapshot(): ApiEnvelope<BusFleetPayload> | undefined {
  if (typeof window === "undefined") return undefined;
  if (warmFleetLoaded) return warmFleetMemo;
  warmFleetLoaded = true;
  try {
    const raw = readStorageItem(WARM_FLEET_KEY);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as { savedAt: number; env: ApiEnvelope<BusFleetPayload> };
    if (
      parsed &&
      typeof parsed.savedAt === "number" &&
      Date.now() - parsed.savedAt <= WARM_FLEET_MAX_AGE_MS &&
      parsed.env?.ok &&
      parsed.env.data?.routes?.length > 0
    ) {
      warmFleetMemo = parsed.env;
    }
  } catch {
    // ignore storage errors
  }
  return warmFleetMemo;
}

function writeWarmBusFleet(env: ApiEnvelope<BusFleetPayload>) {
  if (typeof window === "undefined" || !env.ok || !env.data?.routes?.length) return;
  const changed = warmFleetMemo !== env;
  warmFleetMemo = env;
  warmFleetLoaded = true;
  try {
    window.localStorage.setItem(
      WARM_FLEET_KEY,
      JSON.stringify({ savedAt: Date.now(), env }),
    );
  } catch {
    // ignore quota errors
  }
  if (changed) {
    warmFleetListeners.forEach((fn) => fn());
  }
}

function getWarmSubwaySnapshot(): ApiEnvelope<SubwayPayload> | undefined {
  if (typeof window === "undefined") return undefined;
  if (warmSubwayLoaded) return warmSubwayMemo;
  warmSubwayLoaded = true;
  try {
    const raw = readStorageItem(WARM_SUBWAY_KEY);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as { savedAt: number; env: ApiEnvelope<SubwayPayload> };
    if (
      parsed &&
      typeof parsed.savedAt === "number" &&
      Date.now() - parsed.savedAt <= WARM_SUBWAY_MAX_AGE_MS &&
      parsed.env?.ok &&
      parsed.env.data
    ) {
      warmSubwayMemo = parsed.env;
    }
  } catch {
    // ignore storage errors
  }
  return warmSubwayMemo;
}

function writeWarmSubway(env: ApiEnvelope<SubwayPayload>) {
  if (typeof window === "undefined" || !env.ok || !env.data) return;
  const changed = warmSubwayMemo !== env;
  warmSubwayMemo = env;
  warmSubwayLoaded = true;
  try {
    window.localStorage.setItem(
      WARM_SUBWAY_KEY,
      JSON.stringify({ savedAt: Date.now(), env }),
    );
  } catch {
    // ignore quota errors
  }
  if (changed) {
    warmSubwayListeners.forEach((fn) => fn());
  }
}

function subscribeMobileViewport(cb: () => void) {
  if (typeof window === "undefined") return () => {};
  const mq = window.matchMedia("(max-width: 639px)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

function getMobileViewportSnapshot(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(max-width: 639px)").matches;
}

/**
 * 지도가 화면이고 나머지는 그 위에 뜬다.
 *
 * 이전에는 헤더·모드탭·좌패널·지도·우패널이 화면을 나눠 가져 지도가 3분의 1
 * 남짓이었다. 지도 중심 포털에서 지도를 양쪽에서 누르고 있었던 셈이다.
 * 지금은 지도가 전면이고 상단 바·모드 알약·시트가 그 위에 떠 있다.
 */
export default function Dashboard({
  appKey,
  initialTransit,
}: {
  appKey?: string;
  initialTransit?: InitialTransitData;
}) {
  return (
    <SWRConfig value={SWR_GLOBAL_CONFIG}>
      <DashboardInner appKey={appKey} initialTransit={initialTransit} />
    </SWRConfig>
  );
}

const INFO_BUTTONS: { id: ModeId; label: string; title: string }[] = [
  { id: "news", label: "뉴스", title: "의왕시 실시간 지역 뉴스" },
  { id: "life", label: "생활·전입", title: "전입 가이드 · 무인민원 · 장난감도서관 · 공지 · 상품권" },
  { id: "transit", label: "교통·1호선", title: "1호선 의왕역 실시간 열차 · 버스 도착 · 충전소" },
  { id: "medical", label: "응급·의료", title: "응급실 실시간 병상 · 심야·휴일·소아 병원·약국 · AED" },
  { id: "dong", label: "의왕 정보", title: "인구 · 6개 행정동 현황 · 생활 인프라 · 산업" },
];

function DashboardInner({
  appKey,
  initialTransit,
}: {
  appKey?: string;
  initialTransit?: InitialTransitData;
}) {
  const initial = parseUrlState(useSearchParams());

  /** 데스크톱은 왼쪽 '뉴스' 사이드 패널과 함께 시작하고, 모바일은 첫 화면 3D 지도 시야를 100% 확보한다 */
  const [mode, setMode] = useState<ModeId | null>(() => initial.mode ?? "news");
  const [center, setCenter] = useState({ lat: initial.lat, lng: initial.lng });
  const [level, setLevel] = useState(initial.level);
  const [fitBounds, setFitBounds] = useState<LatLngBox | null>(() =>
    initial.dong && DONG_BBOX[initial.dong] ? { ...DONG_BBOX[initial.dong] } : null,
  );
  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(null);
  /**
   * 지도에서 고른 정류소·사고·CCTV·응급실·랜드마크. 장소 선택과 상호 배타다 —
   * 카드가 두 개 겹쳐 뜨면 어느 것을 보고 있는지 알 수 없다.
   */
  const [marker, setMarker] = useState<
    | { kind: "stop"; stop: BusStop }
    | { kind: "incident"; incident: Incident }
    | { kind: "cctv"; cctv: Cctv }
    | { kind: "emergency"; room: EmergencyRoom }
    | { kind: "landmark"; landmark: LandmarkItem }
    | { kind: "ev"; station: EvStation }
    | { kind: "shelter"; shelter: ShelterItem }
    | { kind: "library"; library: LibraryItem }
    | { kind: "currency"; merchant: LocalCurrencyMerchant }
    | { kind: "building"; building: PickedBuilding }
    | { kind: "aircraft"; aircraft: Aircraft }
    | { kind: "futureRail"; station?: FutureRailStation | null; lineId?: FutureRailLineId | null }
    | { kind: "trail"; trail: UiwangTrail }
    | { kind: "devZone"; zone: UiwangDevZone }
    | { kind: "underpass"; underpass: UiwangUnderpass }
    | null
  >(null);
  const [activeDong, setActiveDong] = useState<string | null>(initial.dong);
  const [mapEngine, setMapEngine] = useState<MapEngineMode>("3d");
  /** 초기 화면에서 지하 투시를 제외한 주요 지도 정보 필터를 기본 켜진 상태로 시작한다. */
  const [activeFilters, setActiveFilters] = useState<MapFilterId[]>(DEFAULT_MAP_FILTERS);
  const enableFilter = useCallback((id: MapFilterId) => {
    setActiveFilters((cur) => (cur.includes(id) ? cur : [...cur, id]));
  }, []);
  const [layers3d, setLayers3d] = useState<PublicLayerState>(DEFAULT_LAYERS_3D);
  const [layerPanelOpen, setLayerPanelOpen] = useState(false);
  const [dong3dMetric, setDong3dMetric] = useState<Dong3DMetric>("population");
  const [quality3d, setQuality3d] = useState<QualityTier>("auto");
  const [lightingMood, setLightingMood] = useState<LightingMood>("auto");
  const [weatherPreview, setWeatherPreview] = useState<WeatherPreviewMode>("live");
  const handleChangeWeatherPreview = useCallback((next: WeatherPreviewMode) => {
    setWeatherPreview(next);
    if (next !== "live") {
      setLayers3d((prev) => (prev.weatherFx ? prev : { ...prev, weatherFx: true }));
    }
  }, []);
  const [focusTarget, setFocusTarget] = useState<FocusTarget3D | null>(null);
  const [cameraPreset, setCameraPreset] = useState<{ preset: CameraPreset; seq: number } | null>(
    null,
  );
  const [cameraCommand, setCameraCommand] = useState<{
    kind: "pitch" | "resetNorth";
    value?: number;
    seq: number;
  } | null>(null);
  const [cameraPose, setCameraPose] = useState({ pitch: 42, bearing: -16, zoom: 12.1 });
  const savedStops = useSavedStops();
  const homeDong = useHomeDong();
  const onboardingDismissed = useOnboardingDismissed();
  const fontScale = useFontScale();

  useEffect(() => {
    const root = document.documentElement;
    if (fontScale === "large") root.dataset.fontScale = "large";
    else delete root.dataset.fontScale;
  }, [fontScale]);

  const [tracked, setTracked] = useState<{ id: string; name: string } | null>(null);
  const clearTracked = useCallback(() => {
    setTracked((cur) => (cur ? null : cur));
  }, []);
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setTracked((cur) => {
        if (cur) return null;
        return cur;
      });
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
  /** 클라이언트 전용 버스 도착 알림 (설정된 정류소·노선이 임계 시간 이하로 오면 울린다) */
  const [busAlert, setBusAlert] = useState<BusAlertTarget | null>(null);
  const busAlertRef = useRef<BusAlertTarget | null>(null);
  useEffect(() => {
    busAlertRef.current = busAlert;
  }, [busAlert]);
  const [firedAlert, setFiredAlert] = useState<FiredBusAlert | null>(null);
  const [newsQuery, setNewsQuery] = useState("의왕시");
  const isMobileViewport = useSyncExternalStore(
    subscribeMobileViewport,
    getMobileViewportSnapshot,
    () => false,
  );
  const [sheetState, setSheetOpen] = useReducer(
    (_: { open: boolean; touched: boolean }, next: boolean) => ({ open: next, touched: true }),
    Boolean(initial.mode),
    (touched) => ({ open: true, touched }),
  );
  // URL 에 명시적 mode 가 없을 때 모바일(<640px) 첫 화면은 시트를 접어 3D 지도·내 위치 버튼을 100% 노출한다
  const sheetOpen = sheetState.open && (sheetState.touched || !isMobileViewport);
  const toggleInfoMode = useCallback(
    (id: ModeId) => {
      setLayerPanelOpen(false);
      if (mode === id && sheetOpen) {
        setSheetOpen(false);
        setMode(null);
      } else {
        setMode(id);
        setSheetOpen(true);
      }
    },
    [mode, sheetOpen],
  );
  /** 모바일 바텀시트 높이: 기본 'half' 로 지도와 목록을 함께 보고, 스와이프/탭으로 'full' 확장 */
  const [sheetSnap, setSheetSnap] = useState<"half" | "full">("half");
  const [sheetDragY, setSheetDragY] = useState(0);
  const sheetTouchStartY = useRef<number | null>(null);

  const onSheetTouchStart = useCallback((e: TouchEvent) => {
    if (e.touches.length !== 1) return;
    sheetTouchStartY.current = e.touches[0].clientY;
    setSheetDragY(0);
  }, []);

  const onSheetTouchMove = useCallback((e: TouchEvent) => {
    if (sheetTouchStartY.current === null || e.touches.length !== 1) return;
    const dy = e.touches[0].clientY - sheetTouchStartY.current;
    // 위로는 최대 -90px, 아래로는 최대 220px 까지만 부드럽게 따라오게 제한
    setSheetDragY(Math.max(-90, Math.min(220, dy)));
  }, []);

  const onSheetTouchEnd = useCallback(() => {
    if (sheetTouchStartY.current === null) return;
    const dy = sheetDragY;
    sheetTouchStartY.current = null;
    setSheetDragY(0);
    if (sheetSnap === "half") {
      if (dy <= -45) setSheetSnap("full");
      else if (dy >= 64) {
        setSheetOpen(false);
        setMode(null);
      }
    } else {
      if (dy >= 160) {
        setSheetOpen(false);
        setMode(null);
        setSheetSnap("half");
      } else if (dy >= 55) {
        setSheetSnap("half");
      }
    }
  }, [sheetDragY, sheetSnap]);
  /**
   * 좁히기 — 모드 안에서 한 종류만 볼 때.
   * 지도와 목록이 함께 좁혀져야 해서 여기서 들고 있는다.
   */
  const [only, setOnly] = useState<CategoryKey | null>(initial.only);
  /** 우리 동네 모드에서 업종 막대를 눌러 지도 공장 핀을 좁힐 때 */
  const [industryFilter, setIndustryFilter] = useState<string | null>(null);
  /** 상단 요약줄에서 날씨와 공기 중 어느 쪽을 눌러 열었는지 */
  const [summaryWeatherTab, setSummaryWeatherTab] = useState<"weather" | "air">("weather");
  /** 검색·병원·공장 목록에서 고른 곳 — 지금 목록에 없어도 지도와 카드에 남는다 */
  const [pinned, setPinned] = useState<Place | null>(null);

  const def = mode ? MODE_MAP[mode] : null;

  const dTransitCenter = useDebounced(center, 700);
  const transitGeo = `lat=${snapTransitCoord(dTransitCenter.lat)}&lng=${snapTransitCoord(dTransitCenter.lng)}`;

  /**
   * 장소 조회에 쓰는 화면 범위.
   *
   * 지도를 움직일 때마다 다시 조회하면 마커가 계속 바뀌어 눈이 따라가지
   * 못한다. 그래서 "충분히 움직였을 때" 만 갱신한다 — 확대 수준이 바뀌거나,
   * 새 화면이 이전에 조회한 범위를 절반 이상 벗어났을 때다.
   * 살짝 끌어보는 정도로는 화면이 그대로 있다.
   */
  const [searchArea, setSearchArea] = useState<{
    rect: string;
    lat: number;
    lng: number;
  } | null>(null);
  const areaRef = useRef<{ rect: string; level: number } | null>(null);
  /** 마지막으로 지도가 알려준 화면 범위. 갱신 여부와 무관하게 늘 최신이다. */
  const lastViewRef = useRef<{ rect: string; lat: number; lng: number } | null>(null);

  const onBoundsChanged = useCallback(
    (rect: string, c: { lat: number; lng: number }, lv: number) => {
      // 손가락으로 벌려 확대하면 지도만 바뀌고 상태는 그대로였다.
      // 이름표를 붙일지 정하는 기준과 주소창이 옛 값을 보고 있었다.
      setLevel(lv);

      lastViewRef.current = { rect, lat: c.lat, lng: c.lng };

      const prev = areaRef.current;
      let refresh = !prev;

      if (prev) {
        const [aMinX, aMinY, aMaxX, aMaxY] = prev.rect.split(",").map(Number);
        const [bMinX, bMinY, bMaxX, bMaxY] = rect.split(",").map(Number);
        const w = bMaxX - bMinX;
        const h = bMaxY - bMinY;

        /*
         * 확대 수준이 한 칸 바뀔 때마다 다시 조회하고 있었다. 새 결과는
         * 범위가 달라 목록이 통째로 갈리고, 그러면 지도 마커도 함께
         * 갈린다 — 손가락을 벌릴 때마다 배지가 사라졌다 나타난 이유다.
         *
         * 확대는 그 자체로 새 자료를 부르지 않는다. 화면이 넓어져 이전에
         * 훑은 범위를 벗어났을 때만 다시 찾는다. 좁히는 쪽은 이미 가진
         * 것으로 충분하다.
         */
        const grew = w > (aMaxX - aMinX) * 1.6 || h > (aMaxY - aMinY) * 1.6;

        // 가로·세로 어느 쪽으로든 화면의 절반을 넘게 움직였으면 새로 찾는다
        const movedX = Math.abs((bMinX + bMaxX) / 2 - (aMinX + aMaxX) / 2);
        const movedY = Math.abs((bMinY + bMaxY) / 2 - (aMinY + aMaxY) / 2);
        refresh = grew || movedX > w * 0.5 || movedY > h * 0.5;
      }

      if (refresh) {
        areaRef.current = { rect, level: lv };
        setSearchArea({ rect, lat: c.lat, lng: c.lng });
      }
    },
    [],
  );

  /** 조금만 움직였을 때 스스로 갱신하지 않으므로, 직접 누를 수 있게 한다 */
  const searchHere = useCallback(() => {
    const v = lastViewRef.current;
    if (!v) return;
    areaRef.current = { rect: v.rect, level };
    setSearchArea({ rect: v.rect, lat: v.lat, lng: v.lng });
  }, [level]);

  const urlState = useMemo(
    () => ({ mode, lat: center.lat, lng: center.lng, level, dong: activeDong, only }),
    [mode, center.lat, center.lng, level, activeDong, only],
  );
  useSyncUrl(urlState);

  // ── 데이터 ────────────────────────────────────────────
  const needs = (c: CardId) => !!def?.cards.includes(c);

  /**
   * 10개 카테고리 다중 선택 필터와 3D 환경 설정(건물·지형·동3D)을 결합한다.
   * 원하는 카테고리를 여러 개 동시에 켜서 함께 비교할 수 있다.
   */
  const effectiveLayers = useMemo<PublicLayerState>(() => {
    const dong3dOn = layers3d.dong3d || mode === "dong";
    return {
      buildings: layers3d.buildings,
      terrain: layers3d.terrain,
      weatherFx: layers3d.weatherFx,
      flights: layers3d.flights,
      dong3d: dong3dOn,
      transit: activeFilters.includes("transit") || !!busAlert,
      futureRail: activeFilters.includes("futureRail"),
      devZones: activeFilters.includes("devZones"),
      underpasses: activeFilters.includes("underpasses"),
      trails: activeFilters.includes("trails"),
      traffic: activeFilters.includes("traffic"),
      cctv: activeFilters.includes("cctv"),
      medical: activeFilters.includes("hospital"),
      library: activeFilters.includes("library"),
      ev:
        activeFilters.includes("parkingEv") ||
        mode === "transit" ||
        (dong3dOn && dong3dMetric === "ev"),
      factories:
        layers3d.factories ||
        mode === "dong" ||
        (dong3dOn && dong3dMetric === "factories"),
      civic:
        activeFilters.includes("currency") ||
        activeFilters.includes("aed") ||
        mode === "weather",
    };
  }, [layers3d, activeFilters, busAlert, mode, dong3dMetric]);
  const is3d = mapEngine === "3d";

  // 지도가 어두우면(야경·트윈·지하 투시) 패널과 버튼도 어두운 유리로 바꾼다
  useEffect(() => {
    const root = document.documentElement;
    const sync = () => {
      const mood = resolveLightingMood(lightingMood);
      const dark = is3d && (effectiveLayers.underpasses || mood === "night" || mood === "twin");
      if (dark) root.dataset.hud = "dark";
      else delete root.dataset.hud;
    };
    sync();
    // 자동 조명은 해가 지면 스스로 야경이 된다
    const timer = window.setInterval(sync, 60_000);
    return () => {
      window.clearInterval(timer);
      delete root.dataset.hud;
    };
  }, [is3d, lightingMood, effectiveLayers.underpasses]);

  const filterPlaceCategories = useMemo<CategoryKey[]>(
    () =>
      activeFilters.flatMap((id) => {
        const meta = MAP_FILTER_MAP[id];
        return meta?.placeCategories ?? (meta?.placeCategory ? [meta.placeCategory] : []);
      }),
    [activeFilters],
  );
  const placeQueryCategories = useMemo(() => {
    const merged = new Set<CategoryKey>([
      ...(def?.categories ?? []),
      ...filterPlaceCategories,
    ]);
    return [...merged].sort();
  }, [def, filterPlaceCategories]);
  const placeQueryArea = searchArea ?? {
    rect: `${UIWANG_BBOX.minLng},${UIWANG_BBOX.minLat},${UIWANG_BBOX.maxLng},${UIWANG_BBOX.maxLat}`,
    lat: center.lat,
    lng: center.lng,
  };

  const places = useSWR<ApiEnvelope<PlacesPayload>>(
    placeQueryCategories.length > 0
      ? `/api/places?categories=${placeQueryCategories.join(",")}` +
          `&rect=${roundRect(placeQueryArea.rect)}&lat=${placeQueryArea.lat.toFixed(3)}` +
          `&lng=${placeQueryArea.lng.toFixed(3)}`
      : null,
    swrFetcher,
    {
      keepPreviousData: true,
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      dedupingInterval: 60_000,
    },
  );
  const weather = useSWR<ApiEnvelope<WeatherPayload>>("/api/weather", swrFetcher, {
    refreshInterval: POLL.weather,
    keepPreviousData: true,
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    dedupingInterval: 5 * 60_000,
  });
  const air = useSWR<ApiEnvelope<AirPayload>>("/api/air", swrFetcher, {
    refreshInterval: POLL.air,
    keepPreviousData: true,
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    dedupingInterval: 5 * 60_000,
  });
  const traffic = useSWR<ApiEnvelope<TrafficPayload>>("/api/traffic", swrFetcher, {
    refreshInterval: POLL.traffic,
    keepPreviousData: true,
    focusThrottleInterval: 60_000,
    dedupingInterval: 45_000,
  });
  const medical = useSWR<ApiEnvelope<MedicalPayload>>("/api/medical", swrFetcher, {
    refreshInterval: POLL.medical,
    keepPreviousData: true,
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    dedupingInterval: 5 * 60_000,
  });
  const emergency = useSWR<ApiEnvelope<EmergencyPayload>>(
    needs("emergency") || effectiveLayers.medical ? "/api/emergency" : null,
    swrFetcher,
    {
      refreshInterval: POLL.emergency,
      keepPreviousData: true,
      focusThrottleInterval: 60_000,
      dedupingInterval: 45_000,
    },
  );
  // 의왕시 경계 내부 전체 버스정류소 422곳 (SSR 즉시 주입 + 24시간 CDN 캐시 — 초기 지연 0ms)
  const allBusStops = useSWR<ApiEnvelope<{ stops: BusStop[]; total: number; updatedAt: string }>>(
    def?.layers.bus || effectiveLayers.transit ? "/api/bus-stops" : null,
    swrFetcher,
    {
      fallbackData: initialTransit?.busStops,
      revalidateOnMount: !initialTransit?.busStops,
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      revalidateIfStale: false,
      dedupingInterval: 12 * 60 * 60_000,
    },
  );
  // 주변 6개 정류소 실시간 도착예정은 '버스·교통' 패널 열람 또는 도착 알림 설정 시에만 호출하고
  // 330m 격자 + 700ms 디바운스로 지도 탐색 중 GBIS 도착 API 연쇄 호출을 차단한다
  const transit = useSWR<ApiEnvelope<TransitPayload>>(
    def?.layers.bus || needs("transit") || !!busAlert ? `/api/transit?${transitGeo}` : null,
    swrFetcher,
    {
      ...LIVE_TRANSIT_SWR,
      refreshInterval: busAlert ? 18_000 : POLL.transit,
      focusThrottleInterval: 20_000,
      dedupingInterval: 15_000,
      onSuccess(env) {
        const alert = busAlertRef.current;
        if (!alert || !env?.ok) return;
        const stop = env.data.stops.find((s) => s.stationId === alert.stationId);
        const arr = stop?.arrivals?.find((a) => a.routeId === alert.routeId);
        if (arr?.predictSec != null && arr.predictSec <= alert.thresholdSec) {
          playArrivalChime();
          setFiredAlert({
            stationName: alert.stationName,
            routeName: alert.routeName,
            predictSec: arr.predictSec,
          });
          setBusAlert(null);
        }
      },
    },
  );
  // 지도에서 422곳 중 아무 정류소나 클릭했을 때 해당 1개 정류소만 온디맨드로 실시간 도착 조회
  const selectedStopId = marker?.kind === "stop" ? marker.stop.stationId : null;
  const selectedStopArrival = useSWR<ApiEnvelope<TransitPayload>>(
    selectedStopId ? `/api/transit?stationId=${encodeURIComponent(selectedStopId)}` : null,
    swrFetcher,
    {
      ...LIVE_TRANSIT_SWR,
      keepPreviousData: false,
      refreshInterval: 25_000,
      focusThrottleInterval: 15_000,
      dedupingInterval: 15_000,
    },
  );
  /*
   * 뉴스는 뉴스 패널 열람 중이거나 모바일 하단 1줄 헤드라인 바 표시 중에 조회한다.
   */
  const news = useSWR<ApiEnvelope<NewsPayload>>(
    needs("news") || !sheetOpen ? `/api/news?q=${encodeURIComponent(newsQuery)}` : null,
    swrFetcher,
    {
      refreshInterval: POLL.news,
      keepPreviousData: true,
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      dedupingInterval: 3 * 60_000,
    },
  );
  const factories = useSWR<ApiEnvelope<FactoriesPayload>>(
    needs("industry") || needs("compare") || activeDong || (is3d && effectiveLayers.factories)
      ? "/api/factories"
      : null,
    swrFetcher,
    { revalidateOnFocus: false, revalidateOnReconnect: false, dedupingInterval: 30 * 60_000 },
  );
  const evChargers = useSWR<ApiEnvelope<EvChargersPayload>>(
    needs("ev") || needs("compare") || (is3d && effectiveLayers.ev) ? "/api/ev-chargers" : null,
    swrFetcher,
    {
      refreshInterval: 3 * 60_000,
      keepPreviousData: true,
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      dedupingInterval: 2 * 60_000,
    },
  );
  const shelters = useSWR<ApiEnvelope<SheltersPayload>>(
    needs("shelter") || (is3d && (mode === "weather" || activeFilters.includes("aed")))
      ? "/api/shelters"
      : null,
    swrFetcher,
    { revalidateOnFocus: false, revalidateOnReconnect: false, dedupingInterval: 60 * 60_000 },
  );
  const libraries = useSWR<ApiEnvelope<LibrariesPayload>>(
    needs("libraries") || effectiveLayers.library ? "/api/libraries" : null,
    swrFetcher,
    { revalidateOnFocus: false, revalidateOnReconnect: false, dedupingInterval: 60 * 60_000 },
  );
  const notices = useSWR<ApiEnvelope<NoticesPayload>>(
    needs("notices") ? "/api/notices" : null,
    swrFetcher,
    {
      refreshInterval: POLL.news,
      keepPreviousData: true,
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      dedupingInterval: 3 * 60_000,
    },
  );
  const warmSubway = useSyncExternalStore(
    subscribeWarmSubway,
    getWarmSubwaySnapshot,
    getServerWarmSubway,
  );
  const subway = useSWR<ApiEnvelope<SubwayPayload>>(
    needs("subway") || effectiveLayers.transit ? "/api/subway" : null,
    swrFetcher,
    {
      ...LIVE_TRANSIT_SWR,
      fallbackData: initialTransit?.subway ?? warmSubway,
      revalidateOnMount: true,
      refreshInterval: 25_000,
      focusThrottleInterval: 15_000,
      dedupingInterval: 12_000,
      onSuccess: writeWarmSubway,
    },
  );
  const effectiveSubway = subway.data?.ok
    ? subway.data
    : (warmSubway ?? initialTransit?.subway ?? subway.data);

  const localCurrency = useSWR<ApiEnvelope<LocalCurrencyPayload>>(
    needs("currency") || (is3d && activeFilters.includes("currency"))
      ? "/api/local-currency"
      : null,
    swrFetcher,
    { revalidateOnFocus: false, revalidateOnReconnect: false, dedupingInterval: 60 * 60_000 },
  );

  const dongFactoryCounts = useMemo(() => {
    const summary =
      factories.data?.ok && factories.data.data.factories.length > 0
        ? summarizeFactories(factories.data.data.factories, factories.data.data.asOf)
        : FACTORY_SUMMARY;
    return Object.fromEntries(summary.byDong.map((t) => [t.key, t.count])) as Record<string, number>;
  }, [factories.data]);

  const dongEvCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const s of evChargers.data?.data.stations ?? NO_EV) {
      if (s.dong) counts[s.dong] = (counts[s.dong] ?? 0) + 1;
    }
    return counts;
  }, [evChargers.data]);

  const placeList = useMemo(() => places.data?.data.places ?? [], [places.data]);

  /**
   * 의왕시 전 구역 실시간 운행 버스 (마을·시내·광역·공항 전 노선 107개 통합 스냅샷).
   *
   * SSR 캐시 스냅샷과 localStorage 백업(30분)을 즉시 주입해 리프레쉬 직후 첫 프레임부터
   * 버스를 표시하고, 일시적 업스트림 오류({ ok: false }) 응답 시에도 직전 유효 버스 위치를 유지한다.
   */
  const busLayerActive = !!def?.layers.bus || effectiveLayers.transit;
  const warmBusFleet = useSyncExternalStore(
    subscribeWarmFleet,
    getWarmBusFleetSnapshot,
    getServerWarmFleet,
  );

  useEffect(() => {
    if (initialTransit?.busFleet?.ok && initialTransit.busFleet.data.routes.length > 0) {
      const ssrTime = Date.parse(initialTransit.busFleet.data.updatedAt || "");
      const warmTime = Date.parse(warmFleetMemo?.data.updatedAt || "");
      if (!warmFleetMemo || (Number.isFinite(ssrTime) && (!Number.isFinite(warmTime) || ssrTime >= warmTime))) {
        writeWarmBusFleet(initialTransit.busFleet);
      }
    }
    if (initialTransit?.subway?.ok && initialTransit.subway.data) {
      const ssrTime = Date.parse(initialTransit.subway.data.updatedAt || "");
      const warmTime = Date.parse(warmSubwayMemo?.data.updatedAt || "");
      if (!warmSubwayMemo || (Number.isFinite(ssrTime) && (!Number.isFinite(warmTime) || ssrTime >= warmTime))) {
        writeWarmSubway(initialTransit.subway);
      }
    }
  }, [initialTransit]);

  const busFleet = useSWR<ApiEnvelope<BusFleetPayload>>(
    busLayerActive ? "/api/bus-positions?all=1" : null,
    swrFetcher,
    {
      ...LIVE_TRANSIT_SWR,
      fallbackData: initialTransit?.busFleet ?? warmBusFleet,
      revalidateOnMount: true,
      refreshInterval: 25_000,
      focusThrottleInterval: 15_000,
      dedupingInterval: 12_000,
      onSuccess: writeWarmBusFleet,
    },
  );

  const effectiveBusFleet =
    busFleet.data?.ok && busFleet.data.data.routes.length > 0
      ? busFleet.data
      : (warmBusFleet ?? initialTransit?.busFleet);
  const effectiveBusRoutes = effectiveBusFleet?.ok ? effectiveBusFleet.data.routes : NO_BUSES;

  const fleetHasTracked = useMemo(
    () =>
      Boolean(
        tracked &&
          effectiveBusRoutes.some(
            (r) => r.routeId === tracked.id && r.positions.length > 0,
          ),
      ),
    [tracked, effectiveBusRoutes],
  );

  // 지도에 이미 운행 중인 노선을 눌렀다면 busFleet 스냅샷을 그대로 유지해 위치 점프와 중복 호출을 차단한다.
  // 정류소 카드 등에서 fleet 에 없는 노선을 추적할 때만 단일 노선 API 를 보조 조회한다.
  const busPositions = useSWR<ApiEnvelope<BusPositionsPayload>>(
    tracked && !fleetHasTracked
      ? `/api/bus-positions?routeId=${tracked.id}&routeName=${encodeURIComponent(tracked.name)}`
      : null,
    swrFetcher,
    {
      ...LIVE_TRANSIT_SWR,
      refreshInterval: POLL.busPositions,
      focusThrottleInterval: 12_000,
      dedupingInterval: 10_000,
    },
  );

  // 의왕시 관내 상공 통과·진입 실시간 항공기 (ADS-B, 10초 주기 동기화)
  const flights = useSWR<ApiEnvelope<FlightsPayload>>(
    is3d && effectiveLayers.flights ? "/api/flights" : null,
    swrFetcher,
    {
      ...LIVE_TRANSIT_SWR,
      refreshInterval: 10_000,
      focusThrottleInterval: 8_000,
      dedupingInterval: 6_000,
    },
  );
  const liveAircraft = useMemo(
    () => (flights.data?.ok ? flights.data.data.aircraft : []),
    [flights.data],
  );

  // 모바일 화면 잠금 해제·백그라운드 탭 복귀 시 다음 폴링 타이머를 기다리지 않고 버스·1호선·항공기를 즉시 재동기화한다
  const busMutateRef = useRef(busFleet.mutate);
  const subwayMutateRef = useRef(subway.mutate);
  const flightsMutateRef = useRef(flights.mutate);
  useEffect(() => {
    busMutateRef.current = busFleet.mutate;
    subwayMutateRef.current = subway.mutate;
    flightsMutateRef.current = flights.mutate;
  }, [busFleet.mutate, subway.mutate, flights.mutate]);
  useEffect(() => {
    let hiddenAt = 0;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        return;
      }
      if (hiddenAt > 0 && Date.now() - hiddenAt >= 12_000) {
        hiddenAt = 0;
        void busMutateRef.current();
        void subwayMutateRef.current();
        void flightsMutateRef.current();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  // ── 동작 ──────────────────────────────────────────────
  /**
   * 한 지점을 화면 가운데로.
   *
   * 전에는 중심과 확대 수준을 따로 걸었다. 지도에서는 이것이 이동
   * 애니메이션(panTo)과 확대 애니메이션(setLevel) 두 개로 나뉘어 같은
   * 순간에 시작되고, 서로를 끊어 엉뚱한 자리에 멈추곤 했다. 검색으로
   * 고른 곳이 화면 밖에 남는 것도 이 때문이었다.
   *
   * setBounds 는 중심과 확대 수준을 한 번에 정한다. 동 경계를 맞출 때
   * 쓰던 길과 같다 — 그쪽은 처음부터 문제가 없었다.
   *
   * 세 번째 값은 확대 수준이 아니라 "가운데에서 몇 미터까지 보일지" 다.
   * 지도가 알아서 그에 맞는 확대 수준을 고른다.
   */
  const focus = useCallback(
    (lat: number, lng: number, spanM = 400) => {
      if (is3d) {
        setFocusTarget((cur) => ({
          lat,
          lng,
          zoom: spanToZoom3D(spanM),
          seq: (cur?.seq ?? 0) + 1,
        }));
        return;
      }
      const dLat = spanM / 111_000;
      // 위도 37도에서 경도 1도는 약 88km
      const dLng = spanM / 88_000;
      setFitBounds({
        minLat: lat - dLat,
        maxLat: lat + dLat,
        minLng: lng - dLng,
        maxLng: lng + dLng,
      });
    },
    [is3d],
  );

  /**
   * 휴대폰에서는 시트가 화면을 다 덮는다.
   * 목록에서 무엇을 고르면 상세 카드가 시트 뒤에 깔려 보이지 않았다.
   * 고르는 순간 시트를 접어 지도와 카드를 드러낸다 — 손잡이로 다시 연다.
   */
  const revealMap = useCallback(() => {
    if (typeof window !== "undefined" && window.innerWidth < 640) setSheetOpen(false);
  }, []);

  /** 같은 모드를 다시 누르면 해제되어 둘러보기로 돌아간다 */
  const toggleMode = useCallback(
    (next: ModeId) => {
      setLayerPanelOpen(false);
      setMode((cur) => {
        const off = cur === next;
        setSheetOpen(!off);
        setSheetSnap("half");
        setSelectedPlaceId(null);
        setMarker(null);
        setTracked(null);
        // 모드가 바뀌면 좁히기를 푼다 — 이전 모드의 종류는 여기 없다
        setOnly(null);
        setIndustryFilter(null);
        // 3D 중심 모드 연출: '우리 동네'는 6개 동 3D 프리즘이 한눈에 들어오는 광역 3D 시점으로 이동
        if (!off && is3d) {
          if (next === "dong") {
            setCameraPreset((p) => ({ preset: CAMERA_PRESETS[0], seq: (p?.seq ?? 0) + 1 }));
          } else if (next === "weather") {
            setCameraPreset((p) => ({
              preset: {
                id: "weather-view",
                label: "의왕 산악",
                emoji: "⛰️",
                lat: 37.355,
                lng: 126.982,
                zoom: 12.8,
                pitch: 56,
                bearing: -22,
              },
              seq: (p?.seq ?? 0) + 1,
            }));
          }
        }
        return off ? null : next;
      });
    },
    [is3d],
  );

  const toggleDong = useCallback(
    (d: { name: string }) => {
      setActiveDong((cur) => {
        if (cur === d.name) {
          setFitBounds(null);
          return null;
        }
        const box = DONG_BBOX[d.name];
        if (box) setFitBounds({ ...box });
        revealMap();
        return d.name;
      });
    },
    [revealMap],
  );

  /**
   * 내 위치로.
   *
   * 의왕 밖이면 지도를 옮기지 않는다 — 의왕 포털에서 화면이 수원이나
   * 서울로 날아가면 돌아올 길을 스스로 찾아야 한다. 대신 그 사실을
   * 알리고 시청을 보여준다.
   */
  const myLocation = useMyLocation();
  const [locNotice, setLocNotice] = useState<string | null>(null);

  const goToMe = useCallback(() => {
    setLocNotice(null);
    myLocation.request((s) => {
      if (s.status !== "ok") {
        setLocNotice(s.status === "asking" ? null : (s as { message?: string }).message ?? null);
        return;
      }
      if (s.inUiwang) {
        focus(s.lat, s.lng, 350);
      } else {
        setLocNotice("의왕시 밖에 계십니다. 의왕 전체를 보여드립니다.");
        setFitBounds({ ...UIWANG_BBOX });
      }
    });
  }, [myLocation, focus]);

  const me = myLocation.state.status === "ok" ? myLocation.state : null;

  /**
   * 검색에서 고른 곳.
   *
   * 그 장소는 지금 보고 있는 목록에 없을 수 있다 (다른 모드이거나 화면
   * 밖이거나). 따로 들고 있다가 지도와 상세 카드에 얹는다.
   */
  const pickSearched = useCallback(
    (p: Place) => {
      setPinned(p);
      setMarker(null);
      setSelectedPlaceId(p.id);
      focus(p.lat, p.lng, 250);
      setSheetOpen(false);
    },
    [focus],
  );

  const handleSelectPlace = useCallback(
    (p: Place) => {
      setMarker(null);
      setSelectedPlaceId((id) => {
        if (id === p.id) return null;
        focus(p.lat, p.lng, 350);
        revealMap();
        return p.id;
      });
    },
    [revealMap, focus],
  );

  const selectMedical = useCallback(
    (m: MedicalPlace) => {
      if (m.lat == null || m.lng == null) return;
      const pid = `med:${m.id}`;
      setMarker(null);
      setSelectedPlaceId((cur) => {
        if (cur === pid) return null;
        const synthetic: Place = {
          id: pid,
          name: m.name,
          category: m.kind === "pharmacy" ? "PM9" : "HP8",
          categoryName: m.category || (m.kind === "pharmacy" ? "약국" : "병·의원"),
          phone: m.phone,
          address: m.address,
          roadAddress: m.address,
          lat: m.lat!,
          lng: m.lng!,
          distance: null,
          url: "",
        };
        setPinned(synthetic);
        focus(m.lat!, m.lng!, 250);
        revealMap();
        return pid;
      });
    },
    [focus, revealMap],
  );

  const selectFactory = useCallback(
    (f: FactoryItem) => {
      if (f.lat == null || f.lng == null) return;
      const existing = placeList.find(
        (p) => p.category === "MFG" && p.name === f.name,
      );
      if (existing) {
        handleSelectPlace(existing);
        return;
      }
      const pid = `fac:live:${f.name}`;
      const detail = [
        f.industry,
        f.employees ? `종업원 ${f.employees.toLocaleString("ko-KR")}명` : "",
        f.product,
      ]
        .filter(Boolean)
        .join(" · ");
      const synthetic: Place = {
        id: pid,
        name: f.name,
        category: "MFG",
        categoryName: detail || "공장",
        phone: "",
        address: f.address,
        roadAddress: f.address,
        lat: f.lat,
        lng: f.lng,
        distance: null,
        url: "",
      };
      setPinned(synthetic);
      setMarker(null);
      setSelectedPlaceId(pid);
      focus(f.lat, f.lng, 300);
      revealMap();
    },
    [placeList, handleSelectPlace, focus, revealMap],
  );

  const selectStop = useCallback(
    (stop: BusStop) => {
      setSelectedPlaceId(null);
      setMarker((cur) => {
        if (cur?.kind === "stop" && cur.stop.stationId === stop.stationId) return null;
        focus(stop.lat, stop.lng, 280);
        revealMap();
        return { kind: "stop", stop };
      });
    },
    [focus, revealMap],
  );

  const selectIncident = useCallback(
    (incident: Incident) => {
      setSelectedPlaceId(null);
      setMarker((cur) => {
        if (cur?.kind === "incident" && cur.incident.id === incident.id) return null;
        if (incident.lat != null && incident.lng != null) focus(incident.lat, incident.lng, 500);
        revealMap();
        return { kind: "incident", incident };
      });
    },
    [focus, revealMap],
  );

  const selectCctv = useCallback(
    (cctv: Cctv) => {
      setSelectedPlaceId(null);
      setMarker((cur) => {
        if (cur?.kind === "cctv" && cur.cctv.id === cctv.id) return null;
        focus(cctv.lat, cctv.lng, 500);
        revealMap();
        return { kind: "cctv", cctv };
      });
    },
    [focus, revealMap],
  );

  const selectEmergency = useCallback(
    (room: EmergencyRoom) => {
      setSelectedPlaceId(null);
      setMarker((cur) => {
        if (cur?.kind === "emergency" && cur.room.id === room.id) return null;
        focus(room.lat, room.lng, 600);
        revealMap();
        return { kind: "emergency", room };
      });
    },
    [focus, revealMap],
  );

  const selectLandmark = useCallback(
    (landmark: LandmarkItem) => {
      setSelectedPlaceId(null);
      setMarker((cur) => {
        if (cur?.kind === "landmark" && cur.landmark.name === landmark.name) return null;
        focus(landmark.lat, landmark.lng, 450);
        revealMap();
        return { kind: "landmark", landmark };
      });
    },
    [focus, revealMap],
  );

  const selectEv = useCallback(
    (station: EvStation) => {
      setSelectedPlaceId(null);
      setMarker((cur) => {
        if (cur?.kind === "ev" && cur.station.id === station.id) return null;
        focus(station.lat, station.lng, 320);
        revealMap();
        return { kind: "ev", station };
      });
    },
    [focus, revealMap],
  );

  const selectShelter = useCallback(
    (shelter: ShelterItem) => {
      setSelectedPlaceId(null);
      setMarker((cur) => {
        if (cur?.kind === "shelter" && cur.shelter.id === shelter.id) return null;
        focus(shelter.lat, shelter.lng, 350);
        revealMap();
        return { kind: "shelter", shelter };
      });
    },
    [focus, revealMap],
  );

  const selectLibrary = useCallback(
    (library: LibraryItem) => {
      if (library.lat == null || library.lng == null) return;
      const lat = library.lat;
      const lng = library.lng;
      setSelectedPlaceId(null);
      setMarker((cur) => {
        if (cur?.kind === "library" && cur.library.id === library.id) return null;
        focus(lat, lng, 350);
        revealMap();
        return { kind: "library", library };
      });
    },
    [focus, revealMap],
  );

  const selectCurrencyMerchant = useCallback(
    (merchant: LocalCurrencyMerchant) => {
      setSelectedPlaceId(null);
      setMarker((cur) => {
        if (cur?.kind === "currency" && cur.merchant.id === merchant.id) return null;
        if (merchant.lat != null && merchant.lng != null) {
          focus(merchant.lat, merchant.lng, 280);
        }
        revealMap();
        return { kind: "currency", merchant };
      });
    },
    [focus, revealMap],
  );

  const selectAircraft = useCallback(
    (a: Aircraft) => {
      setSelectedPlaceId(null);
      setMarker((cur) => {
        if (cur?.kind === "aircraft" && cur.aircraft.icao === a.icao) return null;
        focus(a.lat, a.lng, 1600);
        revealMap();
        return { kind: "aircraft", aircraft: a };
      });
    },
    [focus, revealMap],
  );

  const focusClosestFlight = useCallback(() => {
    const first = liveAircraft[0];
    if (!first) return;
    setSelectedPlaceId(null);
    setMarker({ kind: "aircraft", aircraft: first });
    focus(first.lat, first.lng, 2800);
    revealMap();
  }, [liveAircraft, focus, revealMap]);

  const focusSavedStop = useCallback(
    (st: SavedStop) => {
      const live = transit.data?.data.stops.find((s) => s.stationId === st.stationId);
      const stop: BusStop = live ?? {
        stationId: st.stationId,
        name: st.name,
        mobileNo: st.mobileNo,
        lat: st.lat,
        lng: st.lng,
        distance: null,
        arrivals: [],
      };
      setSelectedPlaceId(null);
      setMarker({ kind: "stop", stop });
      focus(st.lat, st.lng, 260);
      revealMap();
    },
    [transit.data, focus, revealMap],
  );

  const handleToggleHomeDong = useCallback(
    (name: string) => {
      setHomeDong(homeDong === name ? null : name);
    },
    [homeDong],
  );

  const goToHomeDong = useCallback(() => {
    if (!homeDong) return;
    const box = DONG_BBOX[homeDong];
    if (box) setFitBounds({ ...box });
    setActiveDong(homeDong);
    revealMap();
  }, [homeDong, revealMap]);

  const toggleBusTrack = useCallback((rid: string, name: string) => {
    setTracked((cur) => (cur?.id === rid ? null : { id: rid, name }));
  }, []);

  const toggleBusAlert = useCallback(
    (stop: BusStop, routeId: string, routeName: string, predictSec: number) => {
      setFiredAlert(null);
      setBusAlert((cur) => {
        if (cur?.stationId === stop.stationId && cur?.routeId === routeId) return null;
        return {
          stationId: stop.stationId,
          stationName: stop.name,
          routeId,
          routeName,
          thresholdSec: predictSec > 180 ? 180 : 60,
          setAt: Date.now(),
        };
      });
    },
    [],
  );

  const markerId =
    marker?.kind === "stop"
      ? `stop:${marker.stop.stationId}`
      : marker?.kind === "incident"
        ? `incident:${marker.incident.id}`
        : marker?.kind === "cctv"
          ? `cctv:${marker.cctv.id}`
          : marker?.kind === "emergency"
            ? `emergency:${marker.room.id}`
            : marker?.kind === "landmark"
              ? `landmark:${marker.landmark.name}`
              : marker?.kind === "ev"
                ? `ev:${marker.station.id}`
                : marker?.kind === "shelter"
                  ? `shelter:${marker.shelter.id}`
                  : marker?.kind === "library"
                    ? `library:${marker.library.id}`
                    : marker?.kind === "currency"
                      ? `currency:${marker.merchant.id}`
                      : null;

  const hasPlaceFilter = filterPlaceCategories.length > 0;
  const basePlaces = useMemo(() => {
    if (!def?.layers.places && !hasPlaceFilter) return NO_PLACES;
    if (def?.layers.places) return placeList;
    const allowed = new Set<CategoryKey>(filterPlaceCategories);
    return placeList.filter((p) => allowed.has(p.category));
  }, [def, hasPlaceFilter, placeList, filterPlaceCategories]);

  const mapPlaces = useMemo(() => {
    // '병원' 필터가 켜져 있으면 야간·주말에도 국립중앙의료원 의왕 병·의원 전체를 함께 표시한다
    let sourcePlaces = basePlaces;
    if (activeFilters.includes("hospital")) {
      const nmcHospitals: Place[] = (medical.data?.data.places ?? [])
        .filter((m) => m.kind === "hospital" && m.lat != null && m.lng != null)
        .map((m) => ({
          id: `med:${m.id}`,
          name: m.name,
          category: "HP8",
          categoryName: m.category || "병·의원",
          phone: m.phone,
          address: m.address,
          roadAddress: m.address,
          lat: m.lat!,
          lng: m.lng!,
          distance: null,
          url: "",
        }));
      if (nmcHospitals.length > 0) {
        const seenNames = new Set(nmcHospitals.map((h) => h.name));
        sourcePlaces = [
          ...nmcHospitals,
          ...basePlaces.filter((p) => !seenNames.has(p.name)),
        ];
      }
    }
    // 한 종류만 고르면 지도도 그것만 남긴다
    let narrowed = only ? sourcePlaces.filter((p) => p.category === only) : sourcePlaces;
    if (mode === "dong" && industryFilter) {
      narrowed = narrowed.filter(
        (p) => p.category !== "MFG" || industryGroup(p.categoryName).id === industryFilter,
      );
    }
    // 검색·목록에서 고른 곳은 좁히기와 무관하게 남긴다
    return pinned && !narrowed.some((p) => p.id === pinned.id)
      ? [...narrowed, pinned]
      : narrowed;
  }, [basePlaces, activeFilters, medical.data, pinned, only, mode, industryFilter]);

  const selectedPlace = useMemo(
    () =>
      mapPlaces.find((p) => p.id === selectedPlaceId) ??
      placeList.find((p) => p.id === selectedPlaceId) ??
      (pinned?.id === selectedPlaceId ? pinned : null),
    [mapPlaces, placeList, selectedPlaceId, pinned],
  );

  /** 화면 아래에 카드가 떠 있는가 — 범례를 비켜 주는 판단에 쓴다 */
  const bottomCard = !!(selectedPlaceId || marker);

  const showTrafficLayer = !!def?.layers.traffic || effectiveLayers.traffic;
  const showCctvLayer = !!def?.layers.cctv || effectiveLayers.cctv;
  const showIncidentsLayer = !!def?.layers.incidents || effectiveLayers.traffic;

  const mapIncidents = showIncidentsLayer
    ? (traffic.data?.data.incidents ?? NO_INCIDENTS)
    : NO_INCIDENTS;
  const mapStops = useMemo(() => {
    if (!busLayerActive) return NO_STOPS;
    const base = allBusStops.data?.data.stops;
    const live = transit.data?.data.stops;
    if (!base?.length) return live ?? NO_STOPS;
    if (!live?.length) return base;
    const liveMap = new Map(live.map((s) => [s.stationId, s]));
    return base.map((s) => {
      const hit = liveMap.get(s.stationId);
      return hit ? { ...s, arrivals: hit.arrivals, distance: hit.distance } : s;
    });
  }, [busLayerActive, allBusStops.data, transit.data]);

  /**
   * 도로 소통상태.
   *
   * 형상은 하루가 지나도 그대로라 한 번만 받는다. 속도는 45초마다 오지만
   * 7KB 남짓이다. 둘을 여기서 맞물려 그릴 조각을 만든다.
   */
  const roads = useSWR<ApiEnvelope<RoadsPayload>>(
    showTrafficLayer ? "/api/roads" : null,
    swrFetcher,
    { revalidateOnFocus: false, revalidateIfStale: false, dedupingInterval: 6 * 60 * 60_000 },
  );
  const needCctvCatalog =
    showCctvLayer || effectiveLayers.underpasses || marker?.kind === "underpass";
  const cctv = useSWR<ApiEnvelope<CctvPayload>>(
    needCctvCatalog ? "/api/cctv" : null,
    swrFetcher,
    // 카메라 위치는 바뀌지 않는다. 영상만 카드에서 따로 갱신한다.
    { revalidateOnFocus: false, dedupingInterval: 30 * 60_000 },
  );
  const allCctvs = cctv.data?.data.cameras ?? NO_CCTVS;
  const mapCctvs = showCctvLayer ? allCctvs : NO_CCTVS;

  const trafficSegments = useMemo(() => {
    if (!showTrafficLayer) return NO_SEGMENTS;
    const ways = roads.data?.data.roads;
    const speeds = traffic.data?.data.speeds;
    if (!ways?.length || !speeds?.length) return NO_SEGMENTS;
    return buildSegments(ways, speeds);
  }, [showTrafficLayer, roads.data, traffic.data]);
  const mapLandmarks = mode === null && activeFilters.length === 0 ? LANDMARKS : NO_LANDMARKS;
  /*
   * 의왕시 107개 전체 노선의 정적 OSM 도로 선형(/geo/uiwang-bus-routes.json)을 즉시 로드해
   * GBIS 일일 한도(code 22)·48노선 상한과 무관하게 첫 프레임부터 모든 버스가 도로 위를 주행하게 한다.
   * 카탈로그에 없는 외부 노선만 /api/bus-route 로 보조 조회한다.
   */
  const staticBusRoutePaths = useSWR<{ routes?: Record<string, RouteSegments> }>(
    "/geo/uiwang-bus-routes.json",
    async (url: string) => {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json()) as { routes?: Record<string, RouteSegments> };
    },
    {
      revalidateOnFocus: false,
      revalidateIfStale: false,
      dedupingInterval: 24 * 60 * 60_000,
    },
  );
  const staticPathsReady = Boolean(staticBusRoutePaths.data || staticBusRoutePaths.error);

  const missingRouteIds = useMemo(() => {
    if (!staticPathsReady) return "";
    const catalog = staticBusRoutePaths.data?.routes;
    const active = effectiveBusRoutes.filter((r) => r.positions.length > 0);
    const ids = new Set<string>();
    for (const r of active) {
      if (r.routeId && !catalog?.[r.routeId]?.length) ids.add(r.routeId);
    }
    if (tracked?.id && !catalog?.[tracked.id]?.length) ids.add(tracked.id);
    return [...ids].sort().slice(0, 120).join(",");
  }, [staticPathsReady, staticBusRoutePaths.data, tracked, effectiveBusRoutes]);

  const busRoutePaths = useSWR<ApiEnvelope<{ paths: Record<string, RouteSegments> }>>(
    missingRouteIds ? `/api/bus-route?routeIds=${missingRouteIds}` : null,
    swrFetcher,
    {
      keepPreviousData: true,
      revalidateOnFocus: false,
      revalidateIfStale: false,
      dedupingInterval: 12 * 60 * 60_000,
    },
  );

  const mergedBusPaths = useMemo<Record<string, RouteSegments>>(() => {
    const base = staticBusRoutePaths.data?.routes;
    const extra = busRoutePaths.data?.data.paths;
    if (!base && !extra) return NO_PATHS;
    if (!extra || Object.keys(extra).length === 0) return base ?? NO_PATHS;
    if (!base) return extra;
    return { ...base, ...extra };
  }, [staticBusRoutePaths.data, busRoutePaths.data]);

  // 버스 번호를 눌러 경로를 볼 때도 다른 버스를 모두 유지하고, 해당 노선의 최신 스냅샷만 부드럽게 병합한다
  const mapBusPositions = useMemo(() => {
    const fleet = effectiveBusRoutes;
    if (!tracked) return fleet;
    const fresh =
      busPositions.data?.ok &&
      busPositions.data.data.routeId === tracked.id &&
      busPositions.data.data.positions.length > 0
        ? busPositions.data.data
        : null;
    if (!fresh) return fleet;
    if (fleet.length === 0) return [fresh];
    const exists = fleet.some((r) => r.routeId === fresh.routeId);
    return exists ? fleet.map((r) => (r.routeId === fresh.routeId ? fresh : r)) : [...fleet, fresh];
  }, [tracked, busPositions.data, effectiveBusRoutes]);

  const showMedicalLayer = mode === "medical" || effectiveLayers.medical;
  const medicalMarkers = useMemo(
    () =>
      showMedicalLayer
        ? (medical.data?.data.places ?? []).filter(
            (p) => p.openNow === true && p.lat != null && p.lng != null,
          )
        : NO_MEDICAL,
    [showMedicalLayer, medical.data],
  );

  const emergencyMarkers = useMemo(
    () => (showMedicalLayer ? (emergency.data?.data.rooms ?? NO_EMERGENCY) : NO_EMERGENCY),
    [showMedicalLayer, emergency.data],
  );
  const trackedRoutePath = useMemo(
    () => (tracked ? (mergedBusPaths[tracked.id] ?? null) : null),
    [tracked, mergedBusPaths],
  );

  const showEvLayer = mode === "transit" || (is3d && effectiveLayers.ev);
  const evMarkers = useMemo(
    () => (showEvLayer ? (evChargers.data?.data.stations ?? NO_EV) : NO_EV),
    [showEvLayer, evChargers.data],
  );

  const showShelterLayer =
    mode === "weather" || (is3d && activeFilters.includes("aed"));
  const shelterMarkers = useMemo(
    () => (showShelterLayer ? (shelters.data?.data.shelters ?? NO_SHELTERS) : NO_SHELTERS),
    [showShelterLayer, shelters.data],
  );

  const showLibraryLayer = mode === "life" || effectiveLayers.library;
  const libraryMarkers = useMemo(
    () => (showLibraryLayer ? (libraries.data?.data.libraries ?? NO_LIBRARIES) : NO_LIBRARIES),
    [showLibraryLayer, libraries.data],
  );

  const factoryMarkers = useMemo(() => {
    if (!is3d || !effectiveLayers.factories) return NO_FACTORIES;
    const list = factories.data?.data.factories ?? NO_FACTORIES;
    if (mode === "dong" && industryFilter) {
      return list.filter((f) => industryGroup(f.industry).id === industryFilter);
    }
    return list;
  }, [is3d, effectiveLayers.factories, factories.data, mode, industryFilter]);

  const showCurrencyLayer = is3d && activeFilters.includes("currency");
  const currencyMarkers = useMemo(
    () => (showCurrencyLayer ? (localCurrency.data?.data.merchants ?? NO_CURRENCY) : NO_CURRENCY),
    [showCurrencyLayer, localCurrency.data],
  );

  const filterCounts = useMemo<Partial<Record<MapFilterId, number>>>(() => {
    const byCat: Partial<Record<CategoryKey, number>> = {};
    for (const p of mapPlaces) {
      byCat[p.category] = (byCat[p.category] ?? 0) + 1;
    }
    const liveBuses = mapBusPositions.reduce((s, r) => s + r.positions.length, 0);
    return {
      food: byCat.FD6 ?? 0,
      cafe: byCat.CE7 ?? 0,
      hospital: Math.max(byCat.HP8 ?? 0, medicalMarkers.length + emergencyMarkers.length),
      aed: (byCat.AED ?? 0) + shelterMarkers.length,
      childcare: byCat.KIDS ?? 0,
      gov: (byCat.PO3 ?? 0) + (byCat.KIOSK ?? 0),
      parkWc: (byCat.PARK ?? 0) + (byCat.WC ?? 0),
      parkingEv: (byCat.PKG ?? 0) + evMarkers.length,
      currency: currencyMarkers.length,
      school: byCat.SC4 ?? 0,
      mart: byCat.MT1 ?? 0,
      library: libraryMarkers.length,
      transit: liveBuses > 0 ? liveBuses : mapStops.length,
      futureRail: UIWANG_FUTURE_STATION_COUNT,
      devZones: UIWANG_DEV_ZONES.length,
      underpasses: UIWANG_UNDERPASSES.length,
      trails: UIWANG_TRAILS.length,
      traffic: trafficSegments.length + mapIncidents.length,
      cctv: mapCctvs.length,
    };
  }, [
    mapPlaces,
    medicalMarkers,
    emergencyMarkers,
    shelterMarkers,
    evMarkers,
    currencyMarkers,
    libraryMarkers,
    mapBusPositions,
    mapStops,
    trafficSegments,
    mapIncidents,
    mapCctvs,
  ]);

  const filterLoadingMap = useMemo<Partial<Record<MapFilterId, boolean>>>(
    () => ({
      food: places.isLoading || places.isValidating,
      cafe: places.isLoading || places.isValidating,
      gov: places.isLoading || places.isValidating,
      childcare: places.isLoading || places.isValidating,
      aed: places.isLoading || shelters.isLoading,
      parkWc: places.isLoading || places.isValidating,
      parkingEv: places.isLoading || evChargers.isLoading,
      currency: localCurrency.isLoading,
      school: places.isLoading || places.isValidating,
      mart: places.isLoading || places.isValidating,
      hospital: places.isLoading && medical.isLoading,
      library: libraries.isLoading,
      transit: effectiveBusRoutes.length === 0 && busFleet.isLoading && allBusStops.isLoading,
      traffic: traffic.isLoading || roads.isLoading,
      cctv: cctv.isLoading,
    }),
    [
      places.isLoading,
      places.isValidating,
      shelters.isLoading,
      evChargers.isLoading,
      localCurrency.isLoading,
      medical.isLoading,
      libraries.isLoading,
      effectiveBusRoutes.length,
      busFleet.isLoading,
      allBusStops.isLoading,
      traffic.isLoading,
      roads.isLoading,
      cctv.isLoading,
    ],
  );

  const toggleLayer3d = useCallback((id: PublicLayerId) => {
    setLayers3d((prev) => ({ ...prev, [id]: !prev[id] }));
  }, []);

  /**
   * 다중 선택 카테고리 필터 토글:
   * 여러 필터를 동시에 켜서 함께 비교하거나, 개별적으로 끌 수 있다.
   */
  const handleToggleFilter = useCallback((id: MapFilterId) => {
    setOnly(null);
    setActiveFilters((cur) => {
      const turningOff = cur.includes(id);
      if (turningOff && id === "futureRail") {
        setMarker((m) => (m?.kind === "futureRail" ? null : m));
      }
      if (turningOff && id === "trails") {
        setMarker((m) => (m?.kind === "trail" ? null : m));
      }
      if (turningOff && id === "devZones") {
        setMarker((m) => (m?.kind === "devZone" ? null : m));
      }
      if (turningOff && id === "underpasses") {
        setMarker((m) => (m?.kind === "underpass" ? null : m));
      }
      return turningOff ? cur.filter((x) => x !== id) : [...cur, id];
    });
  }, []);

  const handleSoloFilter = useCallback((id: MapFilterId) => {
    setOnly(null);
    setActiveFilters((cur) =>
      cur.length === 1 && cur[0] === id ? DEFAULT_MAP_FILTERS : [id],
    );
  }, []);

  const handleApplyThemePreset = useCallback((filters: MapFilterId[]) => {
    setOnly(null);
    setActiveFilters(filters);
  }, []);

  const handleQuickPickHomeDong = useCallback(
    (dongName: string) => {
      setHomeDong(dongName);
      dismissOnboarding();
      const box = DONG_BBOX[dongName];
      if (box) setFitBounds({ ...box });
      setActiveDong(dongName);
      revealMap();
    },
    [revealMap],
  );

  const handleClearFilters = useCallback(() => {
    setOnly(null);
    setActiveFilters([]);
    setSelectedPlaceId(null);
    setMarker(null);
    setTracked(null);
  }, []);

  const handlePickBuilding = useCallback(
    (building: PickedBuilding) => {
      setSelectedPlaceId(null);
      setMarker({ kind: "building", building });
      setLayerPanelOpen(false);
      revealMap();
    },
    [revealMap],
  );

  const handleSelectFutureRailStation = useCallback(
    (st: FutureRailStation) => {
      enableFilter("futureRail");
      setSelectedPlaceId(null);
      setMarker({ kind: "futureRail", station: st, lineId: st.primaryLineId });
      setLayerPanelOpen(false);
      focus(st.lat, st.lng, 360);
      revealMap();
    },
    [enableFilter, focus, revealMap],
  );

  const handleSelectFutureRailLine = useCallback(
    (id: FutureRailLineId) => {
      enableFilter("futureRail");
      setSelectedPlaceId(null);
      setMarker({ kind: "futureRail", station: null, lineId: id });
      setLayerPanelOpen(false);
      const line = FUTURE_RAIL_LINE_MAP[id];
      if (line && line.path.length > 0) {
        const mid = line.path[Math.floor(line.path.length / 2)];
        focus(mid[0], mid[1], 720);
      }
      revealMap();
    },
    [enableFilter, focus, revealMap],
  );

  const handleSelectTrail = useCallback(
    (trail: UiwangTrail) => {
      enableFilter("trails");
      setSelectedPlaceId(null);
      setMarker({ kind: "trail", trail });
      setLayerPanelOpen(false);
      setCameraPreset((cur) => ({
        preset: {
          id: `trail-${trail.id}`,
          label: trail.shortName,
          emoji: trail.kind === "lake" ? "🏞️" : "⛰️",
          lat: trail.camera.lat,
          lng: trail.camera.lng,
          zoom: trail.camera.zoom,
          pitch: trail.camera.pitch,
          bearing: trail.camera.bearing,
        },
        seq: (cur?.seq ?? 0) + 1,
      }));
      revealMap();
    },
    [enableFilter, revealMap],
  );

  const handleSelectDevZone = useCallback(
    (zone: UiwangDevZone) => {
      enableFilter("devZones");
      setSelectedPlaceId(null);
      setMarker({ kind: "devZone", zone });
      setLayerPanelOpen(false);
      setCameraPreset((cur) => ({
        preset: {
          id: `dev-${zone.id}`,
          label: zone.shortName,
          emoji: "🏗️",
          lat: zone.camera.lat,
          lng: zone.camera.lng,
          zoom: zone.camera.zoom,
          pitch: zone.camera.pitch,
          bearing: zone.camera.bearing,
        },
        seq: (cur?.seq ?? 0) + 1,
      }));
      revealMap();
    },
    [enableFilter, revealMap],
  );

  const handleSelectUnderpass = useCallback(
    (underpass: UiwangUnderpass) => {
      enableFilter("underpasses");
      setSelectedPlaceId(null);
      setMarker({ kind: "underpass", underpass });
      setLayerPanelOpen(false);
      const center = getUnderpassCenter(underpass);
      const targetZoom = underpass.lengthM >= 800 ? 14.5 : underpass.lengthM >= 250 ? 15.5 : 16.2;
      const latOffset = underpass.lengthM >= 800 ? 0.0022 : underpass.lengthM >= 250 ? 0.0011 : 0.0006;
      setCameraPreset((cur) => ({
        preset: {
          id: `underpass-${underpass.id}`,
          label: underpass.shortName,
          emoji: "🚇",
          lat: center.lat - latOffset,
          lng: center.lng,
          zoom: targetZoom,
          pitch: 52,
          bearing: -18,
        },
        seq: (cur?.seq ?? 0) + 1,
      }));
      revealMap();
    },
    [enableFilter, revealMap],
  );

  const handleSelectPreset = useCallback((preset: CameraPreset) => {
    setCameraPreset((cur) => ({ preset, seq: (cur?.seq ?? 0) + 1 }));
    setLayerPanelOpen(false);
  }, []);

  const handleCyclePitch = useCallback(() => {
    const nextPitch = cameraPose.pitch < 20 ? 52 : cameraPose.pitch < 57 ? 62 : 0;
    setCameraCommand((cur) => ({ kind: "pitch", value: nextPitch, seq: (cur?.seq ?? 0) + 1 }));
  }, [cameraPose.pitch]);

  const handleResetNorth = useCallback(() => {
    setCameraCommand((cur) => ({ kind: "resetNorth", seq: (cur?.seq ?? 0) + 1 }));
  }, []);

  const handleWebGLFallback = useCallback((reason: string) => {
    setMapEngine("2d");
    setLocNotice(reason);
  }, []);

  // ── 시트 내용 ─────────────────────────────────────────
  const focusKioskFromGuide = (k: CivilKioskItem) => {
    enableFilter("gov");
    setOnly(null);
    const synthetic: Place = {
      id: k.id,
      name: k.name,
      category: "KIOSK",
      categoryName: `${k.open24h ? "24시간 연중무휴" : `평일 ${k.weekdayHours}`} · ${k.spot}`,
      phone: "031-345-2114",
      address: k.address,
      roadAddress: k.address,
      lat: k.lat,
      lng: k.lng,
      distance: null,
      url: "https://www.gov.kr/mw/AA090NoManMinwonView.do",
    };
    setPinned(synthetic);
    setMarker(null);
    setSelectedPlaceId(k.id);
    focus(k.lat, k.lng, 280);
    revealMap();
  };

  const focusChildcareFromGuide = (c: ChildcareItem) => {
    enableFilter("childcare");
    setOnly(null);
    const synthetic: Place = {
      id: c.id,
      name: c.name,
      category: "KIDS",
      categoryName: [c.subType, c.capacity ? `정원 ${c.capacity}명` : "", c.note ?? ""]
        .filter(Boolean)
        .join(" · "),
      phone: c.phone,
      address: c.address,
      roadAddress: c.address,
      lat: c.lat,
      lng: c.lng,
      distance: null,
      url: c.homepage ?? "",
    };
    setPinned(synthetic);
    setMarker(null);
    setSelectedPlaceId(c.id);
    focus(c.lat, c.lng, 300);
    revealMap();
  };

  const card = (id: CardId) => {
    switch (id) {
      case "settler":
        return (
          <NewResidentPanel
            key={id}
            onShowKiosks={() => {
              setActiveFilters(["gov"]);
              setOnly("KIOSK");
              setFitBounds({ ...UIWANG_BBOX });
              revealMap();
            }}
            onFocusKiosk={focusKioskFromGuide}
            onShowChildcare={() => {
              setOnly(null);
              setActiveFilters(["childcare", "school", "library", "parkWc"]);
              setFitBounds({ ...UIWANG_BBOX });
              revealMap();
            }}
            onFocusChildcare={focusChildcareFromGuide}
            onShowParkingEv={() => {
              setOnly(null);
              setActiveFilters(["parkingEv", "traffic"]);
              setFitBounds({ ...UIWANG_BBOX });
              revealMap();
            }}
            onShowCurrency={() => {
              setOnly(null);
              enableFilter("currency");
              revealMap();
            }}
            onOpenWaste={() => {
              setMode("waste");
              setSheetOpen(true);
            }}
          />
        );
      case "emergency":
        return (
          <EmergencyPanel
            key={id}
            res={emergency.data}
            isLoading={emergency.isLoading}
            error={emergency.error}
            onFocus={selectEmergency}
          />
        );
      case "weather":
        return (
          <WeatherPanel
            key={id}
            res={weather.data}
            air={air.data?.ok ? air.data.data : null}
            isLoading={weather.isLoading}
            error={weather.error}
          />
        );
      case "air":
        return (
          <AirPanel
            key={id}
            res={air.data}
            isLoading={air.isLoading}
            error={air.error}
          />
        );
      case "shelter":
        return (
          <ShelterPanel
            key={id}
            res={shelters.data}
            isLoading={shelters.isLoading}
            error={shelters.error}
            onSelect={selectShelter}
          />
        );
      case "medical":
        return (
          <MedicalPanel
            key={id}
            res={medical.data}
            isLoading={medical.isLoading}
            error={medical.error}
            onSelect={selectMedical}
            onShowAedMap={() => {
              setOnly(null);
              setActiveFilters(["hospital", "aed"]);
              setFitBounds({ ...UIWANG_BBOX });
              revealMap();
            }}
          />
        );
      case "subway":
        return (
          <SubwayPanel
            key={id}
            res={effectiveSubway}
            isLoading={!effectiveSubway && subway.isLoading}
            error={subway.error}
            onFocusStation={(lat, lng) => {
              focus(lat, lng, 320);
              revealMap();
            }}
          />
        );
      case "traffic":
        return (
          <TrafficPanel
            key={id}
            res={traffic.data}
            isLoading={traffic.isLoading}
            error={traffic.error}
            onSelectIncident={selectIncident}
            onFocusCorridor={(lat, lng, spanM) => {
              enableFilter("traffic");
              focus(lat, lng, spanM ?? 1400);
              revealMap();
            }}
          />
        );
      case "ev":
        return (
          <EvChargersPanel
            key={id}
            res={evChargers.data}
            isLoading={evChargers.isLoading}
            error={evChargers.error}
            onSelect={selectEv}
          />
        );
      case "cctv":
        return (
          <CctvPanel
            key={id}
            res={cctv.data}
            isLoading={cctv.isLoading}
            error={cctv.error}
            activeCctvId={marker?.kind === "cctv" ? marker.cctv.id : null}
            onSelect={(c) => {
              selectCctv(c);
              focus(c.lat, c.lng, 500);
            }}
          />
        );
      case "transit":
        return (
          <TransitPanel
            key={id}
            res={transit.data}
            isLoading={transit.isLoading}
            error={transit.error}
            liveRoutes={effectiveBusRoutes}
            totalBusStops={allBusStops.data?.data.stops.length ?? 0}
            onSelectStop={selectStop}
            trackedRouteId={tracked?.id ?? null}
            onTrackRoute={(rid, name) => {
              toggleBusTrack(rid, name);
              revealMap();
            }}
            busAlert={busAlert}
            onToggleAlert={toggleBusAlert}
            savedStops={savedStops}
            onFocusSavedStop={focusSavedStop}
            onToggleSaveStop={toggleSavedStop}
            onRemoveSavedStop={removeSavedStop}
          />
        );
      case "currency":
        return (
          <LocalCurrencyPanel
            key={id}
            res={localCurrency.data}
            isLoading={localCurrency.isLoading}
            error={localCurrency.error}
            defaultCategory={mode === "food" ? "food" : "all"}
            onSelect={selectCurrencyMerchant}
          />
        );
      case "libraries":
        return (
          <LibrariesPanel
            key={id}
            res={libraries.data}
            isLoading={libraries.isLoading}
            error={libraries.error}
            onSelect={selectLibrary}
          />
        );
      case "waste":
        return <WastePanel key={id} />;
      case "compare":
        return (
          <DongComparePanel
            key={id}
            medical={medical.data}
            factories={factories.data}
            evChargers={evChargers.data}
            activeDong={activeDong}
            onSelectDong={toggleDong}
          />
        );
      case "industry":
        return (
          <IndustryPanel
            key={id}
            res={factories.data}
            isLoading={factories.isLoading}
            error={factories.error}
            onSelectDong={toggleDong}
            activeDong={activeDong}
            activeGroup={industryFilter}
            onSelectGroup={(g) => {
              setIndustryFilter(g);
              if (g) revealMap();
            }}
            onFocusFactory={selectFactory}
          />
        );
      case "population":
        return (
          <PopulationPanel
            key={id}
            onSelectDong={toggleDong}
            activeDong={activeDong}
            homeDong={homeDong}
            onToggleHomeDong={handleToggleHomeDong}
          />
        );
      case "history":
        return <HistoryPanel key={id} activeDong={activeDong} onSelectDong={toggleDong} />;
      case "notices":
        return (
          <NoticesPanel
            key={id}
            res={notices.data}
            isLoading={notices.isLoading}
            error={notices.error}
          />
        );
      case "news":
        return (
          <NewsPanel
            key={id}
            res={news.data}
            isLoading={news.isLoading}
            isValidating={news.isValidating}
            error={news.error}
            query={newsQuery}
            onQueryChange={setNewsQuery}
          />
        );
    }
  };

  /** 의왕 측정소 가운데 가장 나쁜 등급 — 조심하는 쪽으로 말한다 */
  const airGrade = overallGrade(air.data?.data.stations ?? []);

  /** 요약줄 칸 → 메뉴. 요약줄은 메뉴로 가는 지름길일 뿐, 따로 열리는 창이 없다 */
  const TAB_MODE: Record<InfoTab, ModeId> = {
    weather: "weather",
    air: "weather",
    news: "news",
    traffic: "transit",
    medical: "medical",
  };
  const openTab: InfoTab | null =
    mode === "weather"
      ? summaryWeatherTab
      : mode === "news"
        ? "news"
        : mode === "transit"
          ? "traffic"
          : mode === "medical"
            ? "medical"
            : null;
  const openFromSummary = (t: InfoTab) => {
    if (t === "weather" || t === "air") {
      if (mode === "weather" && sheetOpen && summaryWeatherTab !== t) {
        setSummaryWeatherTab(t);
        return;
      }
      setSummaryWeatherTab(t);
    }
    toggleMode(TAB_MODE[t]);
  };

  const liveWeatherNow = weather.data?.ok ? (weather.data.data.now ?? null) : null;
  const mapWeatherNow = useMemo<WeatherNow | null>(() => {
    if (weatherPreview === "live") return liveWeatherNow;
    const base: WeatherNow = liveWeatherNow ?? {
      temp: -1.5,
      humidity: 72,
      rain1h: 0,
      snow1h: 0,
      windSpeed: 2.2,
      windDir: 315,
      precipitation: "없음",
      sky: "흐림",
      observedAt: new Date().toISOString(),
    };
    if (weatherPreview === "snow") {
      return {
        ...base,
        precipitation: "눈",
        sky: "흐림",
        rain1h: 2.4,
        snow1h: 2.5,
        windSpeed: Math.max(base.windSpeed ?? 0, 2.4),
      };
    }
    return {
      ...base,
      precipitation: "비",
      sky: "흐림",
      rain1h: 6.5,
      snow1h: 0,
      windSpeed: Math.max(base.windSpeed ?? 0, 2.8),
    };
  }, [weatherPreview, liveWeatherNow]);

  const summary = (
    <SummaryStrip
      weather={weather.data}
      air={air.data}
      traffic={traffic.data}
      flights={flights.data}
      openTab={openTab}
      onOpenInfo={openFromSummary}
      onFocusFlight={focusClosestFlight}
    />
  );

  return (
    <div
      data-sheet-open={def && sheetOpen ? "true" : "false"}
      className="relative h-dvh overflow-hidden bg-[var(--bg)]"
    >
      {/*
        지도 — 화면 전체.
        isolate 로 지도 안의 겹침 순서를 이 상자 안에 가둔다. Leaflet 은 층마다
        z-index 200~1000 을 쓰는데, 가두지 않으면 그 층들이 상단 바(z-40)와
        메뉴 위로 올라와 화면에 지도만 남는다.
      */}
      <div className="dots absolute inset-0 isolate">
        {is3d ? (
          <Map3D
            center={center}
            level={level}
            places={mapPlaces}
            incidents={mapIncidents}
            busStops={mapStops}
            medicalOpen={medicalMarkers}
            emergencyRooms={emergencyMarkers}
            busPositions={mapBusPositions}
            busPaths={mergedBusPaths}
            trackedRoutePath={trackedRoutePath}
            landmarks={mapLandmarks}
            evStations={evMarkers}
            shelters={shelterMarkers}
            libraries={libraryMarkers}
            factories={factoryMarkers}
            localCurrency={currencyMarkers}
            subway={effectiveSubway?.ok ? effectiveSubway.data : null}
            trafficSegments={trafficSegments}
            me={me && me.inUiwang ? { lat: me.lat, lng: me.lng } : null}
            cctvs={mapCctvs}
            activeDong={activeDong}
            dongFactoryCounts={dongFactoryCounts}
            dongEvCounts={dongEvCounts}
            fitBounds={fitBounds}
            dimOutside={!def?.layers.places && !def?.layers.bus}
            sheetOpen={!!def && sheetOpen}
            selectedPlaceId={selectedPlaceId}
            activeLayers={effectiveLayers}
            dong3dMetric={dong3dMetric}
            quality={quality3d}
            lightingMood={lightingMood}
            airGrade={airGrade}
            weatherPrecip={mapWeatherNow?.precipitation ?? null}
            weatherNow={mapWeatherNow}
            aircraft={liveAircraft}
            cameraPreset={cameraPreset}
            cameraCommand={cameraCommand}
            focusTarget={focusTarget}
            pickedBuilding={marker?.kind === "building" ? marker.building : null}
            selectedFutureRailLineId={
              marker?.kind === "futureRail"
                ? (marker.station?.primaryLineId ?? marker.lineId ?? null)
                : null
            }
            selectedFutureRailStationId={
              marker?.kind === "futureRail" ? (marker.station?.id ?? null) : null
            }
            selectedTrailId={marker?.kind === "trail" ? marker.trail.id : null}
            selectedDevZoneId={marker?.kind === "devZone" ? marker.zone.id : null}
            selectedUnderpassId={marker?.kind === "underpass" ? marker.underpass.id : null}
            onSelectPlace={handleSelectPlace}
            onSelectMedical={selectMedical}
            onSelectEmergency={selectEmergency}
            onSelectLandmark={selectLandmark}
            onSelectEv={selectEv}
            onSelectShelter={selectShelter}
            onSelectLibrary={selectLibrary}
            onSelectCurrency={selectCurrencyMerchant}
            onSelectFactory={selectFactory}
            onSelectDong={(name) => toggleDong({ name })}
            onSelectSubway={() => {
              setMode("transit");
              setSheetOpen(true);
            }}
            onSelectBus={toggleBusTrack}
            onSelectAircraft={selectAircraft}
            onSelectFutureRailStation={handleSelectFutureRailStation}
            onSelectFutureRailLine={handleSelectFutureRailLine}
            onSelectTrail={handleSelectTrail}
            onSelectDevZone={handleSelectDevZone}
            onSelectUnderpass={handleSelectUnderpass}
            onClearTrack={clearTracked}
            onSelectStop={selectStop}
            onSelectIncident={selectIncident}
            onSelectCctv={selectCctv}
            onPickBuilding={handlePickBuilding}
            onMapMoved={setCenter}
            onBoundsChanged={onBoundsChanged}
            onViewFitted={(c, lv) => {
              setCenter(c);
              setLevel(lv);
            }}
            onCameraPose={setCameraPose}
            onWebGLFallback={handleWebGLFallback}
          />
        ) : (
          <KakaoMap
            appKey={appKey}
            center={center}
            level={level}
            places={mapPlaces}
            incidents={mapIncidents}
            busStops={mapStops}
            medicalOpen={medicalMarkers}
            emergencyRooms={emergencyMarkers}
            busPositions={mapBusPositions}
            busPaths={mergedBusPaths}
            trackedRoutePath={trackedRoutePath}
            landmarks={mapLandmarks}
            evStations={evMarkers}
            shelters={shelterMarkers}
            libraries={libraryMarkers}
            showBoundary
            activeDong={activeDong}
            trafficSegments={trafficSegments}
            showTrafficOverlay={showTrafficLayer}
            me={me && me.inUiwang ? { lat: me.lat, lng: me.lng } : null}
            cctvs={mapCctvs}
            onSelectCctv={selectCctv}
            fitBounds={fitBounds}
            dimOutside={!def?.layers.places && !def?.layers.bus}
            selectedPlaceId={selectedPlaceId}
            selectedMarkerId={markerId}
            onSelectPlace={handleSelectPlace}
            onSelectMedical={selectMedical}
            onSelectEmergency={selectEmergency}
            onSelectLandmark={selectLandmark}
            onSelectEv={selectEv}
            onSelectShelter={selectShelter}
            onSelectLibrary={selectLibrary}
            onSelectBus={toggleBusTrack}
            onClearTrack={clearTracked}
            onSelectStop={selectStop}
            onSelectIncident={selectIncident}
            onMapMoved={setCenter}
            onBoundsChanged={onBoundsChanged}
            sheetOpen={!!def && sheetOpen}
            onViewFitted={(c, lv) => {
              setCenter(c);
              setLevel(lv);
            }}
          />
        )}
      </div>

      {/*
        상단 — 통합 검색창 + 직접 진입 버튼(뉴스·생활소식·의왕 정보) + 날씨·대기 + 지도 설정.
        별도 메뉴 드롭다운 없이 원하는 정보를 버튼 한 번으로 바로 열고 닫는다.
      */}
      <header className="pointer-events-none absolute inset-x-0 top-0 z-[45] px-2.5 pt-[calc(8px+env(safe-area-inset-top,0px))] sm:px-3 sm:pt-3">
        <div className="flex items-center gap-1.5 sm:gap-2">
          <UnifiedSearchBar
            center={center}
            liveBusRoutes={effectiveBusRoutes}
            busStops={allBusStops.data?.data.stops ?? NO_STOPS}
            cctvs={cctv.data?.data.cameras ?? NO_CCTVS}
            medicalPlaces={medical.data?.data.places ?? NO_MEDICAL}
            emergencyRooms={emergency.data?.data.rooms ?? NO_EMERGENCY}
            evStations={evChargers.data?.data.stations ?? NO_EV}
            libraries={libraries.data?.data.libraries ?? NO_LIBRARIES}
            shelters={shelters.data?.data.shelters ?? NO_SHELTERS}
            onResetHome={() => {
              setMode("news");
              setSheetOpen(true);
              setSelectedPlaceId(null);
              setMarker(null);
              setTracked(null);
              setPinned(null);
              setActiveDong(null);
              setLayerPanelOpen(false);
              setActiveFilters(DEFAULT_MAP_FILTERS);
              setFitBounds({ ...UIWANG_BBOX });
            }}
            onSelectPreset={handleSelectPreset}
            onTrackBus={(rid, name) => {
              enableFilter("transit");
              toggleBusTrack(rid, name);
              revealMap();
            }}
            onSelectStop={(st) => {
              enableFilter("transit");
              selectStop(st);
              focus(st.lat, st.lng, 320);
            }}
            onSelectCctv={(c) => {
              enableFilter("cctv");
              selectCctv(c);
              focus(c.lat, c.lng, 420);
            }}
            onSelectMedical={(p) => {
              enableFilter("hospital");
              selectMedical(p);
              if (p.lat != null && p.lng != null) focus(p.lat, p.lng, 350);
            }}
            onSelectEmergency={(room) => {
              enableFilter("hospital");
              selectEmergency(room);
              focus(room.lat, room.lng, 450);
            }}
            onSelectEv={(st) => {
              setMode("transit");
              selectEv(st);
              focus(st.lat, st.lng, 350);
            }}
            onSelectLibrary={(lib) => {
              enableFilter("library");
              selectLibrary(lib);
              if (lib.lat != null && lib.lng != null) focus(lib.lat, lib.lng, 380);
            }}
            onSelectShelter={(sh) => {
              setMode("weather");
              selectShelter(sh);
              focus(sh.lat, sh.lng, 380);
            }}
            onSelectDong={(name) => toggleDong({ name })}
            onSelectLandmark={(lm) => {
              selectLandmark(lm);
              focus(lm.lat, lm.lng, 420);
            }}
            onSelectFutureRailStation={handleSelectFutureRailStation}
            onSelectFutureRailLine={handleSelectFutureRailLine}
            onSelectTrail={handleSelectTrail}
            onSelectDevZone={handleSelectDevZone}
            onSelectUnderpass={handleSelectUnderpass}
            onPickPlace={pickSearched}
          />

          {/* 데스크톱 상단 정보 버튼: 뉴스 · 생활·전입 · 교통·1호선 · 응급·의료 · 의왕 정보 */}
          <nav
            aria-label="의왕 정보 패널"
            className="no-scrollbar pointer-events-auto hidden min-w-0 items-center gap-1 overflow-x-auto sm:flex lg:gap-1.5"
          >
            {INFO_BUTTONS.map((btn) => {
              const active = sheetOpen && mode === btn.id;
              const spec = MODE_ICON[btn.id];
              return (
                <button
                  key={btn.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleInfoMode(btn.id)}
                  title={btn.title}
                  className={`press flex h-11 shrink-0 items-center gap-1.5 rounded-[var(--radius-full)] px-2.5 text-[12.5px] font-extrabold transition sm:h-12 xl:px-3.5 xl:text-[13px] ${
                    active
                      ? "brand-fill border"
                      : "glass text-[var(--text)] hover:border-[var(--brand)]/45 hover:bg-[var(--surface)]"
                  }`}
                >
                  <span
                    aria-hidden
                    className="flex shrink-0 items-center"
                    style={active ? undefined : { color: spec.color }}
                  >
                    <Icon name={spec.name} size={15} strokeWidth={2} />
                  </span>
                  <span className="whitespace-nowrap">{btn.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
            {summary}

            <button
              type="button"
              onClick={() => setLayerPanelOpen((o) => !o)}
              title="지도 설정 (3D·2D · 건물 · 조명 · 화질)"
              aria-label="지도 설정"
              aria-expanded={layerPanelOpen}
              className={`press pointer-events-auto grid h-11 w-11 shrink-0 place-items-center rounded-[var(--radius-full)] sm:h-12 sm:w-12 ${
                layerPanelOpen ? "brand-fill shadow-sm" : "glass text-[var(--text)]"
              }`}
            >
              <Icon name="sliders" size={18} />
            </button>
          </div>
        </div>

        {/* 모바일 상단 정보 버튼: 뉴스 · 생활/전입 · 교통/1호선 · 응급/의료 · 의왕정보 · 날씨 (가로 스크롤 1-탭) */}
        <nav
          aria-label="의왕 정보 패널"
          className="scroll-fade-r no-scrollbar pointer-events-auto mt-1.5 flex items-center gap-1.5 overflow-x-auto pr-4 sm:hidden"
        >
          {INFO_BUTTONS.map((btn) => {
            const active = sheetOpen && mode === btn.id;
            const spec = MODE_ICON[btn.id];
            return (
              <button
                key={btn.id}
                type="button"
                aria-pressed={active}
                onClick={() => toggleInfoMode(btn.id)}
                title={btn.title}
                className={`press flex h-8 shrink-0 items-center justify-center gap-1 rounded-[var(--radius-full)] px-2.5 text-[12px] font-extrabold transition ${
                  active
                    ? "brand-fill border"
                    : "glass text-[var(--text)]"
                }`}
              >
                <span
                  aria-hidden
                  className="flex shrink-0 items-center"
                  style={active ? undefined : { color: spec.color }}
                >
                  <Icon name={spec.name} size={13.5} strokeWidth={2} />
                </span>
                <span className="whitespace-nowrap">{btn.label}</span>
              </button>
            );
          })}
          {(() => {
            const wNow = weather.data?.data.now;
            if (wNow?.temp == null && wNow?.humidity == null) return null;
            const wActive = sheetOpen && mode === "weather";
            const hInfo = humidityInfoFromPct(wNow?.humidity);
            return (
              <button
                type="button"
                aria-pressed={wActive}
                onClick={() => openFromSummary("weather")}
                title="실시간 날씨·습도·바람 상세 보기"
                className={`press tnum flex h-8 shrink-0 items-center gap-1 rounded-[var(--radius-full)] px-2.5 text-[11.5px] font-extrabold transition ${
                  wActive ? "brand-fill border" : "glass text-[var(--text)]"
                }`}
              >
                <Icon
                  name={weatherIconName(wNow?.sky ?? "", wNow?.precipitation ?? "없음")}
                  size={13}
                  strokeWidth={2}
                />
                {wNow?.temp != null && <span>{wNow.temp}°</span>}
                {wNow?.humidity != null && (
                  <span className="inline-flex items-center gap-0.5">
                    <span
                      aria-hidden
                      className="inline-flex"
                      style={wActive ? undefined : { color: hInfo.color }}
                    >
                      <Icon name="droplet" size={11.5} strokeWidth={2.1} />
                    </span>
                    <span>{Math.round(wNow.humidity)}%</span>
                  </span>
                )}
              </button>
            );
          })()}
        </nav>
      </header>

      {/* 검색창 바로 아래 단일 슬림 필터 독 (테마 피커 + 카테고리 필터) */}
      <QuickLayerBar
        activeFilters={activeFilters}
        onToggleFilter={handleToggleFilter}
        onSoloFilter={handleSoloFilter}
        onApplyPreset={handleApplyThemePreset}
        onClearFilters={handleClearFilters}
        counts={filterCounts}
        loadingMap={filterLoadingMap}
        dong3dOn={effectiveLayers.dong3d}
        dongMetric={dong3dMetric}
        onChangeDongMetric={setDong3dMetric}
        savedStopsCount={savedStops.length}
        onOpenSavedStops={() => {
          if (savedStops.length === 1) {
            enableFilter("transit");
            focusSavedStop(savedStops[0]);
          } else {
            setMode("transit");
            setSheetOpen(true);
          }
        }}
      />

      {/* 지도 설정 팝오버 (3D/2D · 글자 크기 · 표현 · 조명 · 날씨 효과 · 화질 · 도움말) */}
      <LayerControl3D
        open={layerPanelOpen}
        onClose={() => setLayerPanelOpen(false)}
        layers={effectiveLayers}
        onToggleLayer={toggleLayer3d}
        mood={lightingMood}
        onChangeMood={setLightingMood}
        quality={quality3d}
        onChangeQuality={setQuality3d}
        weatherPreview={weatherPreview}
        onChangeWeatherPreview={handleChangeWeatherPreview}
        mapEngine={mapEngine}
        onChangeMapEngine={(next) => {
          setMapEngine(next);
          setLayerPanelOpen(false);
        }}
        fontScale={fontScale}
        onChangeFontScale={setFontScale}
      />

      {/* 날씨 효과 미리보기 중 안내 및 실시간 복귀 배지 */}
      {is3d && weatherPreview !== "live" && !effectiveLayers.underpasses && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none absolute inset-x-0 top-[calc(134px+env(safe-area-inset-top,0px))] z-20 flex justify-center px-3 sm:top-[108px]"
        >
          <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-sky-300/45 bg-slate-900/82 px-3.5 py-1.5 text-[11.5px] font-bold text-sky-50 shadow-lg backdrop-blur-md">
            <Icon
              name={weatherPreview === "snow" ? "snowflake" : "cloudRain"}
              size={13.5}
              strokeWidth={2}
              className="shrink-0 text-sky-300"
            />
            <span>
              {weatherPreview === "snow" ? "눈·3D 설경 미리보기 중" : "비 효과 미리보기 중"}
            </span>
            <button
              type="button"
              onClick={() => setWeatherPreview("live")}
              className="press rounded-full bg-white/18 px-2.5 py-0.5 text-[11px] font-extrabold text-white transition hover:bg-white/28"
            >
              실시간 복귀
            </button>
          </div>
        </div>
      )}

      {/* 맨 아래 가운데: 방문자 수 · 빌드 버전 (지도 조작을 막지 않는다) */}
      <BuildBadge className="absolute bottom-[calc(env(safe-area-inset-bottom,0px)+3px)] left-1/2 z-10 -translate-x-1/2" />

      {/* 모바일 전용 하단 1줄 실시간 뉴스 · 전입 가이드 플로팅 바 (시트가 닫혀 있을 때 지도를 가리지 않고 소식 제공) */}
      {!sheetOpen && !bottomCard && !activeDong && (
        <div className="pointer-events-none absolute inset-x-2.5 bottom-[calc(var(--dock-h)+10px)] z-20 flex items-center gap-1.5 sm:hidden">
          <button
            type="button"
            onClick={() => {
              setMode("news");
              setSheetOpen(true);
            }}
            className="glass press pointer-events-auto flex h-[34px] min-w-0 flex-1 items-center gap-1.5 rounded-[var(--radius-full)] px-3 text-left text-[12px] font-bold text-[var(--text)]"
          >
            <Icon name="newspaper" size={14} className="shrink-0 text-[var(--brand)]" />
            <span className="min-w-0 flex-1 truncate">
              {news.data?.ok && news.data.data.items[0]?.title
                ? news.data.data.items[0].title
                : "실시간 의왕 지역 뉴스 · 소식 보기"}
            </span>
            <span className="inline-flex shrink-0 items-center gap-0.5 text-[10.5px] font-extrabold text-[var(--brand)]">
              <span>열기</span>
              <Icon name="chevronUp" size={11.5} strokeWidth={2.2} />
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("life");
              setSheetOpen(true);
            }}
            className="brand-fill press pointer-events-auto flex h-[34px] shrink-0 items-center gap-1 rounded-[var(--radius-full)] border px-3 text-[11.5px] font-extrabold"
          >
            <span>전입가이드</span>
          </button>
        </div>
      )}

      {/* 우하단 순수 카메라 조작 캡슐 (모바일 반창 시트 위에서도 내 위치·시점 버튼이 항상 보이도록 배치) */}
      <div
        className={`absolute right-2.5 z-20 transition-[bottom] duration-200 sm:right-3 ${
          bottomCard || (sheetOpen && sheetSnap === "full")
            ? "hidden sm:bottom-[calc(var(--dock-h)+16px)] sm:flex"
            : sheetOpen && sheetSnap === "half"
              ? "bottom-[calc(38dvh+var(--dock-h)+12px)] flex sm:bottom-[calc(var(--dock-h)+16px)]"
              : "bottom-[calc(var(--dock-h)+52px)] flex sm:bottom-[calc(var(--dock-h)+16px)]"
        }`}
      >
        <div className="glass flex flex-col divide-y divide-[var(--border)] overflow-hidden rounded-[var(--radius-full)]">
          {!is3d ? (
            <button
              type="button"
              onClick={() => setMapEngine("3d")}
              title="3D 입체 지도로 전환"
              aria-label="3D 입체 지도로 전환"
              className="brand-fill grid h-10 w-10 place-items-center text-[12px] font-extrabold sm:h-11 sm:w-11"
            >
              3D
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={handleCyclePitch}
                title="3D 시점 각도 전환 (평면 0° / 조감 52° / 스카이라인 62°)"
                aria-label="3D 시점 각도 전환"
                className="tnum grid h-10 w-10 place-items-center text-[11px] font-bold text-[var(--text)] hover:bg-[var(--surface-2)] active:bg-[var(--surface-2)] sm:h-11 sm:w-11"
              >
                {cameraPose.pitch}°
              </button>
              {Math.abs(cameraPose.bearing) > 3 && (
                <button
                  type="button"
                  onClick={handleResetNorth}
                  title="정북 방향으로 맞추기"
                  aria-label="정북 방향으로 맞추기"
                  className="grid h-10 w-10 place-items-center hover:bg-[var(--surface-2)] active:bg-[var(--surface-2)] sm:h-11 sm:w-11"
                >
                  <span
                    aria-hidden
                    className="inline-block text-[12px] font-black leading-none text-[var(--danger)] transition-transform duration-150"
                    style={{ transform: `rotate(${-cameraPose.bearing}deg)` }}
                  >
                    ▲
                  </span>
                </button>
              )}
            </>
          )}
          {homeDong && (
            <button
              type="button"
              onClick={goToHomeDong}
              title={`내 동네 (${homeDong})로 이동`}
              aria-label={`내 동네 (${homeDong})로 이동`}
              className={`grid h-10 w-10 place-items-center sm:h-11 sm:w-11 ${
                activeDong === homeDong
                  ? "brand-fill"
                  : "text-[var(--text)] hover:bg-[var(--surface-2)]"
              }`}
            >
              <Icon name="home" size={17} />
            </button>
          )}
          <button
            type="button"
            onClick={goToMe}
            disabled={myLocation.state.status === "asking"}
            title="내 위치로"
            aria-label="내 위치로"
            className={`grid h-10 w-10 place-items-center sm:h-11 sm:w-11 ${
              myLocation.state.status === "ok"
                ? "brand-fill"
                : "text-[var(--text)] hover:bg-[var(--surface-2)]"
            }`}
          >
            {myLocation.state.status === "asking" ? "…" : <Icon name="locate" size={18} />}
          </button>
          <button
            type="button"
            onClick={() => setLevel((l) => Math.max(1, l - 1))}
            aria-label="확대"
            title="확대"
            className="hidden h-11 w-11 place-items-center text-[var(--text)] hover:bg-[var(--surface-2)] sm:grid"
          >
            <Icon name="plus" size={18} />
          </button>
          <button
            type="button"
            onClick={() => setLevel((l) => Math.min(12, l + 1))}
            aria-label="축소"
            title="축소"
            className="hidden h-11 w-11 place-items-center text-[var(--text)] hover:bg-[var(--surface-2)] sm:grid"
          >
            <Icon name="minus" size={18} />
          </button>
        </div>
      </div>

      {/*
        위치 안내. 권한 거부나 '의왕 밖' 같은 것은 눌러본 사람만 알면
        되는 이야기라 잠깐 떴다 사라지는 자리에 둔다.
      */}
      {locNotice && (
        <div className="pointer-events-none absolute inset-x-0 top-[calc(134px+env(safe-area-inset-top,0px))] z-40 flex justify-center px-4 sm:top-[108px] sm:px-16">
          <button
            type="button"
            onClick={() => setLocNotice(null)}
            className="glass-elevated pop-in pointer-events-auto inline-flex max-w-[420px] items-center gap-2 rounded-[var(--radius-lg)] px-4 py-2.5 text-[length:var(--text-sm)] font-bold"
          >
            <span>{locNotice}</span>
            <Icon name="close" size={14} className="shrink-0 text-[var(--text-faint)]" />
          </button>
        </div>
      )}

      {/* 버스 도착 알림 발동 배너 */}
      {firedAlert && (
        <div className="pointer-events-none absolute inset-x-0 top-[calc(134px+env(safe-area-inset-top,0px))] z-50 flex justify-center px-3 sm:top-[108px] sm:px-4">
          <button
            type="button"
            onClick={() => setFiredAlert(null)}
            className="brand-fill pop-in pointer-events-auto flex max-w-[420px] items-center gap-2.5 rounded-[var(--radius-full)] border px-4 py-2.5 text-left text-[length:var(--text-sm)] font-extrabold shadow-[var(--shadow-lg)]"
          >
            <Icon name="bell" size={18} className="shrink-0" />
            <span className="min-w-0 flex-1">
              {firedAlert.stationName} · {firedAlert.routeName}번{" "}
              {firedAlert.predictSec < 60
                ? "곧 도착!"
                : `약 ${Math.max(1, Math.round(firedAlert.predictSec / 60))}분 전`}
            </span>
            <span className="inline-flex items-center gap-1 text-xs opacity-85">
              <span>확인</span>
              <Icon name="close" size={13} />
            </span>
          </button>
        </div>
      )}

      {/* 버스 노선 경로 추적 / 도착 알림 대기 중 플로팅 칩 */}
      {(tracked || busAlert) && !firedAlert && !locNotice && (
        <div className="pointer-events-none absolute inset-x-0 top-[calc(134px+env(safe-area-inset-top,0px))] z-20 flex flex-wrap justify-center gap-1.5 px-3 sm:top-[108px] sm:px-16">
          {tracked && (
            <button
              type="button"
              onClick={() => setTracked(null)}
              className="glass-chip-active press pop-in pointer-events-auto inline-flex min-h-[34px] items-center gap-1.5 rounded-[var(--radius-full)] px-3.5 text-[12.5px] font-extrabold"
            >
              <Icon name="bus" size={14.5} className="text-[var(--brand)]" />
              <span>{tracked.name}번 경로 표시 중</span>
              <Icon name="close" size={12.5} className="text-[var(--text-faint)]" />
            </button>
          )}
          {busAlert && (
            <button
              type="button"
              onClick={() => setBusAlert(null)}
              className="glass-chip-active press pop-in pointer-events-auto inline-flex min-h-[34px] items-center gap-1.5 rounded-[var(--radius-full)] px-3.5 text-[12.5px] font-extrabold"
            >
              <Icon name="bell" size={14.5} className="text-[var(--brand)]" />
              <span>
                {busAlert.routeName}번 {Math.round(busAlert.thresholdSec / 60)}분 전 알림 대기
              </span>
              <Icon name="close" size={12.5} className="text-[var(--text-faint)]" />
            </button>
          )}
        </div>
      )}

      {/* 활성 필터에 맞춰 자동 갱신되는 3D 통합 시각 범례 */}
      {is3d && !bottomCard && !sheetOpen && (
        <Map3DLegend
          layers={effectiveLayers}
          activeFilters={activeFilters}
          dongMetric={dong3dMetric}
          hasTraffic={showTrafficLayer}
        />
      )}

      {/* 보조 2D 모드 전용 도로 소통 범례 */}
      {!is3d && showTrafficLayer && !bottomCard && !sheetOpen && (
        <div className="glass absolute bottom-[calc(var(--dock-h)+8px)] left-3 z-10 rounded-[var(--radius-lg)] px-3 py-2">
          <p className="mb-1 text-[length:var(--text-2xs)] font-extrabold">실시간 도로 소통</p>
          <div className="flex gap-2.5">
            {(["congested", "slow", "smooth"] as const).map((lv) => (
              <span key={lv} className="flex items-center gap-1">
                <span
                  aria-hidden
                  className="h-[5px] w-5 rounded-full"
                  style={{ background: LEVEL_COLOR[lv] }}
                />
                <span className="text-[length:var(--text-2xs)] font-bold">{LEVEL_LABEL[lv]}</span>
              </span>
            ))}
          </div>
        </div>
      )}

      {marker?.kind === "stop" && (
        <StopCard
          key={marker.stop.stationId}
          stop={(() => {
            const onDemand = selectedStopArrival.data?.data.stops.find(
              (s) => s.stationId === marker.stop.stationId,
            );
            const nearby = transit.data?.data.stops.find(
              (s) => s.stationId === marker.stop.stationId,
            );
            const catalog = allBusStops.data?.data.stops.find(
              (s) => s.stationId === marker.stop.stationId,
            );
            return {
              ...catalog,
              ...marker.stop,
              ...nearby,
              ...onDemand,
              routes: onDemand?.routes ?? nearby?.routes ?? catalog?.routes ?? marker.stop.routes,
              arrivals:
                onDemand?.arrivals?.length
                  ? onDemand.arrivals
                  : (nearby?.arrivals ?? marker.stop.arrivals),
            };
          })()}
          loadingArrivals={selectedStopArrival.isLoading}
          trackedRouteId={tracked?.id ?? null}
          onTrackRoute={toggleBusTrack}
          busAlert={busAlert}
          onToggleAlert={toggleBusAlert}
          isSaved={savedStops.some((s) => s.stationId === marker.stop.stationId)}
          onToggleSave={toggleSavedStop}
          onClose={() => setMarker(null)}
        />
      )}

      {marker?.kind === "incident" && (
        <MapCard
          key={marker.incident.id}
          title={marker.incident.type}
          accent="var(--danger)"
          subtitle={marker.incident.road || "돌발상황"}
          onClose={() => setMarker(null)}
        >
          <p className="mt-3 text-[length:var(--text-sm)] leading-relaxed">
            {marker.incident.message}
          </p>
          <p className="mt-2 text-[length:var(--text-2xs)] text-[var(--text-faint)]">
            {timeAgo(marker.incident.startedAt)} 접수
          </p>
        </MapCard>
      )}

      {marker?.kind === "cctv" && (
        <CctvCard key={marker.cctv.id} cctv={marker.cctv} onClose={() => setMarker(null)} />
      )}

      {marker?.kind === "emergency" && (
        <MapCard
          key={marker.room.id}
          title={marker.room.name}
          accent="var(--danger)"
          subtitle={[marker.room.level, formatDistance(marker.room.distance)].filter(Boolean).join(" · ")}
          copyAddress={marker.room.address || undefined}
          share={{
            title: marker.room.name,
            text: marker.room.address || "응급실",
            lat: marker.room.lat,
            lng: marker.room.lng,
          }}
          onClose={() => setMarker(null)}
        >
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-[length:var(--text-xs)] font-bold text-[var(--text-muted)]">
              가용 병상
            </span>
            <span
              className="tnum text-[length:var(--text-lg)] font-extrabold"
              style={{
                color:
                  marker.room.beds == null
                    ? "var(--text-muted)"
                    : marker.room.beds <= 0
                      ? "var(--danger)"
                      : marker.room.beds <= 2
                        ? "var(--warn)"
                        : "var(--ok)",
              }}
            >
              {marker.room.beds == null
                ? "정보 없음"
                : marker.room.beds <= 0
                  ? "포화"
                  : marker.room.totalBeds
                    ? `${marker.room.beds} / ${marker.room.totalBeds}병상`
                    : `${marker.room.beds}병상`}
            </span>
          </div>
          {marker.room.address && (
            <p className="mt-2 text-[length:var(--text-xs)] text-[var(--text-muted)]">
              {marker.room.address}
            </p>
          )}
          <DirectionsBar
            name={marker.room.name}
            lat={marker.room.lat}
            lng={marker.room.lng}
            address={marker.room.address || undefined}
            phone={marker.room.phone || undefined}
            compact
          />
        </MapCard>
      )}

      {marker?.kind === "landmark" && (
        <MapCard
          key={marker.landmark.name}
          title={marker.landmark.name}
          accent="#0284c7"
          subtitle="의왕 대표 명소"
          share={{
            title: marker.landmark.name,
            text: marker.landmark.desc,
            lat: marker.landmark.lat,
            lng: marker.landmark.lng,
          }}
          onClose={() => setMarker(null)}
        >
          <p className="mt-3 text-[length:var(--text-sm)] leading-relaxed text-[var(--text-muted)]">
            {marker.landmark.desc}
          </p>
          <DirectionsBar
            name={marker.landmark.name}
            lat={marker.landmark.lat}
            lng={marker.landmark.lng}
            compact
          />
        </MapCard>
      )}

      {marker?.kind === "ev" && (
        <MapCard
          key={marker.station.id}
          title={marker.station.name}
          accent={marker.station.available > 0 ? "#0d9488" : "#64748b"}
          subtitle={[marker.station.operator, marker.station.dong].filter(Boolean).join(" · ") || "전기차 충전소"}
          copyAddress={marker.station.address || undefined}
          share={{
            title: marker.station.name,
            text: marker.station.address || "전기차 충전소",
            lat: marker.station.lat,
            lng: marker.station.lng,
          }}
          onClose={() => setMarker(null)}
        >
          <div className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span
              className="tnum text-[length:var(--text-lg)] font-extrabold"
              style={{ color: marker.station.available > 0 ? "var(--ok)" : "var(--text-muted)" }}
            >
              {marker.station.available > 0
                ? `충전 가능 ${marker.station.available} / ${marker.station.total}기`
                : `전부 사용 중 (${marker.station.total}기)`}
            </span>
            <span className="text-[length:var(--text-xs)] text-[var(--text-muted)]">
              {[
                marker.station.fastCount > 0 ? `급속 ${marker.station.fastCount}` : "",
                marker.station.slowCount > 0 ? `완속 ${marker.station.slowCount}` : "",
                marker.station.maxOutputKw ? `최대 ${marker.station.maxOutputKw}kW` : "",
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </div>
          <div className="mt-2 space-y-0.5 text-[length:var(--text-xs)] text-[var(--text-muted)]">
            {marker.station.address && <p>{marker.station.address}</p>}
            <p>
              {[
                marker.station.useTime,
                marker.station.parkingFree === true ? "주차 무료" : "",
                marker.station.limitYn ? marker.station.limitDetail || "외부인 이용 제한" : "외부 개방",
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
          <DirectionsBar
            name={marker.station.name}
            lat={marker.station.lat}
            lng={marker.station.lng}
            address={marker.station.address || undefined}
            compact
          />
        </MapCard>
      )}

      {marker?.kind === "shelter" && (
        <MapCard
          key={marker.shelter.id}
          title={marker.shelter.name}
          accent={
            marker.shelter.kind === "cold"
              ? "#0284c7"
              : marker.shelter.kind === "quake"
                ? "#2563eb"
                : "#d97706"
          }
          subtitle={[
            marker.shelter.kind === "cold"
              ? "한파쉼터"
              : marker.shelter.kind === "quake"
                ? "지진대피소"
                : "무더위쉼터",
            marker.shelter.facilityType,
            marker.shelter.dong,
          ]
            .filter(Boolean)
            .join(" · ")}
          copyAddress={marker.shelter.address || undefined}
          share={{
            title: marker.shelter.name,
            text: marker.shelter.address || "의왕시 쉼터",
            lat: marker.shelter.lat,
            lng: marker.shelter.lng,
          }}
          onClose={() => setMarker(null)}
        >
          <div className="mt-3 space-y-1 text-[length:var(--text-xs)] text-[var(--text-muted)]">
            {marker.shelter.address && <p>{marker.shelter.address}</p>}
            {marker.shelter.capacity != null && (
              <p className="font-bold text-[var(--text)]">
                수용 가능 인원: {marker.shelter.capacity.toLocaleString("ko-KR")}명
              </p>
            )}
            {marker.shelter.useHours && <p>운영시간: {marker.shelter.useHours}</p>}
            {marker.shelter.coolingInfo && <p>냉·난방: {marker.shelter.coolingInfo}</p>}
          </div>
          <DirectionsBar
            name={marker.shelter.name}
            lat={marker.shelter.lat}
            lng={marker.shelter.lng}
            address={marker.shelter.address || undefined}
            compact
          />
        </MapCard>
      )}

      {marker?.kind === "library" && (
        <MapCard
          key={marker.library.id}
          title={marker.library.name}
          accent="#2563eb"
          subtitle={[marker.library.kind || "공공도서관", marker.library.dong].filter(Boolean).join(" · ")}
          copyAddress={marker.library.address || undefined}
          share={
            marker.library.lat != null && marker.library.lng != null
              ? {
                  title: marker.library.name,
                  text: marker.library.address || "의왕시 공공도서관",
                  lat: marker.library.lat,
                  lng: marker.library.lng,
                }
              : undefined
          }
          onClose={() => setMarker(null)}
        >
          <div className="mt-3 space-y-1 text-[length:var(--text-xs)] text-[var(--text-muted)]">
            {marker.library.address && <p>{marker.library.address}</p>}
            {(marker.library.seats != null || marker.library.books != null) && (
              <p className="font-bold text-[var(--text)]">
                {[
                  marker.library.seats != null
                    ? `열람석 ${marker.library.seats.toLocaleString("ko-KR")}석`
                    : "",
                  marker.library.books != null
                    ? `장서 ${marker.library.books.toLocaleString("ko-KR")}권`
                    : "",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            )}
            {marker.library.weekdayHours && <p>평일: {marker.library.weekdayHours}</p>}
            {marker.library.weekendHours && <p>주말: {marker.library.weekendHours}</p>}
            {marker.library.closedDays && <p>휴관: {marker.library.closedDays}</p>}
          </div>
          {marker.library.lat != null && marker.library.lng != null && (
            <DirectionsBar
              name={marker.library.name}
              lat={marker.library.lat}
              lng={marker.library.lng}
              address={marker.library.address || undefined}
              phone={marker.library.phone || undefined}
              externalUrl={marker.library.homepage || undefined}
              compact
            />
          )}
        </MapCard>
      )}

      {marker?.kind === "currency" && (
        <MapCard
          key={marker.merchant.id}
          title={marker.merchant.name}
          accent="#0d9488"
          subtitle={[
            "의왕사랑상품권 가맹점",
            marker.merchant.industry,
            marker.merchant.dong,
          ]
            .filter(Boolean)
            .join(" · ")}
          copyAddress={marker.merchant.address || undefined}
          share={
            marker.merchant.lat != null && marker.merchant.lng != null
              ? {
                  title: marker.merchant.name,
                  text: marker.merchant.address || "의왕사랑상품권 가맹점",
                  lat: marker.merchant.lat,
                  lng: marker.merchant.lng,
                }
              : undefined
          }
          onClose={() => setMarker(null)}
        >
          {marker.merchant.address && (
            <p className="mt-3 text-[length:var(--text-xs)] text-[var(--text-muted)]">
              {marker.merchant.address}
            </p>
          )}
          {marker.merchant.lat != null && marker.merchant.lng != null && (
            <DirectionsBar
              name={marker.merchant.name}
              lat={marker.merchant.lat}
              lng={marker.merchant.lng}
              address={marker.merchant.address || undefined}
              phone={marker.merchant.phone || undefined}
              compact
            />
          )}
        </MapCard>
      )}

      {marker?.kind === "building" && (
        <BuildingCard
          key={`${marker.building.lat.toFixed(4)},${marker.building.lng.toFixed(4)}`}
          building={marker.building}
          onFocusPoint={(lat, lng) => focus(lat, lng, 220)}
          onClose={() => setMarker(null)}
        />
      )}

      {marker?.kind === "futureRail" && (
        <FutureRailCard
          key={`${marker.station?.id ?? marker.lineId ?? "future-rail"}`}
          station={marker.station}
          lineId={marker.lineId}
          onSelectStation={handleSelectFutureRailStation}
          onSelectLine={handleSelectFutureRailLine}
          onClose={() => setMarker(null)}
        />
      )}

      {marker?.kind === "trail" && (
        <TrailCard
          key={marker.trail.id}
          trail={marker.trail}
          weather={weather.data?.ok ? (weather.data.data.now ?? null) : null}
          air={air.data?.ok ? air.data.data : null}
          onSelectTrail={handleSelectTrail}
          onClose={() => setMarker(null)}
        />
      )}

      {marker?.kind === "devZone" && (
        <DevZoneCard
          key={marker.zone.id}
          zone={marker.zone}
          onSelectZone={handleSelectDevZone}
          onSelectLinkedStation={handleSelectFutureRailStation}
          onClose={() => setMarker(null)}
        />
      )}

      {marker?.kind === "underpass" && (
        <UnderpassCard
          key={marker.underpass.id}
          underpass={marker.underpass}
          weatherNow={weather.data?.ok ? (weather.data.data.now ?? null) : null}
          cctvs={allCctvs}
          onSelectUnderpass={handleSelectUnderpass}
          onSelectCctv={selectCctv}
          onClose={() => setMarker(null)}
        />
      )}

      {marker?.kind === "aircraft" && (() => {
        const a = liveAircraft.find((x) => x.icao === marker.aircraft.icao) ?? marker.aircraft;
        const dirKo = windCardinal16Ko(a.heading).replace(/풍$/, "");
        const vLabel =
          a.verticalStatus === "climbing"
            ? `상승 +${Math.abs(a.verticalRateFpm).toLocaleString("ko-KR")} ft/m`
            : a.verticalStatus === "descending"
              ? `하강 -${Math.abs(a.verticalRateFpm).toLocaleString("ko-KR")} ft/m`
              : "수평 순항";
        return (
          <MapCard
            key={a.icao}
            accent={a.inUiwang ? "#0284c7" : "#0891b2"}
            title={`${a.airline} · ${a.callsign}`}
            subtitle={`${a.aircraftLabel}${a.registration ? ` · 등록 ${a.registration}` : ""}`}
            headerExtra={
              <span
                className="rounded-full px-2 py-0.5 text-[10.5px] font-extrabold text-white"
                style={{ background: a.inUiwang ? "#0284c7" : "#0891b2" }}
              >
                {a.inUiwang ? "의왕 상공 통과 중" : "의왕 상공 진입 항로"}
              </span>
            }
            onClose={() => setMarker(null)}
          >
            <div className="grid grid-cols-3 gap-2 rounded-[var(--radius)] bg-[var(--surface-2)] p-2.5 text-center">
              <div>
                <p className="text-[10.5px] font-semibold text-[var(--text-muted)]">고도</p>
                <p className="tnum text-[14px] font-extrabold text-[var(--text)]">
                  {a.altM.toLocaleString("ko-KR")}m
                </p>
                <p className="tnum text-[10px] text-[var(--text-muted)]">
                  {a.altFt.toLocaleString("ko-KR")} ft
                </p>
              </div>
              <div>
                <p className="text-[10.5px] font-semibold text-[var(--text-muted)]">속도</p>
                <p className="tnum text-[14px] font-extrabold text-[var(--text)]">
                  {a.speedKmh} km/h
                </p>
                <p className="tnum text-[10px] text-[var(--text-muted)]">{a.speedKt} kt</p>
              </div>
              <div>
                <p className="text-[10.5px] font-semibold text-[var(--text-muted)]">비행 방향</p>
                <p className="tnum text-[14px] font-extrabold text-[var(--text)]">
                  {Math.round(a.heading)}°
                </p>
                <p className="text-[10px] text-[var(--text-muted)]">{dirKo} 방면</p>
              </div>
            </div>
            <div className="mt-2 flex items-center justify-between text-[11.5px] font-semibold text-[var(--text-muted)]">
              <span>{vLabel}</span>
              <span>
                {a.inUiwang
                  ? "의왕시 관내 상공 비행 중"
                  : a.etaToUiwangSec != null
                    ? `약 ${a.etaToUiwangSec}초 내 상공 진입 예상`
                    : "의왕 상공 인접"}
              </span>
            </div>
          </MapCard>
        );
      })()}

      {selectedPlace && (
        <PlaceDetailCard
          key={selectedPlace.id}
          place={selectedPlace}
          medical={medical.data?.data.places ?? NO_MEDICAL}
          medicalDay={medical.data?.data.day ?? 0}
          onClose={() => setSelectedPlaceId(null)}
        />
      )}

      {/*
        동을 고르면 그 동 이야기를 지도 위에 띄운다.
        다른 카드가 떠 있으면 비켜 준다.
      */}
      {activeDong && !bottomCard && !sheetOpen && (
        <DongCard
          key={activeDong}
          name={activeDong}
          factoryCount={dongFactoryCounts[activeDong]}
          isHome={homeDong === activeDong}
          onToggleHome={handleToggleHomeDong}
          onClose={() => {
            setActiveDong(null);
            setFitBounds(null);
          }}
          onOpenWaste={() => {
            setMode("waste");
            setSheetOpen(true);
          }}
        />
      )}

      {/*
        상세 정보 패널: 상단 버튼(뉴스·생활소식·의왕 정보)으로 열고 닫는다.
        기본 화면에서는 뉴스가 왼쪽(모바일은 하단 38%)에 열려 3D 지도와 함께 표시된다.
      */}
      {def && sheetOpen && (
        <aside
          key={def.id}
          aria-label={def.label}
          style={
            sheetDragY !== 0
              ? { transform: `translateY(${sheetDragY}px)`, transition: "none" }
              : undefined
          }
          className={`glass pop-in absolute inset-x-2.5 bottom-[calc(var(--dock-h)+4px)] flex flex-col overflow-hidden rounded-[var(--radius-xl)] transition-[height,top,transform] duration-200 sm:inset-x-auto sm:bottom-[44px] sm:left-3 sm:z-30 sm:h-auto sm:max-h-none sm:w-[356px] ${
            effectiveLayers.dong3d ? "sm:top-[146px]" : "sm:top-[108px]"
          } ${
            sheetSnap === "full"
              ? "top-[calc(94px+env(safe-area-inset-top,0px))] z-[38]"
              : "z-30 h-[38dvh] max-h-[calc(100dvh-var(--dock-h)-140px-env(safe-area-inset-top,0px))]"
          }`}
        >
          {/* 모바일 전용 드래그 손잡이 */}
          <button
            type="button"
            onClick={() => setSheetSnap((s) => (s === "half" ? "full" : "half"))}
            onTouchStart={onSheetTouchStart}
            onTouchMove={onSheetTouchMove}
            onTouchEnd={onSheetTouchEnd}
            onTouchCancel={onSheetTouchEnd}
            aria-label={sheetSnap === "half" ? "패널 크게 보기" : "패널 반만 보기"}
            className="flex w-full touch-none items-center justify-center bg-[var(--surface-2)]/75 pt-2 pb-1 sm:hidden"
          >
            <span className="h-1 w-9 rounded-full bg-[var(--border-strong)]/55" />
          </button>

          <header
            onTouchStart={onSheetTouchStart}
            onTouchMove={onSheetTouchMove}
            onTouchEnd={onSheetTouchEnd}
            onTouchCancel={onSheetTouchEnd}
            className="flex touch-none items-center gap-2 border-b border-[var(--border)] bg-[var(--surface-2)]/75 py-2 pl-3 pr-2 sm:touch-auto sm:gap-2.5 sm:py-2.5"
          >
            <span
              aria-hidden
              className="grid h-8 w-8 shrink-0 place-items-center rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] shadow-2xs sm:h-9 sm:w-9"
              style={{ color: MODE_ICON[def.id].color }}
            >
              <Icon name={MODE_ICON[def.id].name} size={17} strokeWidth={2} />
            </span>
            <div className="min-w-0 flex-1 text-[var(--text)]">
              <h1 className="text-[14.5px] font-extrabold leading-tight sm:text-[15px]">
                {def.label}
              </h1>
              <p className="truncate text-[11px] font-semibold text-[var(--text-muted)]">
                {def.hint}
              </p>
            </div>
            {/* 모바일 1-탭 크기 전환 */}
            <button
              type="button"
              onClick={() => setSheetSnap((s) => (s === "half" ? "full" : "half"))}
              aria-label={sheetSnap === "half" ? "크게 보기" : "지도와 함께 보기"}
              className="seg-pill press inline-flex h-8 shrink-0 items-center justify-center gap-0.5 rounded-[var(--radius-full)] px-2.5 text-[11px] font-extrabold text-[var(--text)] sm:hidden"
            >
              <span>{sheetSnap === "half" ? "크게" : "지도"}</span>
              <Icon
                name={sheetSnap === "half" ? "chevronUp" : "chevronDown"}
                size={12}
                strokeWidth={2.2}
              />
            </button>
            <button
              type="button"
              onClick={() => {
                setSheetOpen(false);
                setMode(null);
              }}
              aria-label="패널 닫기"
              className="press grid h-8 w-8 shrink-0 place-items-center rounded-[var(--radius-full)] text-[var(--text-muted)] hover:bg-[var(--surface)] hover:text-[var(--text)] sm:h-9 sm:w-9"
            >
              <Icon name="close" size={16} />
            </button>
          </header>

          {/* 첫 방문자용 인라인 '내 동네' 지정 스트립 (3D 지도를 가리지 않고 패널 내부 상단에 흡수) */}
          {!homeDong && !onboardingDismissed && (
            <div className="no-scrollbar flex shrink-0 items-center gap-1 overflow-x-auto border-b border-[var(--border)] bg-[var(--brand-soft)]/45 px-3 py-1.5">
              <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-extrabold text-[var(--brand)]">
                <Icon name="mapHome" size={12.5} strokeWidth={2.1} />
                <span>내 동네</span>
              </span>
              {(
                [
                  ["고천동", "고천"],
                  ["부곡동", "부곡"],
                  ["오전동", "오전"],
                  ["내손1동", "내손1"],
                  ["내손2동", "내손2"],
                  ["청계동", "청계"],
                ] as const
              ).map(([full, short]) => (
                <button
                  key={full}
                  type="button"
                  onClick={() => handleQuickPickHomeDong(full)}
                  className="press shrink-0 rounded-full bg-[var(--surface)]/90 px-2 py-0.5 text-[11px] font-bold text-[var(--text)] shadow-2xs transition hover:bg-[var(--brand)] hover:text-[var(--on-brand)]"
                >
                  {short}
                </button>
              ))}
              <button
                type="button"
                onClick={dismissOnboarding}
                aria-label="내 동네 추천 닫기"
                className="ml-auto grid h-5 w-5 shrink-0 place-items-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface)] hover:text-[var(--text)]"
              >
                <Icon name="close" size={11} />
              </button>
            </div>
          )}

          <div className="thin-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {/* 전입 가이드·응급실·1호선·실시간 버스·도로 소통처럼 급한 핵심 정보는 장소 목록보다 먼저 노출 */}
            {def.cards
              .filter(
                (c) =>
                  c === "settler" ||
                  c === "emergency" ||
                  c === "subway" ||
                  c === "transit" ||
                  c === "traffic",
              )
              .map(card)}
            {def.categories.length > 0 && def.list !== false && (
              <PlacesPanel
                res={places.data}
                isLoading={places.isLoading}
                isValidating={places.isValidating}
                error={places.error}
                categories={def.categories}
                onSearchHere={searchHere}
                only={only}
                onOnlyChange={setOnly}
                selectedPlaceId={selectedPlaceId}
                onSelectPlace={handleSelectPlace}
              />
            )}
            {def.cards
              .filter(
                (c) =>
                  c !== "settler" &&
                  c !== "emergency" &&
                  c !== "subway" &&
                  c !== "transit" &&
                  c !== "traffic",
              )
              .map(card)}

            {/* 안드로이드 등 설치 가능 환경에서 1-탭 홈 화면 추가 안내 */}
            <InstallHint />

            <p className="px-5 pb-6 pt-2 text-[length:var(--text-xs)] text-[var(--text-muted)]">
              <Link href="/opendata" className="font-bold underline underline-offset-4">
                이 정보는 어디서 왔나요?
              </Link>
            </p>
          </div>
        </aside>
      )}
    </div>
  );
}
