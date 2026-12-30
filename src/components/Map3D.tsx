"use client";

import { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import type {
  ExpressionSpecification,
  GeoJSONSource,
  Map as MlMap,
  Marker as MlMarker,
  StyleSpecification,
  SymbolLayerSpecification,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { CATEGORY_MAP, NEIGHBOR_BBOX, NEIGHBOR_POLYGON, clampToNeighbor } from "@/lib/uiwang";
import { UIWANG_BBOX, UIWANG_BOUNDARY } from "@/lib/uiwang-boundary";
import { DONG_BOUNDARIES } from "@/lib/dong-boundaries";
import { DONG_POPULATION, density as calcDensity } from "@/lib/population";
import { dongFor, isInsideUiwang } from "@/lib/geo";
import { LEVEL_COLOR, type TrafficSegment } from "@/lib/traffic";
import { fadeSegments } from "@/lib/edgeFade";
import { TRAFFIC_FADE_PROTOCOL, registerTrafficFadeProtocol } from "@/lib/trafficTileFade";
import {
  NIGHT_ROOF_COLOR,
  addNightLightLayers,
  setNightBuildingLights,
  setNightLightsVisible,
} from "@/lib/nightCity";
import { CITY_LIGHTS_LAYER_ID, CityLightsLayer, showsWalls } from "@/lib/cityLights";
import { buildHoloGridGeoJSON } from "@/lib/holoGrid";
import {
  bearingDeg,
  collapseCenterlineForDisplay,
  distM,
  planRun,
  snapWithHeading,
  stepAngleDeg,
  type LatLng,
  type PathAnchor,
  type RouteSegments,
} from "@/lib/busPath";
import {
  appendBus3D,
  appendSubwayTrains3D,
  buildLine1StationsGeoJSON,
  buildLine1TrackGeoJSON,
  headingToKoreanDir,
  type Vehicle3DBatch,
} from "@/lib/transit3d";
import { SubwayTrackSync } from "@/lib/subwaySync";
import { buildDataPillarsGeoJSON } from "@/lib/data3d";
import { industryGroup } from "@/lib/factories";
import {
  computeLiveArrivalEtaSec,
  formatKstClock,
  selectNextArrival,
  SUBWAY_APPROACH_SEC,
  SUBWAY_PLATFORM_DWELL_SEC,
  UIWANG_STATION,
} from "@/lib/subway";
import {
  FUTURE_RAIL_LINE_MAP,
  buildFutureRailLinesGeoJSON,
  buildFutureRailStationsGeoJSON,
  getFutureRailStationById,
  type FutureRailLineId,
  type FutureRailStation,
} from "@/lib/futureRail";
import {
  buildTrailAnchorsGeoJSON,
  buildTrailsLinesGeoJSON,
  getUiwangTrailById,
  type UiwangTrail,
} from "@/lib/uiwang-trails";
import {
  buildDevZonesAnchorsGeoJSON,
  buildDevZonesPolygonsGeoJSON,
  getUiwangDevZoneById,
  type UiwangDevZone,
} from "@/lib/uiwang-dev-zones";
import {
  UNDERPASS_COUNTS,
  buildUnderpassAnchorsGeoJSON,
  buildUnderpassLinesGeoJSON,
  buildUnderpassPortals3DGeoJSON,
  getUnderpassFloodStatus,
  getUiwangUnderpassById,
  isPointInRoadUnderpass,
  type UiwangUnderpass,
} from "@/lib/underpasses";
import {
  DONG_METRIC_META,
  MOOD_SPECS,
  isWebGLSupported,
  kakaoLevelToZoom,
  resolveLightingMood,
  resolveQuality,
  zoomToKakaoLevel,
  type CameraPreset,
  type Dong3DMetric,
  type FocusTarget3D,
  type LightingMood,
  type PickedBuilding,
  type PublicLayerState,
  type QualityTier,
  type BasePalette,
  type ResolvedMood,
} from "@/lib/map3d";
import {
  BUILDING_CAT_LABEL,
  buildArchitecturalColorExpr,
  buildRoofColorExpr,
  loadUiwangBuildings3D,
  type BuildingCatCode,
} from "@/lib/buildings3d";
import { resolveCelestialScene, type CelestialScene } from "@/lib/astronomy";
import { buildSolarShadowsGeoJSON } from "@/lib/solarShadows";
import { buildTreeCanopyColorExpr, buildUrbanTreesGeoJSON } from "@/lib/urbanNature";
import {
  buildTrafficSpeedGrid,
  computeCalibratedBusPos,
  defaultBusSpeedMps,
  maxPhysicalSpeedMps,
  recordBusSpeedSample,
  resolveObservedAtMs,
  sampleTrafficSpeedFactor,
  stepElasticBusPhysics,
  type BusSpeedSample,
  type TrafficSpeedGrid,
} from "@/lib/busCalibration";
import type { Cctv } from "@/lib/cctvTypes";
import type { LandmarkItem } from "@/components/KakaoMap";
import UiwangWeatherOverlay from "@/components/UiwangWeatherOverlay";
import type {
  Aircraft,
  AirGrade,
  BusPositionsPayload,
  BusStop,
  EmergencyRoom,
  EvStation,
  FactoryItem,
  Incident,
  LibraryItem,
  LocalCurrencyMerchant,
  MedicalPlace,
  Place,
  ShelterItem,
  SubwayPayload,
  WeatherNow,
} from "@/lib/types";

const OPENFREEMAP_STYLE_URL = "https://tiles.openfreemap.org/styles/liberty";
const TERRARIUM_TILES = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";
const STYLE_LS_KEY = "uiwang:ofm-liberty-style:v1";
const STYLE_LS_TTL_MS = 24 * 60 * 60_000;

let cachedStylePromise: Promise<StyleSpecification> | null = null;

function readCachedStyle(): { style: StyleSpecification; fresh: boolean } | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STYLE_LS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt?: number; style?: StyleSpecification };
    if (!parsed?.style?.layers || !Array.isArray(parsed.style.layers)) return null;
    const age = Date.now() - (parsed.savedAt ?? 0);
    return { style: parsed.style, fresh: age <= STYLE_LS_TTL_MS };
  } catch {
    return null;
  }
}

function writeCachedStyle(style: StyleSpecification) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STYLE_LS_KEY, JSON.stringify({ savedAt: Date.now(), style }));
  } catch {
    // ignore storage quota errors
  }
}

/** 배경 지도에서 아예 빼는 레이어 — 도로 번호판·일방통행 화살표·잡다한 POI·빗금 무늬 */
const BASE_DROP_LAYERS = new Set([
  "natural_earth",
  "road_area_pattern",
  "road_one_way_arrow",
  "road_one_way_arrow_opposite",
  "highway-shield-non-us",
  "highway-shield-us-interstate",
  "road_shield_us",
  "poi_r20",
  "poi_r7",
  "poi_transit",
]);

/** 의왕 안에서만 보이는 글자 */
const UIWANG_ONLY_LABELS = new Set([
  "highway-name-path",
  "highway-name-minor",
  "highway-name-major",
  "label_other",
  "label_village",
  "water_name_point_label",
  "water_name_line_label",
  "waterway_line_label",
  "poi_r1",
]);

/** 인접 시 범위 안에서만 보이는 글자 (서울·인천 같은 먼 지명은 지운다) */
const NEIGHBOR_ONLY_LABELS = new Set([
  "label_town",
  "label_city",
  "label_city_capital",
  "label_state",
  "label_country_1",
  "label_country_2",
  "label_country_3",
  "airport",
]);

/**
 * 기존 필터에 within 조건을 덧붙인다.
 * 옛 문법(["==", "class", "x"])은 표현식과 섞을 수 없으므로 건드리지 않는다(null).
 */
function andWithin(
  filter: unknown,
  poly: GeoJSON.Feature<GeoJSON.Polygon>,
): ExpressionSpecification | null {
  const within = ["within", poly] as ExpressionSpecification;
  if (filter == null) return within;
  const text = JSON.stringify(filter);
  const isExpression = text.includes('["get"') || text.includes("geometry-type") || text.includes('["has"');
  if (!isExpression) return null;
  return ["all", filter as ExpressionSpecification, within] as ExpressionSpecification;
}

const ROAD_MAJOR = [
  "road_motorway", "road_motorway_link", "bridge_motorway", "bridge_motorway_link",
  "road_trunk_primary", "bridge_trunk_primary",
];
const ROAD_MID = [
  "road_secondary_tertiary", "bridge_secondary_tertiary",
  "road_link", "bridge_link", "aeroway_runway", "aeroway_taxiway",
];
const ROAD_MINOR = [
  "road_minor", "bridge_street", "road_service_track", "bridge_service_track",
];
const ROAD_PATH = ["road_path_pedestrian", "bridge_path_pedestrian"];
const RAIL = [
  "road_major_rail", "road_transit_rail", "bridge_major_rail", "bridge_transit_rail",
];
/** 지하차도·도로 터널·보행 지하보도·지하철도 벡터 레이어 (지상 도로와 분리해 지하 음영/X-Ray 표현) */
const TUNNEL_MAJOR = ["tunnel_motorway", "tunnel_motorway_link", "tunnel_trunk_primary"];
const TUNNEL_MID = ["tunnel_secondary_tertiary", "tunnel_link"];
const TUNNEL_MINOR = ["tunnel_minor", "tunnel_service_track"];
const TUNNEL_PATH = ["tunnel_path_pedestrian"];
const TUNNEL_RAIL = ["tunnel_major_rail", "tunnel_transit_rail"];

/** 지하 투시(X-Ray) 모드 전용 지표면 팔레트 — 지표와 지상 도로를 어두운 청사진 톤으로 눌러 지하망을 선명히 부각한다 */
const XRAY_BASE_PALETTE: BasePalette = {
  background: "#0b1526",
  residential: "#0e1a2e",
  landMisc: "#0d182b",
  wood: "#0c1b29",
  grass: "#0d1d2c",
  park: "#0c1c2b",
  water: "#0a1e38",
  waterLine: "#113358",
  roadMajor: "#1c2d45",
  roadMajorCasing: "#132033",
  roadMid: "#18273c",
  roadMidCasing: "#111c2d",
  roadMinor: "#142134",
  roadMinorCasing: "#0e1828",
  path: "#132033",
  rail: "#21324b",
  boundary: "#264263",
  labelText: "#7d96b3",
  labelHalo: "#091221",
  placeText: "#cbd5e1",
  waterLabel: "#38bdf8",
};

/** 강설·적설 시 적용되는 겨울 설경 팔레트 — 산·공원·주거지는 설원으로 덮고 간선도로는 제설 아스팔트로 대비를 살린다 */
const SNOW_BASE_PALETTES: Record<ResolvedMood, BasePalette> = {
  day: {
    background: "#eaf1f8",
    residential: "#e7eff7",
    landMisc: "#e3ecf5",
    wood: "#eef4fb",
    grass: "#f3f8fd",
    park: "#edf4fb",
    water: "#7eb4db",
    waterLine: "#6ca6d1",
    roadMajor: "#8195ad",
    roadMajorCasing: "#cbd8e6",
    roadMid: "#b5c5d6",
    roadMidCasing: "#dbe6f2",
    roadMinor: "#d5e0ec",
    roadMinorCasing: "#e7f0f8",
    path: "#cfdce9",
    rail: "#8899ad",
    boundary: "#9ab0c7",
    labelText: "#33465c",
    labelHalo: "#f7fbff",
    placeText: "#1e2e42",
    waterLabel: "#2d6491",
  },
  sunset: {
    background: "#ebe4ea",
    residential: "#e8e1e7",
    landMisc: "#e4dde4",
    wood: "#f1e9ee",
    grass: "#f5eef2",
    park: "#efe7ec",
    water: "#83a1c7",
    waterLine: "#7090bc",
    roadMajor: "#848096",
    roadMajorCasing: "#cfc5ce",
    roadMid: "#b6b0be",
    roadMidCasing: "#ded6dc",
    roadMinor: "#d8d1d8",
    roadMinorCasing: "#eae3e8",
    path: "#cfc7cf",
    rail: "#8c869c",
    boundary: "#a49cb0",
    labelText: "#453b4d",
    labelHalo: "#faf4f7",
    placeText: "#2c2238",
    waterLabel: "#455d87",
  },
  night: {
    background: "#1c2c44",
    residential: "#20334e",
    landMisc: "#1d2f49",
    wood: "#2a4160",
    grass: "#2f496b",
    park: "#2c4565",
    water: "#112440",
    waterLine: "#1a3559",
    roadMajor: "#30435c",
    roadMajorCasing: "#4e6a8c",
    roadMid: "#2a3c54",
    roadMidCasing: "#435d7d",
    roadMinor: "#24354d",
    roadMinorCasing: "#38506e",
    path: "#2d4360",
    rail: "#435b7a",
    boundary: "#4a678a",
    labelText: "#b8cde3",
    labelHalo: "#101b2e",
    placeText: "#e6f1fc",
    waterLabel: "#7cc2f5",
  },
  twin: {
    background: "#16253b",
    residential: "#1a2b44",
    landMisc: "#17273f",
    wood: "#233956",
    grass: "#274060",
    park: "#253d5c",
    water: "#0d1d35",
    waterLine: "#163052",
    roadMajor: "#293d56",
    roadMajorCasing: "#456385",
    roadMid: "#23354d",
    roadMidCasing: "#3b5676",
    roadMinor: "#1e2e44",
    roadMinorCasing: "#324965",
    path: "#263b57",
    rail: "#3c5473",
    boundary: "#426185",
    labelText: "#b2c8e0",
    labelHalo: "#0c1626",
    placeText: "#e2effc",
    waterLabel: "#67e8f9",
  },
};
const LAND_MISC = [
  "landuse_school", "landuse_hospital", "landuse_pitch", "landuse_track", "landuse_cemetery",
  "landcover_sand", "landcover_wetland", "landcover_ice", "aeroway_fill",
];
const LABELS_PLACE = [
  "label_town", "label_city", "label_city_capital", "label_state",
  "label_country_1", "label_country_2", "label_country_3",
];
const LABELS_WATER = ["water_name_point_label", "water_name_line_label", "waterway_line_label"];
const LABELS_PLAIN = [
  "highway-name-path", "highway-name-minor", "highway-name-major", "label_other",
  "label_village", "poi_r1", "airport",
];

/**
 * 배경 지도 레이어 하나의 색. 스타일 JSON 을 처음 다듬을 때와 조명 모드·지하 투시(X-Ray)를
 * 바꿀 때 똑같이 쓴다 — 첫 화면부터 모드 색으로 떠서 노란 도로가 번쩍이지 않는다.
 */
function basePaintFor(
  id: string,
  pal: BasePalette,
  xray = false,
): Record<string, unknown> | null {
  if (id === "background") return { "background-color": pal.background };
  if (id === "landuse_residential") return { "fill-color": pal.residential };
  if (LAND_MISC.includes(id)) return { "fill-color": pal.landMisc };
  if (id === "landcover_wood") return { "fill-color": pal.wood, "fill-opacity": xray ? 0.55 : 0.9 };
  if (id === "landcover_grass") return { "fill-color": pal.grass, "fill-opacity": xray ? 0.5 : 0.85 };
  if (id === "park") return { "fill-color": pal.park, "fill-opacity": xray ? 0.55 : 0.9 };
  if (id === "park_outline") return { "line-color": pal.park, "line-opacity": 0 };
  if (id === "water") return { "fill-color": pal.water, "fill-outline-color": pal.water };
  if (id.startsWith("waterway_") && !id.endsWith("_label")) return { "line-color": pal.waterLine };
  if (id.endsWith("_casing")) {
    const core = id.replace(/_casing$/, "");
    if (TUNNEL_MAJOR.includes(core) || TUNNEL_MID.includes(core)) {
      return xray
        ? { "line-color": "#083344", "line-opacity": 0.95, "line-dasharray": [2.4, 1.1] }
        : { "line-color": "#475569", "line-opacity": 0.72, "line-dasharray": [2.2, 1.4] };
    }
    if (TUNNEL_MINOR.includes(core) || TUNNEL_PATH.includes(core)) {
      return xray
        ? { "line-color": "#064e3b", "line-opacity": 0.9, "line-dasharray": [1.8, 1.1] }
        : { "line-color": "#64748b", "line-opacity": 0.6, "line-dasharray": [1.8, 1.3] };
    }
    if (ROAD_MAJOR.includes(core)) {
      return { "line-color": pal.roadMajorCasing, "line-opacity": xray ? 0.45 : 1 };
    }
    if (ROAD_MID.includes(core)) {
      return { "line-color": pal.roadMidCasing, "line-opacity": xray ? 0.38 : 1 };
    }
    if (ROAD_MINOR.includes(core) || ROAD_PATH.includes(core)) {
      return { "line-color": pal.roadMinorCasing, "line-opacity": xray ? 0.32 : 1 };
    }
    return null;
  }
  // 지하차도·도로 터널·보행 지하보도·지하철도 분리 표현
  if (TUNNEL_MAJOR.includes(id)) {
    return xray
      ? { "line-color": "#22d3ee", "line-opacity": 0.96 }
      : { "line-color": "#7b8fa6", "line-opacity": 0.78 };
  }
  if (TUNNEL_MID.includes(id)) {
    return xray
      ? { "line-color": "#38bdf8", "line-opacity": 0.94 }
      : { "line-color": "#8fa2b8", "line-opacity": 0.76 };
  }
  if (TUNNEL_MINOR.includes(id)) {
    return xray
      ? { "line-color": "#67e8f9", "line-opacity": 0.88 }
      : { "line-color": "#94a3b8", "line-opacity": 0.72 };
  }
  if (TUNNEL_PATH.includes(id)) {
    return xray
      ? { "line-color": "#34d399", "line-opacity": 0.96, "line-dasharray": [2.0, 1.0] }
      : { "line-color": "#4f8a7d", "line-opacity": 0.78, "line-dasharray": [1.6, 1.2] };
  }
  if (TUNNEL_RAIL.includes(id)) {
    return xray
      ? { "line-color": "#a78bfa", "line-opacity": 0.95, "line-dasharray": [2.6, 1.2] }
      : { "line-color": "#7c8ca3", "line-opacity": 0.74, "line-dasharray": [2.2, 1.4] };
  }
  if (ROAD_MAJOR.includes(id)) return { "line-color": pal.roadMajor, "line-opacity": xray ? 0.42 : 1 };
  if (ROAD_MID.includes(id)) return { "line-color": pal.roadMid, "line-opacity": xray ? 0.36 : 1 };
  if (ROAD_MINOR.includes(id)) return { "line-color": pal.roadMinor, "line-opacity": xray ? 0.32 : 1 };
  if (ROAD_PATH.includes(id)) return { "line-color": pal.path, "line-opacity": xray ? 0.3 : 1 };
  if (RAIL.includes(id)) return { "line-color": pal.rail, "line-opacity": xray ? 0.45 : 1 };
  if (id.startsWith("boundary_")) return { "line-color": pal.boundary };
  if (LABELS_PLACE.includes(id)) {
    return { "text-color": pal.placeText, "text-halo-color": pal.labelHalo, "text-halo-width": 1.2 };
  }
  if (LABELS_WATER.includes(id)) {
    return { "text-color": pal.waterLabel, "text-halo-color": pal.labelHalo };
  }
  if (LABELS_PLAIN.includes(id)) {
    return { "text-color": pal.labelText, "text-halo-color": pal.labelHalo };
  }
  return null;
}

/** 지금 지도에 배경 팔레트를 다시 칠한다 */
function applyBasePalette(map: MlMap, pal: BasePalette, xray = false) {
  for (const layer of map.getStyle().layers) {
    const paint = basePaintFor(layer.id, pal, xray);
    if (!paint) continue;
    for (const [prop, value] of Object.entries(paint)) {
      map.setPaintProperty(
        layer.id,
        prop as Parameters<MlMap["setPaintProperty"]>[1],
        value as Parameters<MlMap["setPaintProperty"]>[2],
      );
    }
  }
}

/** OpenFreeMap Liberty 스타일을 localStorage(24h)로 즉시 복원해 리프레쉬 시 0ms 로 3D 지도를 띄운다 */
async function loadBaseStyle(mood: ResolvedMood): Promise<StyleSpecification> {
  if (!cachedStylePromise) {
    const stored = readCachedStyle();
    if (stored) {
      cachedStylePromise = Promise.resolve(stored.style);
      if (!stored.fresh) {
        // 만료된 캐시도 0ms 로 즉시 사용하고 백그라운드에서 조용히 최신 스타일을 갱신
        void fetch(OPENFREEMAP_STYLE_URL)
          .then((res) => (res.ok ? (res.json() as Promise<StyleSpecification>) : null))
          .then((fresh) => {
            if (fresh?.layers) writeCachedStyle(fresh);
          })
          .catch(() => undefined);
      }
    } else {
      cachedStylePromise = fetch(OPENFREEMAP_STYLE_URL)
        .then((res) => {
          if (!res.ok) throw new Error(`스타일 로드 실패 (${res.status})`);
          return res.json() as Promise<StyleSpecification>;
        })
        .then((json) => {
          writeCachedStyle(json);
          return json;
        })
        .catch((err) => {
          cachedStylePromise = null;
          throw err;
        });
    }
  }
  const raw = await cachedStylePromise;
  const cloned = structuredClone(raw);

  // 지도를 깨끗하게: 의왕 데이터와 겹치거나 잡음만 되는 기본 레이어를 걷어낸다
  cloned.layers = cloned.layers.filter((l) => !BASE_DROP_LAYERS.has(l.id) && !l.id.endsWith("_hatching"));

  const uiwangPoly: GeoJSON.Feature<GeoJSON.Polygon> = {
    type: "Feature",
    properties: {},
    geometry: { type: "Polygon", coordinates: [ringToLngLat(UIWANG_BOUNDARY)] },
  };
  const palette = MOOD_SPECS[mood].base;

  for (const layer of cloned.layers) {
    // 모든 글자는 한글(name:ko / name:nonlatin)을 먼저 쓴다
    if (layer.type === "symbol" && layer.layout && "text-field" in layer.layout) {
      const tf = (layer.layout as Record<string, unknown>)["text-field"];
      if (tf && JSON.stringify(tf).includes("name")) {
        (layer.layout as Record<string, unknown>)["text-field"] = [
          "coalesce",
          ["get", "name:ko"],
          ["get", "name:nonlatin"],
          ["get", "name"],
          ["get", "name:latin"],
        ];
      }
    }

    // 도로명·동네 이름·물 이름은 의왕 안에서만, 시·군 이름은 인접 시 범위 안에서만 쓴다
    if (layer.type === "symbol") {
      const scope = UIWANG_ONLY_LABELS.has(layer.id)
        ? uiwangPoly
        : NEIGHBOR_ONLY_LABELS.has(layer.id)
          ? NEIGHBOR_POLYGON
          : null;
      if (scope) {
        const merged = andWithin(layer.filter, scope);
        if (merged) layer.filter = merged;
      }
    }
    if (layer.id === "poi_r1") {
      // 기본 POI 는 아주 가까이에서만 — 앱의 카테고리 핀과 겹치지 않게
      layer.minzoom = 16;
    }

    const paint = basePaintFor(layer.id, palette);
    if (paint) {
      layer.paint = { ...(layer.paint ?? {}), ...paint } as typeof layer.paint;
    }
  }

  // 기존 단순 회색 3D 건물 레이어를 제거하고 높이별 건축 톤을 입힌 커스텀 레이어로 교체한다
  cloned.layers = cloned.layers.filter((l) => l.id !== "building-3d");

  // 의왕시 경계 내부는 Overture 100% 불투명 3D 건물만 표시하고, 경계 밖 인접 시(안양·군포·수원·과천)만
  // 첫 프레임부터 즉시 반투명 배경 톤으로 분리한다 (로딩 중 의왕 내부가 반투명하게 비치는 현상 차단).
  const initialUiwangPoly: GeoJSON.Feature<GeoJSON.Polygon> = {
    type: "Feature",
    properties: {},
    geometry: {
      type: "Polygon",
      coordinates: [ringToLngLat(UIWANG_BOUNDARY)],
    },
  };
  const initialOutsideFilter = ["!", ["within", initialUiwangPoly]] as ExpressionSpecification;

  // 바닥 건물 풋프린트 윤곽을 또렷하게 다듬고, 바로 아래에 부드러운 접지 그림자 레이어를 삽입한다
  const buildingFillIdx = cloned.layers.findIndex(
    (l) => l.id === "building" && l.type === "fill",
  );
  if (buildingFillIdx >= 0) {
    const bLayer = cloned.layers[buildingFillIdx];
    bLayer.minzoom = 12.0;
    if ("filter" in bLayer) {
      bLayer.filter = initialOutsideFilter;
    }
    bLayer.paint = {
      ...(bLayer.paint ?? {}),
      "fill-color": "#dbe3ec",
      "fill-opacity": 0.42,
      "fill-outline-color": "rgba(100, 116, 139, 0.14)",
    };
    const buildingShadowLayer: StyleSpecification["layers"][number] = {
      id: "uiwang-buildings-shadow",
      type: "fill",
      source: "openmaptiles",
      "source-layer": "building",
      minzoom: 12.2,
      filter: initialOutsideFilter,
      paint: {
        "fill-color": "#0f172a",
        "fill-opacity": ["interpolate", ["linear"], ["zoom"], 12.2, 0, 13.6, 0.05],
        "fill-translate": [2.8, 2.8],
        "fill-translate-anchor": "map",
      },
    };
    cloned.layers.splice(buildingFillIdx, 0, buildingShadowLayer);
  }

  // SRTM 고도 타일(AWS Terrarium) — 청계산·백운산·모락산·광교산 실측 지형
  // maxzoom 12(원본 ~30m 해상도)로 제한해 도심 지붕 위 거친 DEM 계단 노이즈를 방지한다
  cloned.sources["terrain-dem"] = {
    type: "raster-dem",
    tiles: [TERRARIUM_TILES],
    encoding: "terrarium",
    tileSize: 256,
    maxzoom: 12,
  };

  // 산악 음영(hillshade)은 도로·건물 아래에 깔아 지형 기복이 조각처럼 또렷이 비치게 한다
  const firstRoadIdx = cloned.layers.findIndex(
    (l) => l.id.includes("road") || l.id.includes("tunnel") || l.id === "uiwang-buildings-shadow",
  );
  const hillshadeLayer: StyleSpecification["layers"][number] = {
    id: "uiwang-hillshade",
    type: "hillshade",
    source: "terrain-dem",
    paint: {
      "hillshade-method": "combined",
      "hillshade-exaggeration": 0.54,
      "hillshade-illumination-anchor": "map",
      "hillshade-illumination-direction": [315],
      "hillshade-illumination-altitude": [42],
      "hillshade-highlight-color": ["rgba(255, 252, 240, 0.38)"],
      "hillshade-shadow-color": ["rgba(38, 56, 84, 0.42)"],
      "hillshade-accent-color": "#5c738c",
    },
  };
  if (firstRoadIdx >= 0) {
    cloned.layers.splice(firstRoadIdx, 0, hillshadeLayer);
  } else {
    cloned.layers.push(hillshadeLayer);
  }

  // 의왕시 경계 밖 인접 지역(안양·군포·수원·과천) 3D 배경 건물 레이어.
  // 의왕시 내부 건물(uiwang-overture-buildings-3d)이 주인공으로 부각되도록 저채도·반투명으로 억제한다.
  // OpenFreeMap 스타일에는 road_one_way_arrow(symbol) 뒤에 교량·2D 건물 풋프린트(building)·경계선(line)이
  // 이어진다. 반드시 모든 바닥 fill/line 레이어보다 뒤에 배치해야 3D 지형(RTT) 패스가 3D 건물을 덮지 않는다.
  let lastGroundIdx = -1;
  for (let i = 0; i < cloned.layers.length; i++) {
    const t = cloned.layers[i].type;
    if (t === "background" || t === "fill" || t === "line" || t === "raster" || t === "hillshade") {
      lastGroundIdx = i;
    }
  }
  const building3dLayer: StyleSpecification["layers"][number] = {
    id: "uiwang-buildings-3d",
    type: "fill-extrusion",
    source: "openmaptiles",
    "source-layer": "building",
    minzoom: 12.0,
    filter: ["all", ["!", ["has", "hide_3d"]], NEIGHBOR_3D_FILTER, initialOutsideFilter],
    paint: {
      // 의왕시 경계 밖은 저채도 슬레이트 톤 + 낮은 불투명도로 억제해 의왕시 내부 3D 건축물이 또렷하게 부각되게 한다
      "fill-extrusion-color": [
        "interpolate",
        ["linear"],
        ["coalesce", ["get", "render_height"], 10],
        0,
        "#8d9fb3",
        10,
        "#8395aa",
        22,
        "#788aa0",
        42,
        "#6d8096",
        70,
        "#62758c",
      ],
      "fill-extrusion-base": [
        "interpolate",
        ["linear"],
        ["zoom"],
        12.0,
        0,
        13.0,
        ["coalesce", ["get", "render_min_height"], 0],
      ],
      "fill-extrusion-height": [
        "interpolate",
        ["linear"],
        ["zoom"],
        12.0,
        0,
        13.0,
        ["max", ["coalesce", ["get", "render_height"], 10], 8],
      ],
      "fill-extrusion-opacity": 0.22,
      "fill-extrusion-vertical-gradient": true,
    },
  };

  if (lastGroundIdx >= 0) {
    cloned.layers.splice(lastGroundIdx + 1, 0, building3dLayer);
  } else {
    cloned.layers.push(building3dLayer);
  }

  return cloned;
}

/**
 * 3D 건물은 의왕과 맞닿은 시까지만 세운다 (NEIGHBOR_BBOX).
 * 그 바깥은 평면 풋프린트만 남아 지평선 쪽이 깨끗하게 비워진다.
 */
const NEIGHBOR_3D_FILTER = ["within", NEIGHBOR_POLYGON] as ExpressionSpecification;
/**
 * 장소 우선순위 — 핀끼리 겹치면 낮은 숫자가 남고, 가려진 곳은 점으로 남는다.
 *   0 길잡이가 되는 곳 (병원·공공기관·학교·지하철역)
 *   1 생활 거점 (마트·약국·은행·문화시설·공원)
 *   2 그 밖 (음식점·카페·편의점 …)
 */
const PLACE_RANK: Record<string, number> = {
  HP8: 0,
  PO3: 0,
  KIOSK: 0,
  SC4: 0,
  SW8: 0,
  KIDS: 1,
  AED: 1,
  PKG: 1,
  WC: 1,
  MT1: 1,
  PM9: 1,
  BK9: 1,
  CT1: 1,
  PARK: 1,
};
/** 핀 이름표 — 핀과 함께 놓이고, 자리가 없으면 이름만 빠진다 */
const PLACE_PIN_TEXT: SymbolLayerSpecification["layout"] = {
  "text-field": ["step", ["zoom"], "", 15, ["get", "name"]],
  "text-size": 11.5,
  "text-offset": [0, 1.3],
  "text-anchor": "top",
  "text-font": ["Noto Sans Regular"],
  "text-optional": true,
};
const PLACE_PIN_TEXT_PAINT: SymbolLayerSpecification["paint"] = {
  "text-color": "#0f172a",
  "text-halo-color": "rgba(255,255,255,0.96)",
  "text-halo-width": 2.1,
};

/** 바탕이 밝을 때의 이름표 글자색 — 어두운 지도에서는 밝은 글자와 짙은 테두리로 뒤집는다 */
const LABEL_INK: Record<string, string> = {
  "dong-3d-label": "#0f172a",
  "dong-overview-labels": "#1e3a5f",
  "shelters-labels": "#1e3a8a",
  "libraries-labels": "#1e3a8a",
  "medical-open-labels": "#23201c",
  "stops-labels": "#0c4a6e",
  "places-points": "#0f172a",
  "places-points-key": "#0f172a",
  "places-selected": "#0f172a",
  "line1-stations-labels": "#003974",
};

/** 같은 대상을 다른 모양으로 그리는 레이어 — 클릭·호버는 원래 레이어처럼 다룬다 */
const LAYER_ALIAS: Record<string, string> = {
  "vehicles-3d-underground": "vehicles-3d",
  "vehicles-dots": "vehicles-labels",
  "places-selected": "places-points",
  "places-points-key": "places-points",
  "places-dots": "places-points",
};

/**
 * 빛줄기 대시 애니메이션 프레임. [선, 빈칸, 선, ...] 의 시작점을 조금씩 밀어
 * 선이 진행 방향으로 흐르는 것처럼 보이게 한다 (MapLibre 에는 dash offset 이 없다).
 */
function buildDashFrames(dash: number, gap: number, step: number): number[][] {
  const frames: number[][] = [];
  for (let t = 0; t <= dash + 1e-9; t += step) frames.push([t, gap, dash - t]);
  for (let t = step; t < gap - 1e-9; t += step) frames.push([0, t, dash, gap - t]);
  return frames;
}
const FLOW_DASH_FRAMES = buildDashFrames(2.5, 7.5, 0.5);
const FLOW_FRAME_MS = 70;

/** 지도 축소 한계. 이보다 멀어지면 인접 시 바깥이 화면 대부분을 차지한다 */
const MAP_MIN_ZOOM = 11.6;
const MAP_MAX_ZOOM = 18.8;

/**
 * 카메라 중심을 인접 시 범위(NEIGHBOR_BBOX) 안에 묶는다.
 *
 * maxBounds 를 쓰지 않는 이유: maxBounds 는 "화면 전체"가 범위 안에 들도록
 * 확대를 강제한다. 넓은 데스크톱 화면에서는 의왕 전경(줌 ~13)조차 범위를
 * 넘어 강제로 확대돼 버린다. 중심만 묶으면 전경은 그대로 두고, 끌어서
 * 인접 시 밖으로 나가는 것만 막는다.
 */
function constrainToNeighbor(lngLat: maplibregl.LngLat, zoom: number) {
  const c = clampToNeighbor(lngLat.lat, lngLat.lng);
  return {
    center: new maplibregl.LngLat(c.lng, c.lat),
    zoom: Math.min(MAP_MAX_ZOOM, Math.max(MAP_MIN_ZOOM, zoom)),
  };
}

function emptyFC(): GeoJSON.FeatureCollection {
  return { type: "FeatureCollection", features: [] };
}

function ringToLngLat(ring: readonly (readonly [number, number])[]): [number, number][] {
  const pts: [number, number][] = ring.map(([lat, lng]) => [lng, lat]);
  if (pts.length > 0) {
    const first = pts[0];
    const last = pts[pts.length - 1];
    if (first[0] !== last[0] || first[1] !== last[1]) pts.push([first[0], first[1]]);
  }
  return pts;
}

function buildMaskGeoJSON(): GeoJSON.FeatureCollection {
  const outer: [number, number][] = [
    [125.0, 36.0],
    [129.0, 36.0],
    [129.0, 38.8],
    [125.0, 38.8],
    [125.0, 36.0],
  ];
  const hole = ringToLngLat(UIWANG_BOUNDARY);
  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: {},
        geometry: {
          type: "Polygon",
          coordinates: [outer, hole],
        },
      },
    ],
  };
}

function buildCityBorderGeoJSON(): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: {},
        geometry: {
          type: "LineString",
          coordinates: ringToLngLat(UIWANG_BOUNDARY),
        },
      },
    ],
  };
}

/**
 * 인접 시 범위 바깥을 단계적으로 덮는 고리들 (원경 안개).
 * 범위 끝에서 바깥으로 갈수록 진해져, 지도가 칼로 자른 듯 끝나지 않고
 * 안개 속으로 스며들듯 사라진다. 각 고리의 불투명도는 o 속성에 둔다.
 */
function buildFarFadeGeoJSON(): GeoJSON.FeatureCollection {
  const { minX, maxX, minY, maxY } = NEIGHBOR_BBOX;
  const rect = (d: number): [number, number][] => [
    [minX - d, minY - d],
    [maxX + d, minY - d],
    [maxX + d, maxY + d],
    [minX - d, maxY + d],
    [minX - d, minY - d],
  ];
  // 바깥 고리에서 안쪽 구멍 방향은 반대로 돌린다
  const hole = (d: number) => rect(d).slice().reverse();
  const steps: { from: number; to: number; o: number }[] = [
    { from: 0, to: 0.01, o: 0.3 },
    { from: 0.01, to: 0.022, o: 0.55 },
    { from: 0.022, to: 0.04, o: 0.78 },
    { from: 0.04, to: 3, o: 0.94 },
  ];
  return {
    type: "FeatureCollection",
    features: steps.map(({ from, to, o }) => ({
      type: "Feature",
      properties: { o },
      geometry: { type: "Polygon", coordinates: [rect(to), hole(from)] },
    })),
  };
}

function interpolateHex(hexLow: string, hexHigh: string, t: number): string {
  const clamped = Math.max(0, Math.min(1, t));
  const parse = (h: string) => [
    parseInt(h.slice(1, 3), 16),
    parseInt(h.slice(3, 5), 16),
    parseInt(h.slice(5, 7), 16),
  ];
  const [r1, g1, b1] = parse(hexLow);
  const [r2, g2, b2] = parse(hexHigh);
  const r = Math.round(r1 + (r2 - r1) * clamped);
  const g = Math.round(g1 + (g2 - g1) * clamped);
  const b = Math.round(b1 + (b2 - b1) * clamped);
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

const MARKER_SVG = {
  train:
    '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="4.5" width="12" height="13" rx="2.8"/><path d="M6 11.5h12M9 17.5 7 20.5M15 17.5l2 3"/></svg>',
  cross:
    '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M12 6v12M6 12h12"/></svg>',
  landmark:
    '<span style="width:6px;height:6px;border-radius:999px;background:#7c3aed;display:inline-block" aria-hidden="true"></span>',
} as const;

function formatSubwayBadgeEtaText(
  subway: SubwayPayload | null,
  nowMs: number,
  syncedUpEta?: number | null,
  syncedDownEta?: number | null,
): string {
  const isCompact = typeof window !== "undefined" && window.innerWidth < 640;
  const upItem = selectNextArrival(subway?.up, nowMs);
  const downItem = selectNextArrival(subway?.down, nowMs);
  const upRem = syncedUpEta ?? (upItem ? computeLiveArrivalEtaSec(upItem, nowMs) : null);
  const downRem = syncedDownEta ?? (downItem ? computeLiveArrivalEtaSec(downItem, nowMs) : null);

  const fmtRem = (rem: number | null, item?: SubwayPayload["up"][number]) => {
    if (rem != null) {
      if (rem <= 6 && rem >= -SUBWAY_PLATFORM_DWELL_SEC) return "정차";
      if (rem < -SUBWAY_PLATFORM_DWELL_SEC) return "출발";
      const clock = formatKstClock(nowMs + rem * 1000);
      if (rem <= SUBWAY_APPROACH_SEC + 5) return isCompact ? "진입" : `진입(${clock})`;
      if (rem < 55) return isCompact ? "곧도착" : `곧도착(${clock})`;
      const min = Math.max(1, Math.round(rem / 60));
      return isCompact ? `${min}분` : `${min}분(${clock})`;
    }
    if (item?.arvlMsg) {
      const m = item.arvlMsg.replace(/\[|\]/g, "").trim();
      const stationGap = m.match(/^(\d+)번째\s*전역/);
      if (stationGap) return `${stationGap[1]}전역`;
      if (/진입/.test(m)) return "진입";
      if (/도착/.test(m)) return "도착";
      if (/출발/.test(m)) return "출발";
      return m.split(/[\s(]/)[0] ?? "";
    }
    return "";
  };

  const parts: string[] = [];
  const upText = fmtRem(upRem, upItem);
  const downText = fmtRem(downRem, downItem);
  if (upText) parts.push(`▲ ${upText}`);
  if (downText) parts.push(`▼ ${downText}`);
  return parts.join(" · ");
}

function createSubwayBadgeEl(
  subway: SubwayPayload | null,
  syncedUpEta?: number | null,
  syncedDownEta?: number | null,
): { el: HTMLDivElement; etaSpan: HTMLSpanElement } {
  const el = document.createElement("div");
  el.style.cssText = `
    display:flex;align-items:center;gap:5px;
    padding:4px 8px 4px 7px;border-radius:999px;
    background:#0052a4;color:#fff;border:1px solid rgba(255,255,255,0.45);cursor:pointer;
    box-shadow:0 2px 8px rgba(15,23,42,0.28);
    font-size:11px;font-weight:700;white-space:nowrap;
    font-family:Pretendard,-apple-system,"Apple SD Gothic Neo",sans-serif;`;

  const ico = document.createElement("span");
  ico.style.cssText = "display:inline-flex;align-items:center";
  ico.innerHTML = MARKER_SVG.train;
  const badge = document.createElement("span");
  badge.textContent = "의왕역 1호선";
  el.append(ico, badge);

  const etaSpan = document.createElement("span");
  etaSpan.style.cssText =
    "font-weight:700;font-size:10.5px;padding:1px 6px;border-radius:999px;background:rgba(255,255,255,0.18);font-variant-numeric:tabular-nums;";
  const initialText = formatSubwayBadgeEtaText(subway, Date.now(), syncedUpEta, syncedDownEta);
  etaSpan.textContent = initialText;
  etaSpan.style.display = initialText ? "" : "none";
  el.append(etaSpan);

  return { el, etaSpan };
}

function createMeEl(): HTMLDivElement {
  const el = document.createElement("div");
  el.title = "내 위치";
  el.style.cssText = `
    width:18px;height:18px;border-radius:999px;background:#1a5fb4;
    border:3px solid #fff;box-shadow:0 0 0 4px rgba(26,95,180,.32),0 2px 8px rgba(16,32,43,.4);`;
  return el;
}

export interface Map3DProps {
  center: { lat: number; lng: number };
  level: number;
  places: Place[];
  incidents: Incident[];
  busStops: BusStop[];
  medicalOpen: MedicalPlace[];
  emergencyRooms: EmergencyRoom[];
  busPositions: BusPositionsPayload[];
  busPaths: Record<string, RouteSegments>;
  trackedRoutePath?: RouteSegments | null;
  landmarks: LandmarkItem[];
  evStations: EvStation[];
  shelters: ShelterItem[];
  libraries: LibraryItem[];
  factories: FactoryItem[];
  localCurrency: LocalCurrencyMerchant[];
  subway: SubwayPayload | null;
  trafficSegments: TrafficSegment[];
  me: { lat: number; lng: number } | null;
  cctvs: Cctv[];
  activeDong: string | null;
  dongFactoryCounts: Record<string, number>;
  dongEvCounts: Record<string, number>;
  fitBounds: { minLat: number; maxLat: number; minLng: number; maxLng: number } | null;
  dimOutside: boolean;
  sheetOpen: boolean;
  selectedPlaceId: string | null;
  activeLayers: PublicLayerState;
  dong3dMetric: Dong3DMetric;
  quality: QualityTier;
  lightingMood: LightingMood;
  airGrade: AirGrade | null;
  weatherPrecip: string | null;
  weatherNow?: WeatherNow | null;
  aircraft?: Aircraft[];
  cameraPreset: { preset: CameraPreset; seq: number } | null;
  cameraCommand: { kind: "pitch" | "resetNorth"; value?: number; seq: number } | null;
  focusTarget: FocusTarget3D | null;
  pickedBuilding: PickedBuilding | null;
  selectedFutureRailLineId?: FutureRailLineId | null;
  selectedFutureRailStationId?: string | null;
  selectedTrailId?: string | null;
  selectedDevZoneId?: string | null;
  selectedUnderpassId?: string | null;
  onSelectPlace: (p: Place) => void;
  onSelectMedical?: (m: MedicalPlace) => void;
  onSelectEmergency?: (r: EmergencyRoom) => void;
  onSelectLandmark?: (l: LandmarkItem) => void;
  onSelectEv?: (s: EvStation) => void;
  onSelectShelter?: (s: ShelterItem) => void;
  onSelectLibrary?: (l: LibraryItem) => void;
  onSelectCurrency?: (m: LocalCurrencyMerchant) => void;
  onSelectFactory?: (f: FactoryItem) => void;
  onSelectDong?: (dongName: string) => void;
  onSelectSubway?: () => void;
  onSelectBus?: (routeId: string, routeName: string) => void;
  onSelectAircraft?: (a: Aircraft) => void;
  onSelectFutureRailStation?: (st: FutureRailStation) => void;
  onSelectFutureRailLine?: (id: FutureRailLineId) => void;
  onSelectTrail?: (trail: UiwangTrail) => void;
  onSelectDevZone?: (zone: UiwangDevZone) => void;
  onSelectUnderpass?: (underpass: UiwangUnderpass) => void;
  onClearTrack?: () => void;
  onSelectStop: (s: BusStop) => void;
  onSelectIncident: (i: Incident) => void;
  onSelectCctv: (c: Cctv) => void;
  onPickBuilding?: (b: PickedBuilding) => void;
  onMapMoved: (c: { lat: number; lng: number }) => void;
  onBoundsChanged: (rect: string, center: { lat: number; lng: number }, level: number) => void;
  onViewFitted: (center: { lat: number; lng: number }, level: number) => void;
  onCameraPose?: (pose: { pitch: number; bearing: number; zoom: number }) => void;
  onWebGLFallback?: (reason: string) => void;
}

type CameraPad = { top: number; right: number; bottom: number; left: number };

/** 뉴스 패널·상단 검색/필터 바를 제외한 가시 영역에 의왕시 경계가 꽉 차도록 여백을 최소화한다 */
function cityFillPadding(sheetOpen: boolean): CameraPad {
  if (typeof window === "undefined") {
    return { top: 40, left: sheetOpen ? 368 : 16, right: 24, bottom: 14 };
  }
  if (window.innerWidth >= 1280) {
    return {
      top: 38,
      left: sheetOpen ? 368 : 16,
      right: 24,
      bottom: 14,
    };
  }
  if (window.innerWidth >= 640) {
    return {
      top: 76,
      left: sheetOpen ? 368 : 16,
      right: 20,
      bottom: 14,
    };
  }
  return {
    top: 132,
    left: 6,
    right: 6,
    bottom: sheetOpen ? Math.round(window.innerHeight * 0.39) : 16,
  };
}

/**
 * 사각형 BBOX 대신 실제 의왕시 행정경계 398개 꼭짓점을 3D 원근(pitch·bearing)으로 직접 투영해
 * 가시 영역(pad 내부)에 빈 여백 없이 의왕시 지도가 꽉 차는 정확한 중심·줌을 계산한다.
 */
function solveTightUiwangCamera(
  map: MlMap,
  pad: CameraPad,
  pitch: number,
  bearing: number,
  guardRef: { current: boolean },
  applyDirectly: boolean,
): { center: [number, number]; zoom: number; pitch: number; bearing: number } {
  const canvas = map.getCanvas();
  const w = canvas.clientWidth || window.innerWidth;
  const h = canvas.clientHeight || window.innerHeight;
  const targetW = Math.max(80, w - pad.left - pad.right);
  const targetH = Math.max(80, h - pad.top - pad.bottom);
  const targetCx = pad.left + targetW / 2;
  const targetCy = pad.top + targetH / 2;

  const prev = applyDirectly
    ? null
    : {
        center: map.getCenter(),
        zoom: map.getZoom(),
        pitch: map.getPitch(),
        bearing: map.getBearing(),
        padding: map.getPadding(),
      };

  guardRef.current = true;
  try {
    map.jumpTo({
      center: [126.988, 37.358],
      zoom: 12.2,
      pitch,
      bearing,
      padding: { top: 0, right: 0, bottom: 0, left: 0 },
    });

    for (let iter = 0; iter < 5; iter++) {
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const [lat, lng] of UIWANG_BOUNDARY) {
        const pt = map.project([lng, lat]);
        if (pt.x < minX) minX = pt.x;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.y > maxY) maxY = pt.y;
      }
      const curW = Math.max(1, maxX - minX);
      const curH = Math.max(1, maxY - minY);
      const curCx = (minX + maxX) / 2;
      const curCy = (minY + maxY) / 2;
      const scale = Math.min(targetW / curW, targetH / curH);
      const nextZoom = Math.max(MAP_MIN_ZOOM, Math.min(14.8, map.getZoom() + Math.log2(scale)));
      const curCenterPx = map.project(map.getCenter());
      const shifted = map.unproject([
        curCenterPx.x + (curCx - targetCx),
        curCenterPx.y + (curCy - targetCy),
      ]);
      map.jumpTo({
        center: [shifted.lng, shifted.lat],
        zoom: nextZoom,
        pitch,
        bearing,
        padding: { top: 0, right: 0, bottom: 0, left: 0 },
      });
    }

    const finalCenter = map.getCenter();
    const result = {
      center: [finalCenter.lng, finalCenter.lat] as [number, number],
      zoom: map.getZoom(),
      pitch,
      bearing,
    };

    if (prev) {
      map.jumpTo(prev);
    }
    return result;
  } finally {
    guardRef.current = false;
  }
}

export default function Map3D(props: Map3DProps) {
  const {
    center,
    level,
    places,
    incidents,
    busStops,
    medicalOpen,
    emergencyRooms,
    busPositions,
    busPaths,
    trackedRoutePath,
    landmarks,
    evStations,
    shelters,
    libraries,
    factories,
    localCurrency,
    subway,
    trafficSegments,
    me,
    cctvs,
    activeDong,
    dongFactoryCounts,
    dongEvCounts,
    fitBounds,
    dimOutside,
    sheetOpen,
    selectedPlaceId,
    activeLayers,
    dong3dMetric,
    quality,
    lightingMood,
    airGrade,
    weatherPrecip,
    weatherNow,
    aircraft,
    cameraPreset,
    cameraCommand,
    focusTarget,
    pickedBuilding,
    selectedFutureRailLineId,
    selectedFutureRailStationId,
    selectedTrailId,
    selectedDevZoneId,
    selectedUnderpassId,
  } = props;

  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  /** 배경 지도를 마지막으로 어느 모드·X-Ray 조합으로 칠했는지 — 같으면 다시 칠하지 않는다 */
  const appliedBaseMoodRef = useRef<string | null>(null);
  const [mapInstance, setMapInstance] = useState<MlMap | null>(null);
  const readyRef = useRef(false);
  const ownViewRef = useRef<{ lat: number; lng: number; level: number } | null>(null);
  const solvingCameraRef = useRef(false);
  const sheetRef = useRef(sheetOpen);
  const decodedBuildingsRef = useRef<GeoJSON.FeatureCollection | null>(null);
  const cityLightsRef = useRef<CityLightsLayer | null>(null);
  const shadowGeomKeyRef = useRef<string>("");
  const celestialSceneRef = useRef<CelestialScene | null>(null);

  /** 실시간 태양·달 각도 변화(>= 0.4° 또는 비율 >= 0.04)가 있을 때만 5,826개 건물 투사 그림자 GeoJSON을 재계산 */
  const syncSolarShadowGeometry = (map: MlMap, celestial: CelestialScene, force = false) => {
    const buildings = decodedBuildingsRef.current;
    if (!buildings) return;
    const src = map.getSource("uiwang-solar-shadows-src") as GeoJSONSource | undefined;
    if (!src) return;
    const bearingBucket = Math.round(celestial.shadowBearingDeg * 2.5); // 0.4° 단위
    const ratioBucket = Math.round(celestial.shadowLengthRatio * 25); // 0.04 단위
    const key =
      celestial.castShadowOpacity <= 0.005 || celestial.shadowLengthRatio <= 0.04
        ? "off"
        : `${bearingBucket}:${ratioBucket}`;
    if (!force && shadowGeomKeyRef.current === key) return;
    shadowGeomKeyRef.current = key;
    if (key === "off") {
      src.setData(emptyFC());
      return;
    }
    src.setData(
      buildSolarShadowsGeoJSON(buildings, {
        shadowBearingDeg: celestial.shadowBearingDeg,
        lengthRatio: celestial.shadowLengthRatio,
      }),
    );
  };

  // 클릭 핸들러가 최신 props/데이터를 읽도록 ref 로 보관
  const latestRef = useRef(props);
  useEffect(() => {
    latestRef.current = props;
    sheetRef.current = sheetOpen;
  });

  // DOM 마커 참조 (의왕역 1호선, 내 위치, 랜드마크, 응급실) — 버스·1호선 열차는 WebGL 3D 입체 모델로 렌더
  const meMarkerRef = useRef<MlMarker | null>(null);
  const subwayMarkerRef = useRef<MlMarker | null>(null);
  const subwayEtaSpanRef = useRef<HTMLSpanElement | null>(null);
  const lastSubwayBadgeMsRef = useRef<number>(0);
  const landmarkMarkersRef = useRef<MlMarker[]>([]);
  const emergencyMarkersRef = useRef<MlMarker[]>([]);
  const busMarksRef = useRef(
    new Map<
      string,
      {
        routeId: string;
        routeName: string;
        category?: "city" | "village" | "express" | "airport";
        crowded: number | null;
        lowPlate: boolean;
        nodeName: string;
        nodeOrder: number | null;
        rawTo: LatLng;
        /** 폴리라인 미수신 시 폴백 목표 좌표 */
        fallbackTarget: LatLng;
        /** 현재 화면에 표시 중인 실제 좌표 */
        shown: LatLng;
        /** 확인된 정류소 도로 스냅 좌표 (지연 보정 기준점) */
        stopPos: LatLng;
        /** 확인된 정류소 도로 앵커 */
        stopAnchor: PathAnchor | null;
        heading: number;
        preferredHeading: number | null;
        /** 현재 화면에 표시 중인 버스의 도로 앵커 */
        anchor: PathAnchor | null;
        snappedToRoad: boolean;
        /** 상류 관측 시각 (Unix ms) */
        observedAtMs: number;
        /** 직전 폴링에서 확인한 관측 시각 (같은 정류소 정체 판별용) */
        lastPollObsMs: number;
        /** 동일 정류소 연속 정체 횟수 */
        stallCount: number;
        /** 현재 정류소 기준 이미 달성한 최대 전진 거리(m) — stallCount 증가 시 목표 되감기 방지 */
        maxForwardM: number;
        /** 마지막으로 실제 정류소/좌표 이동이 확인된 벽시계 시각 (장기 정차 고스트 버스 정리용) */
        lastMovedWallMs: number;
        /** 이동 없이 동일 정류소가 반복 관측된 신규 폴링 횟수 */
        consecutiveSamePolls: number;
        /** 일시적 1회 폴링 누락 시 부드러운 관성 주행을 위한 유예 시작 시각 */
        missedSinceWallMs: number | null;
        /** 노선 의왕 구간 말단(경계 이탈) 도달 시각 */
        reachedEndWallMs: number | null;
        /** GBIS 차량 상태 코드 (0=통과, 1=도착, 2=출발) */
        stateCd: number | null;
        /** 다음 정류소까지 간격 (m) */
        stopGapM: number | null;
        /** 차량별 다중 구간 누적 표정속도 EMA (m/s) */
        speedMps: number;
        /** 최근 정류소 간 실측 거리·시간 샘플 (최대 3개) */
        speedSamples: BusSpeedSample[];
        /** 현재 화면 표시 순간 속도 (m/s, 물리 가감속 제한 적용) */
        curSpeedMps: number;
        /** 직전 물리 프레임 시각 (performance.now()) */
        lastFrameMs: number;
      }
    >(),
  );
  const trafficGridRef = useRef<TrafficSpeedGrid | null>(null);
  useEffect(() => {
    trafficGridRef.current =
      trafficSegments.length > 0 ? buildTrafficSpeedGrid(trafficSegments) : null;
  }, [trafficSegments]);
  const subwaySyncRef = useRef<SubwayTrackSync | null>(null);
  const busRafRef = useRef<number | null>(null);
  const lastVehicleDrawRef = useRef<number>(0);
  const renderVehiclesRef = useRef<(() => void) | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [hoverTip, setHoverTip] = useState<{
    x: number;
    y: number;
    title: string;
    subtitle?: string;
    accent?: string;
  } | null>(null);

  // ── 1. MapLibre GL 초기화 ──────────────────────────────────────────
  useEffect(() => {
    if (!containerRef.current) return;
    if (!isWebGLSupported()) {
      latestRef.current.onWebGLFallback?.("이 브라우저에서는 WebGL 3D 지도를 지원하지 않아 2D 지도로 전환했습니다.");
      return;
    }

    let cancelled = false;
    let map: MlMap | null = null;
    const busMarks = busMarksRef.current;

    (async () => {
      try {
        // 스타일과 의왕시 전역 Overture 3D 건축물(5,800+동)을 병렬로 내려받아 초기 로딩 지연을 없앤다
        const overturePromise = loadUiwangBuildings3D().catch((err) => {
          console.warn("[Map3D] Overture 3D 건물 데이터 로드 생략(기본 OSM 유지):", err);
          return null;
        });
        const style = await loadBaseStyle(resolveLightingMood(latestRef.current.lightingMood));
        if (cancelled || !containerRef.current) return;

        const initSpec = resolveQuality(latestRef.current.quality);
        const initialCenter = latestRef.current.center;
        const initialZoom = kakaoLevelToZoom(latestRef.current.level);
        const isCityOverview =
          !latestRef.current.fitBounds &&
          Math.abs(initialCenter.lat - 37.358) < 0.002 &&
          Math.abs(initialCenter.lng - 126.988) < 0.002 &&
          latestRef.current.level === 9;
        const initSheet = latestRef.current.sheetOpen;

        // Next.js Turbopack 번들링 환경에서 MapLibre v6 워커 경로가 깨지지 않도록
        // public/maplibre-gl-worker.mjs 정적 워커 URL 을 명시적으로 지정한다.
        maplibregl.setWorkerUrl("/maplibre-gl-worker.mjs");

        const mlMap = new maplibregl.Map({
          container: containerRef.current,
          style,
          center: [initialCenter.lng, initialCenter.lat],
          zoom: initialZoom,
          pitch: 42,
          bearing: -16,
          maxPitch: 64,
          minZoom: MAP_MIN_ZOOM,
          maxZoom: MAP_MAX_ZOOM,
          transformConstrain: constrainToNeighbor,
          pixelRatio: Math.min(window.devicePixelRatio || 1, initSpec.maxPixelRatio),
          localIdeographFontFamily:
            'Pretendard, -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif',
          attributionControl: false,
        });
        if (isCityOverview) {
          solveTightUiwangCamera(
            mlMap,
            cityFillPadding(initSheet),
            42,
            -16,
            solvingCameraRef,
            true,
          );
        }
        map = mlMap;

        mlMap.addControl(
          new maplibregl.AttributionControl({
            compact: true,
            customAttribution: "의왕시 공공데이터 · Overture Maps · OpenFreeMap · OSM · SRTM",
          }),
          "bottom-left",
        );
        if (window.innerWidth < 640) {
          const attribEl = containerRef.current?.querySelector(".maplibregl-ctrl-attrib");
          attribEl?.classList.remove("maplibregl-compact-show");
          attribEl?.removeAttribute("open");
        }

        let layersMounted = false;
        const mountCustomLayers = () => {
          if (layersMounted || cancelled || !map) return;
          layersMounted = true;

          // 고해상도 RGBA 카테고리 핀 스프라이트 등록 (3D 건물 위 GPU 심볼 핀 · 선명한 흰 테두리 + 그림자)
          const registerPinSprite = (imgId: string, fillHex: string, ringHex = "#ffffff") => {
            if (map!.hasImage(imgId)) return;
            const sz = 44;
            const cx = sz / 2;
            const cy = sz / 2;
            const c = document.createElement("canvas");
            c.width = sz;
            c.height = sz;
            const ctx = c.getContext("2d");
            if (!ctx) return;
            // 부드러운 입체 그림자
            ctx.save();
            ctx.shadowColor = "rgba(15, 23, 42, 0.34)";
            ctx.shadowBlur = 5;
            ctx.shadowOffsetY = 2;
            ctx.beginPath();
            ctx.arc(cx, cy, 14, 0, Math.PI * 2);
            ctx.fillStyle = ringHex;
            ctx.fill();
            ctx.restore();
            // 선명한 컬러 코어
            ctx.beginPath();
            ctx.arc(cx, cy, 10.5, 0, Math.PI * 2);
            ctx.fillStyle = fillHex;
            ctx.fill();
            // 상단 미세 광택
            ctx.beginPath();
            ctx.arc(cx - 3, cy - 3.2, 3, 0, Math.PI * 2);
            ctx.fillStyle = "rgba(255, 255, 255, 0.42)";
            ctx.fill();
            const imgData = ctx.getImageData(0, 0, sz, sz);
            map!.addImage(
              imgId,
              { width: sz, height: sz, data: new Uint8Array(imgData.data.buffer) },
              { pixelRatio: 2 },
            );
          };

          registerPinSprite("pin-FD6", "#ea580c"); // 음식점
          registerPinSprite("pin-CE7", "#b45309"); // 카페
          registerPinSprite("pin-HP8", "#e11d48"); // 병원
          registerPinSprite("pin-PM9", "#0d9488"); // 약국
          registerPinSprite("pin-PO3", "#0369a1"); // 관공서
          registerPinSprite("pin-KIOSK", "#4f46e5"); // 무인민원발급기
          registerPinSprite("pin-SC4", "#0f766e"); // 학교
          registerPinSprite("pin-KIDS", "#db2777"); // 육아·보육
          registerPinSprite("pin-AED", "#f43f5e"); // 자동심장충격기
          registerPinSprite("pin-PKG", "#0d9488"); // 공영주차장
          registerPinSprite("pin-PARK", "#15803d"); // 도시공원
          registerPinSprite("pin-WC", "#0369a1"); // 공중화장실
          registerPinSprite("pin-MT1", "#0284c7"); // 마트
          registerPinSprite("pin-LIB", "#2563eb"); // 도서관
          registerPinSprite("pin-default", "#0284c7");
          registerPinSprite("pin-selected", "#0284c7", "#38bdf8");

          // 버스 정류소 표지 — 장소 핀(둥근 점)과 모양부터 다르게: 둥근 사각 표지판 안에 버스
          if (!map.hasImage("stop-bus")) {
            const sz = 48;
            const c = document.createElement("canvas");
            c.width = sz;
            c.height = sz;
            const ctx = c.getContext("2d");
            if (ctx) {
              const rr = (x: number, y: number, w: number, h: number, r: number) => {
                ctx.beginPath();
                ctx.moveTo(x + r, y);
                ctx.arcTo(x + w, y, x + w, y + h, r);
                ctx.arcTo(x + w, y + h, x, y + h, r);
                ctx.arcTo(x, y + h, x, y, r);
                ctx.arcTo(x, y, x + w, y, r);
                ctx.closePath();
              };
              // 흰 테 + 그림자
              ctx.save();
              ctx.shadowColor = "rgba(15, 23, 42, 0.34)";
              ctx.shadowBlur = 5;
              ctx.shadowOffsetY = 2;
              rr(6, 5, 36, 36, 10);
              ctx.fillStyle = "#ffffff";
              ctx.fill();
              ctx.restore();
              // 표지판 바탕
              rr(9, 8, 30, 30, 8);
              ctx.fillStyle = "#0369a1";
              ctx.fill();
              // 버스 몸체
              rr(16, 13, 16, 18, 3.5);
              ctx.fillStyle = "#ffffff";
              ctx.fill();
              // 앞유리
              rr(18, 15.5, 12, 7, 1.5);
              ctx.fillStyle = "#0369a1";
              ctx.fill();
              // 전조등
              ctx.fillStyle = "#0369a1";
              for (const hx of [19.6, 28.4]) {
                ctx.beginPath();
                ctx.arc(hx, 27, 1.4, 0, Math.PI * 2);
                ctx.fill();
              }
              // 바퀴
              ctx.fillStyle = "#ffffff";
              ctx.fillRect(17, 30, 3.2, 3.6);
              ctx.fillRect(27.8, 30, 3.2, 3.6);
              const img = ctx.getImageData(0, 0, sz, sz);
              map.addImage(
                "stop-bus",
                { width: sz, height: sz, data: new Uint8Array(img.data.buffer) },
                { pixelRatio: 2 },
              );
            }
          }

          // 버스 노선 경로 진행 방향 화살표 스프라이트 (은은하고 심플한 얇은 셰브론)
          if (!map.hasImage("route-dir-arrow")) {
            const aw = 24;
            const ah = 24;
            const ac = document.createElement("canvas");
            ac.width = aw;
            ac.height = ah;
            const actx = ac.getContext("2d");
            if (actx) {
              actx.lineCap = "round";
              actx.lineJoin = "round";
              actx.beginPath();
              actx.moveTo(9, 7.5);
              actx.lineTo(15.5, 12);
              actx.lineTo(9, 16.5);
              actx.strokeStyle = "rgba(15, 23, 42, 0.28)";
              actx.lineWidth = 3.6;
              actx.stroke();
              actx.strokeStyle = "rgba(255, 255, 255, 0.92)";
              actx.lineWidth = 2.0;
              actx.stroke();
              const img = actx.getImageData(0, 0, aw, ah);
              map.addImage(
                "route-dir-arrow",
                { width: aw, height: ah, data: new Uint8Array(img.data.buffer) },
                { pixelRatio: 2 },
              );
            }
          }

          // 의왕 상공 실시간 항공기(제트기 실루엣 + 고도 그림자) 2x 고해상도 스프라이트 등록
          if (!map.hasImage("aircraft-jet")) {
            const sz = 64;
            const drawPlane = (shadow: boolean) => {
              const c = document.createElement("canvas");
              c.width = sz;
              c.height = sz;
              const cx = c.getContext("2d");
              if (!cx) return null;
              cx.save();
              cx.translate(sz / 2, sz / 2);
              // 북쪽(0°)을 향하는 세련된 여객기 실루엣
              cx.beginPath();
              cx.moveTo(0, -24); // 기수
              cx.quadraticCurveTo(3.4, -18, 3.4, -7);
              cx.lineTo(24, 5); // 우측 주익 앞전
              cx.lineTo(24, 9.5);
              cx.lineTo(3.6, 4.5); // 우측 동체 합류
              cx.lineTo(3.0, 15);
              cx.lineTo(10.5, 20.5); // 우측 수평미익
              cx.lineTo(10.5, 23.5);
              cx.lineTo(2.2, 20.5);
              cx.lineTo(0, 23.5); // 꼬리 끝
              cx.lineTo(-2.2, 20.5);
              cx.lineTo(-10.5, 23.5); // 좌측 수평미익
              cx.lineTo(-10.5, 20.5);
              cx.lineTo(-3.0, 15);
              cx.lineTo(-3.6, 4.5);
              cx.lineTo(-24, 9.5); // 좌측 주익
              cx.lineTo(-24, 5);
              cx.lineTo(-3.4, -7);
              cx.quadraticCurveTo(-3.4, -18, 0, -24);
              cx.closePath();

              if (shadow) {
                cx.fillStyle = "rgba(15, 23, 42, 0.34)";
                cx.fill();
              } else {
                const grad = cx.createLinearGradient(0, -24, 0, 24);
                grad.addColorStop(0, "#ffffff");
                grad.addColorStop(0.55, "#e0f2fe");
                grad.addColorStop(1, "#bae6fd");
                cx.fillStyle = grad;
                cx.fill();
                cx.lineWidth = 2.2;
                cx.strokeStyle = "#0369a1";
                cx.lineJoin = "round";
                cx.stroke();
                // 조종석 콕핏 글래스 포인트
                cx.beginPath();
                cx.arc(0, -14.5, 1.8, 0, Math.PI * 2);
                cx.fillStyle = "#0284c7";
                cx.fill();
              }
              cx.restore();
              return cx.getImageData(0, 0, sz, sz);
            };
            const jetImg = drawPlane(false);
            if (jetImg) {
              map.addImage(
                "aircraft-jet",
                { width: sz, height: sz, data: new Uint8Array(jetImg.data.buffer) },
                { pixelRatio: 2 },
              );
            }
            const shImg = drawPlane(true);
            if (shImg) {
              map.addImage(
                "aircraft-shadow",
                { width: sz, height: sz, data: new Uint8Array(shImg.data.buffer) },
                { pixelRatio: 2 },
              );
            }
          }

          // 실시간 해·달 방향광으로 첫 프레임부터 3D 건물 벽면·지붕 명암 동기화
          const initMoodId = resolveLightingMood(latestRef.current.lightingMood);
          const initCelestial = resolveCelestialScene(
            initMoodId,
            latestRef.current.lightingMood === "auto",
            new Date(),
            latestRef.current.weatherNow,
          );
          celestialSceneRef.current = initCelestial;
          map.setLight({
            anchor: "map",
            color: initCelestial.lightColor,
            intensity: initCelestial.lightIntensity,
            position: initCelestial.lightPosition,
          });

          // ── 공용 GeoJSON 소스 등록 ──
          map.addSource("uiwang-overture-buildings-src", {
            type: "geojson",
            data: emptyFC(),
            maxzoom: 16,
            tolerance: 0.45,
          });
          map.addSource("uiwang-solar-shadows-src", {
            type: "geojson",
            data: emptyFC(),
            maxzoom: 16,
            tolerance: 0.55,
          });
          map.addSource("uiwang-overture-roofs-src", {
            type: "geojson",
            data: emptyFC(),
            maxzoom: 16,
            tolerance: 0.5,
          });
          map.addSource("uiwang-urban-trees-src", {
            type: "geojson",
            data: emptyFC(),
            maxzoom: 16,
            tolerance: 0.4,
          });
          map.addSource("uiwang-mask-src", { type: "geojson", data: buildMaskGeoJSON() });
          map.addSource("uiwang-border-src", { type: "geojson", data: buildCityBorderGeoJSON() });
          map.addSource("dong-polys-src", { type: "geojson", data: emptyFC() });
          map.addSource("dong-labels-src", { type: "geojson", data: emptyFC() });
          map.addSource("picked-building-src", { type: "geojson", data: emptyFC() });
          map.addSource("hover-building-src", { type: "geojson", data: emptyFC() });
          map.addSource("traffic-src", { type: "geojson", data: emptyFC() });
          map.addSource("tracked-route-src", { type: "geojson", data: emptyFC() });
          map.addSource("line1-track-src", { type: "geojson", data: buildLine1TrackGeoJSON() });
          map.addSource("line1-stations-src", { type: "geojson", data: buildLine1StationsGeoJSON() });
          map.addSource("future-rail-lines-src", {
            type: "geojson",
            data: buildFutureRailLinesGeoJSON(latestRef.current.selectedFutureRailLineId),
          });
          map.addSource("future-rail-stations-src", {
            type: "geojson",
            data: buildFutureRailStationsGeoJSON(latestRef.current.selectedFutureRailStationId),
          });
          map.addSource("trails-lines-src", {
            type: "geojson",
            data: buildTrailsLinesGeoJSON(latestRef.current.selectedTrailId),
          });
          map.addSource("trails-anchors-src", {
            type: "geojson",
            data: buildTrailAnchorsGeoJSON(latestRef.current.selectedTrailId),
          });
          map.addSource("dev-zones-polys-src", {
            type: "geojson",
            data: buildDevZonesPolygonsGeoJSON(latestRef.current.selectedDevZoneId),
          });
          map.addSource("dev-zones-anchors-src", {
            type: "geojson",
            data: buildDevZonesAnchorsGeoJSON(latestRef.current.selectedDevZoneId),
          });
          const initFlood = getUnderpassFloodStatus(latestRef.current.weatherNow).level;
          const initPortals = buildUnderpassPortals3DGeoJSON(
            latestRef.current.selectedUnderpassId,
            Boolean(latestRef.current.activeLayers.underpasses),
          );
          map.addSource("underpasses-lines-src", {
            type: "geojson",
            data: buildUnderpassLinesGeoJSON(latestRef.current.selectedUnderpassId, initFlood),
          });
          map.addSource("underpasses-portals-3d-src", {
            type: "geojson",
            data: initPortals.structures,
          });
          map.addSource("underpasses-throats-src", {
            type: "geojson",
            data: initPortals.throats,
          });
          map.addSource("underpasses-anchors-src", {
            type: "geojson",
            data: buildUnderpassAnchorsGeoJSON(latestRef.current.selectedUnderpassId, initFlood),
          });
          map.addSource("bus-routes-src", { type: "geojson", data: emptyFC() });
          map.addSource("vehicles-shadow-src", { type: "geojson", data: emptyFC() });
          map.addSource("vehicles-3d-src", { type: "geojson", data: emptyFC() });
          map.addSource("vehicles-labels-src", { type: "geojson", data: emptyFC() });
          map.addSource("aircraft-trail-src", { type: "geojson", data: emptyFC() });
          map.addSource("aircraft-shadow-src", { type: "geojson", data: emptyFC() });
          map.addSource("aircraft-icon-src", { type: "geojson", data: emptyFC() });
          map.addSource("data-pillars-3d-src", { type: "geojson", data: emptyFC() });
          map.addSource("stops-src", { type: "geojson", data: emptyFC() });
          map.addSource("incidents-src", { type: "geojson", data: emptyFC() });
          map.addSource("cctv-src", { type: "geojson", data: emptyFC() });
          map.addSource("medical-open-src", { type: "geojson", data: emptyFC() });
          map.addSource("shelters-src", { type: "geojson", data: emptyFC() });
          map.addSource("libraries-src", { type: "geojson", data: emptyFC() });
          map.addSource("places-src", { type: "geojson", data: emptyFC() });
          // 선택한 장소는 겹침 판정과 상관없이 늘 보이게 따로 둔다
          map.addSource("places-selected-src", { type: "geojson", data: emptyFC() });

          // 밀집 레이어(전기차 충전소·제조업 공장·의왕사랑상품권)는 WebGL 클러스터로 60fps 유지
          map.addSource("ev-src", {
            type: "geojson",
            data: emptyFC(),
            cluster: true,
            clusterMaxZoom: 14,
            clusterRadius: 38,
          });
          map.addSource("factories-src", {
            type: "geojson",
            data: emptyFC(),
            cluster: true,
            clusterMaxZoom: 14,
            clusterRadius: 42,
          });
          map.addSource("currency-src", {
            type: "geojson",
            data: emptyFC(),
            cluster: true,
            clusterMaxZoom: 15,
            clusterRadius: 42,
          });

          const beforeBuildings = map.getLayer("uiwang-buildings-3d")
            ? "uiwang-buildings-3d"
            : undefined;

          // ── 시간대 분위기 지면 베일 (노을·야경 시 지면을 자연스럽게 어둡혀 3D 건물·데이터 레이어 강조) ──
          map.addSource("uiwang-world-src", {
            type: "geojson",
            data: {
              type: "FeatureCollection",
              features: [
                {
                  type: "Feature",
                  properties: {},
                  geometry: {
                    type: "Polygon",
                    coordinates: [
                      [
                        [124, 34],
                        [131, 34],
                        [131, 40],
                        [124, 40],
                        [124, 34],
                      ],
                    ],
                  },
                },
              ],
            },
          });
          map.addLayer(
            {
              id: "uiwang-mood-veil",
              type: "fill",
              source: "uiwang-world-src",
              paint: {
                "fill-color": "#0b1324",
                "fill-opacity": 0,
              },
            },
            beforeBuildings,
          );

          // ── 시 경계 바깥 스포트라이트 음영 & 입체 부각 의왕시 외곽 경계 ──
          map.addLayer(
            {
              id: "uiwang-mask-fill",
              type: "fill",
              source: "uiwang-mask-src",
              paint: {
                "fill-color": "#0a182c",
                "fill-opacity": latestRef.current.dimOutside ? 0.58 : 0.46,
              },
            },
            beforeBuildings,
          );

          // ── 원경 안개: 인접 시 범위 밖을 단계적으로 덮어 지도 끝을 부드럽게 지운다 ──
          map.addSource("uiwang-far-fade-src", { type: "geojson", data: buildFarFadeGeoJSON() });
          map.addLayer(
            {
              id: "uiwang-far-fade",
              type: "fill",
              source: "uiwang-far-fade-src",
              paint: {
                "fill-color": "#e8edf3",
                "fill-opacity": ["get", "o"],
                "fill-antialias": false,
              },
            },
            beforeBuildings,
          );

          // 의왕시가 주변 시·군 위로 살짝 떠 보이게 하는 외곽 그림자 (은은하게)
          map.addLayer(
            {
              id: "uiwang-border-shadow",
              type: "line",
              source: "uiwang-border-src",
              layout: { "line-join": "round", "line-cap": "round" },
              paint: {
                "line-color": "#040c1a",
                "line-width": ["interpolate", ["linear"], ["zoom"], 10, 14, 14, 22, 17, 28],
                "line-blur": 14,
                "line-opacity": 0.3,
              },
            },
            beforeBuildings,
          );

          map.addLayer(
            {
              id: "uiwang-border-outer-glow",
              type: "line",
              source: "uiwang-border-src",
              layout: { "line-join": "round", "line-cap": "round" },
              paint: {
                "line-color": "#38bdf8",
                "line-width": ["interpolate", ["linear"], ["zoom"], 10, 6, 14, 10, 17, 14],
                "line-blur": 6,
                "line-opacity": 0.38,
              },
            },
            beforeBuildings,
          );
          map.addLayer(
            {
              id: "uiwang-border-line",
              type: "line",
              source: "uiwang-border-src",
              layout: { "line-join": "round", "line-cap": "round" },
              paint: {
                "line-color": "#0ea5e9",
                "line-width": ["interpolate", ["linear"], ["zoom"], 10, 1.6, 14, 2.4, 17, 3.2],
                "line-opacity": 0.95,
              },
            },
            beforeBuildings,
          );

          // ── 6개 행정동 경계 & 3D 프리즘 ──
          map.addLayer(
            {
              id: "dong-active-fill",
              type: "fill",
              source: "dong-polys-src",
              paint: {
                "fill-color": "#ff922b",
                "fill-opacity": ["case", ["get", "active"], 0.16, 0.0],
              },
            },
            beforeBuildings,
          );
          map.addLayer(
            {
              id: "dong-outline-casing",
              type: "line",
              source: "dong-polys-src",
              paint: {
                "line-color": "#ffffff",
                "line-width": ["case", ["get", "active"], 5.5, 3.2],
                "line-opacity": ["case", ["get", "active"], 0.9, 0.55],
              },
            },
            beforeBuildings,
          );
          map.addLayer(
            {
              id: "dong-outline",
              type: "line",
              source: "dong-polys-src",
              paint: {
                "line-color": ["case", ["get", "active"], "#d9480f", "#475569"],
                "line-width": ["case", ["get", "active"], 3.2, 1.6],
                "line-dasharray": [4, 2.5],
                "line-opacity": ["case", ["get", "active"], 0.98, 0.58],
              },
            },
            beforeBuildings,
          );

          // 디지털 트윈 전용: 시 경계 안 바닥에 깔리는 100m 홀로그램 격자
          map.addSource("twin-ground-grid-src", { type: "geojson", data: buildHoloGridGeoJSON() });
          map.addLayer(
            {
              id: "twin-ground-grid",
              type: "line",
              source: "twin-ground-grid-src",
              layout: { visibility: "none" },
              paint: {
                "line-color": "#38bdf8",
                "line-width": ["case", ["==", ["get", "major"], 1], 1, 0.6],
                "line-opacity": [
                  "interpolate",
                  ["linear"],
                  ["zoom"],
                  11.5,
                  ["case", ["==", ["get", "major"], 1], 0.16, 0],
                  13.5,
                  ["case", ["==", ["get", "major"], 1], 0.24, 0.05],
                  15.5,
                  ["case", ["==", ["get", "major"], 1], 0.3, 0.14],
                ],
              },
            },
            beforeBuildings,
          );

          // ── 의왕시 전역 Overture 3D 건축물 실시간 태양 투사 그림자(반음영·코어·접지) · 풋프린트 · 윤곽선 ──
          const initBldVis = latestRef.current.activeLayers.buildings ? "visible" : "none";
          map.addLayer(
            {
              id: "uiwang-solar-shadow-penumbra",
              type: "line",
              source: "uiwang-solar-shadows-src",
              minzoom: 12.2,
              layout: {
                visibility: initBldVis,
                "line-join": "round",
                "line-cap": "round",
              },
              paint: {
                "line-color": initCelestial.shadowColor,
                "line-width": initCelestial.penumbraWidth,
                "line-blur": initCelestial.penumbraBlur,
                "line-opacity": [
                  "interpolate",
                  ["linear"],
                  ["zoom"],
                  12.2,
                  0,
                  13.6,
                  initCelestial.penumbraOpacity,
                ],
              },
            },
            beforeBuildings,
          );
          map.addLayer(
            {
              id: "uiwang-solar-shadow-fill",
              type: "fill",
              source: "uiwang-solar-shadows-src",
              minzoom: 11.4,
              layout: { visibility: initBldVis },
              paint: {
                "fill-color": initCelestial.shadowColor,
                "fill-antialias": false,
                "fill-opacity": [
                  "interpolate",
                  ["linear"],
                  ["zoom"],
                  11.4,
                  0,
                  12.8,
                  initCelestial.castShadowOpacity,
                ],
              },
            },
            beforeBuildings,
          );
          map.addLayer(
            {
              id: "uiwang-overture-contact-shadow",
              type: "fill",
              source: "uiwang-overture-buildings-src",
              minzoom: 12.2,
              layout: { visibility: initBldVis },
              paint: {
                "fill-color": initCelestial.shadowColor,
                "fill-opacity": [
                  "interpolate",
                  ["linear"],
                  ["zoom"],
                  12.2,
                  0,
                  13.6,
                  initCelestial.contactShadowOpacity,
                ],
                "fill-translate": initCelestial.contactShadowTranslate,
                "fill-translate-anchor": "map",
              },
            },
            beforeBuildings,
          );
          map.addLayer(
            {
              id: "uiwang-overture-footprint",
              type: "fill",
              source: "uiwang-overture-buildings-src",
              minzoom: 11.4,
              layout: { visibility: initBldVis },
              paint: {
                "fill-color": "#eae4da",
                "fill-opacity": ["interpolate", ["linear"], ["zoom"], 11.4, 0.72, 12.6, 1],
              },
            },
            beforeBuildings,
          );
          map.addLayer(
            {
              id: "uiwang-overture-outline",
              type: "line",
              source: "uiwang-overture-buildings-src",
              minzoom: 13.4,
              layout: { visibility: initBldVis },
              paint: {
                "line-color": "rgba(51, 65, 85, 0.44)",
                "line-width": ["interpolate", ["linear"], ["zoom"], 13.4, 0.6, 16.5, 1.3],
              },
            },
            beforeBuildings,
          );
          // 디지털 트윈 전용: 건물 바닥 윤곽 주위의 시안 발광 (평소엔 꺼 둔다)
          map.addLayer(
            {
              id: "uiwang-twin-edge-glow",
              type: "line",
              source: "uiwang-overture-buildings-src",
              minzoom: 13,
              layout: { visibility: "none", "line-join": "round" },
              paint: {
                "line-color": "#22d3ee",
                "line-width": ["interpolate", ["linear"], ["zoom"], 13, 1.5, 16.5, 5],
                "line-blur": ["interpolate", ["linear"], ["zoom"], 13, 1.2, 16.5, 4],
                "line-opacity": 0.42,
              },
            },
            beforeBuildings,
          );

          // ── 도시 카토그래피 디테일 (호수 연안 수심선 · 간선/고속도로 중앙선 · 3D 수목 바닥 그림자) ──
          const uiwangUrbanPoly: GeoJSON.Feature<GeoJSON.Polygon> = {
            type: "Feature",
            properties: {},
            geometry: { type: "Polygon", coordinates: [ringToLngLat(UIWANG_BOUNDARY)] },
          };
          const inUiwangClip: ExpressionSpecification = ["within", uiwangUrbanPoly];
          map.addLayer(
            {
              id: "uiwang-water-shoreline",
              type: "line",
              source: "openmaptiles",
              "source-layer": "water",
              filter: inUiwangClip,
              minzoom: 11.4,
              paint: {
                "line-color":
                  initMoodId === "night" || initMoodId === "twin"
                    ? "rgba(56, 189, 248, 0.34)"
                    : initMoodId === "sunset"
                      ? "rgba(255, 224, 184, 0.52)"
                      : "rgba(226, 245, 255, 0.62)",
                "line-width": ["interpolate", ["linear"], ["zoom"], 11.4, 1.0, 14.5, 2.4, 17, 4.2],
                "line-blur": ["interpolate", ["linear"], ["zoom"], 11.4, 0.8, 15, 2.2],
              },
            },
            beforeBuildings,
          );
          map.addLayer(
            {
              id: "uiwang-highway-divider",
              type: "line",
              source: "openmaptiles",
              "source-layer": "transportation",
              minzoom: 13.4,
              filter: [
                "all",
                ["in", ["get", "class"], ["literal", ["motorway", "trunk", "primary"]]],
                inUiwangClip,
              ],
              layout: { "line-cap": "butt", "line-join": "round" },
              paint: {
                "line-color":
                  initMoodId === "night" || initMoodId === "twin"
                    ? "rgba(203, 213, 225, 0.22)"
                    : "rgba(255, 255, 255, 0.68)",
                "line-width": ["interpolate", ["linear"], ["zoom"], 13.4, 0.7, 15.5, 1.15, 17.5, 1.7],
                "line-dasharray": [5, 6],
              },
            },
            beforeBuildings,
          );
          map.addLayer(
            {
              id: "uiwang-urban-trees-shadow",
              type: "fill",
              source: "uiwang-urban-trees-src",
              minzoom: 13.4,
              layout: {
                visibility:
                  latestRef.current.activeLayers.buildings && initSpec.id !== "low"
                    ? "visible"
                    : "none",
              },
              paint: {
                "fill-color": initCelestial.shadowColor,
                "fill-opacity": [
                  "interpolate",
                  ["linear"],
                  ["zoom"],
                  13.4,
                  0,
                  14.4,
                  Number((initCelestial.castShadowOpacity * 0.72).toFixed(3)),
                ],
                "fill-translate": initCelestial.vehicleShadowTranslate,
                "fill-translate-anchor": "map",
              },
            },
            beforeBuildings,
          );

          // ── 의왕시 전역 Overture 3D 건축물 본체 & 고층 옥탑 코어 (LoD 1.5, 의왕 시내는 항상 100% 불투명) ──
          map.addLayer({
            id: "uiwang-overture-buildings-3d",
            type: "fill-extrusion",
            source: "uiwang-overture-buildings-src",
            minzoom: initSpec.buildingMinZoom,
            layout: {
              visibility: initBldVis,
              "fill-extrusion-rounded-corner-distance": 0.45,
            },
            paint: {
              "fill-extrusion-color": buildArchitecturalColorExpr(
                resolveLightingMood(latestRef.current.lightingMood),
              ),
              "fill-extrusion-base": [
                "interpolate",
                ["linear"],
                ["zoom"],
                initSpec.buildingMinZoom,
                0,
                initSpec.buildingFadeZoom,
                ["coalesce", ["get", "mh"], 0],
              ],
              "fill-extrusion-height": [
                "interpolate",
                ["linear"],
                ["zoom"],
                initSpec.buildingMinZoom,
                0,
                initSpec.buildingFadeZoom,
                ["coalesce", ["get", "h"], 9],
              ],
              "fill-extrusion-opacity": 1,
              "fill-extrusion-vertical-gradient": true,
            },
          });
          // 옥상 덮개 — 지붕에 얹는 얇은 판. 둥근 모서리로 옥상 난간처럼 보이게 하고,
          // 창 있는 외벽(cityLights)과 지붕의 경계를 가린다. 외벽을 그릴 때만 보인다.
          map.addLayer({
            id: "uiwang-overture-roof-cap",
            type: "fill-extrusion",
            source: "uiwang-overture-buildings-src",
            minzoom: initSpec.buildingMinZoom,
            layout: {
              visibility: "none",
              "fill-extrusion-rounded-corner-distance": 0.45,
            },
            paint: {
              "fill-extrusion-color": NIGHT_ROOF_COLOR,
              "fill-extrusion-opacity": 1,
              "fill-extrusion-vertical-gradient": false,
            },
          });
          map.addLayer({
            id: "uiwang-overture-roofs-3d",
            type: "fill-extrusion",
            source: "uiwang-overture-roofs-src",
            minzoom: 13.8,
            layout: {
              visibility: initBldVis,
              "fill-extrusion-rounded-corner-distance": 0.4,
            },
            paint: {
              "fill-extrusion-color": buildRoofColorExpr(
                resolveLightingMood(latestRef.current.lightingMood),
              ),
              "fill-extrusion-base": ["coalesce", ["get", "base"], 22],
              "fill-extrusion-height": ["coalesce", ["get", "h"], 24.5],
              "fill-extrusion-opacity": 1,
              "fill-extrusion-vertical-gradient": true,
            },
          });
          // ── 의왕 공원 · 호수 수변 · 하천 3D 입체 수목(둥근 보태니컬 수관) ──
          map.addLayer({
            id: "uiwang-urban-trees-3d",
            type: "fill-extrusion",
            source: "uiwang-urban-trees-src",
            minzoom: 13.4,
            layout: {
              visibility:
                latestRef.current.activeLayers.buildings && initSpec.id !== "low"
                  ? "visible"
                  : "none",
              "fill-extrusion-rounded-corner-distance": 1.6,
            },
            paint: {
              "fill-extrusion-color": buildTreeCanopyColorExpr(initMoodId),
              "fill-extrusion-base": [
                "interpolate",
                ["linear"],
                ["zoom"],
                13.4,
                0,
                14.2,
                ["coalesce", ["get", "b"], 2.2],
              ],
              "fill-extrusion-height": [
                "interpolate",
                ["linear"],
                ["zoom"],
                13.4,
                0,
                14.2,
                ["coalesce", ["get", "h"], 8.5],
              ],
              "fill-extrusion-opacity": initMoodId === "twin" ? 0.78 : 0.94,
              "fill-extrusion-vertical-gradient": true,
            },
          });

          // ── 건물 모서리 발광 · 도로 차량 불빛 (3D 건물과 깊이를 공유하는 WebGL 레이어) ──
          const cityLights = new CityLightsLayer();
          cityLightsRef.current = cityLights;
          map.addLayer(cityLights);
          // GPU 컨텍스트를 잃으면 MapLibre 는 일반 레이어만 되살린다
          map.on("webglcontextrestored", () => {
            if (map && !map.getLayer(CITY_LIGHTS_LAYER_ID)) map.addLayer(cityLights);
          });

          // Overture 건축물 데이터 주입 및 의왕 경계 내부 openmaptiles 중복 건물 제거(Z-fighting 차단)
          let overtureFallbackActive = false;
          overturePromise.then((decoded) => {
            if (cancelled || !map) return;
            if (!decoded) {
              overtureFallbackActive = true;
              const tSrc = map.getSource("uiwang-urban-trees-src") as GeoJSONSource | undefined;
              tSrc?.setData(buildUrbanTreesGeoJSON(null));
              // Overture 데이터를 못 불러온 예외 상황에는 의왕 내부 건물이 비지 않도록 기본 OSM 건물을 불투명으로 복원
              if (map.getLayer("uiwang-buildings-3d")) {
                map.setFilter("uiwang-buildings-3d", [
                  "all",
                  ["!", ["has", "hide_3d"]],
                  NEIGHBOR_3D_FILTER,
                ]);
                map.setPaintProperty("uiwang-buildings-3d", "fill-extrusion-opacity", 1);
              }
              if (map.getLayer("uiwang-buildings-shadow")) {
                map.setFilter("uiwang-buildings-shadow", null);
              }
              if (map.getLayer("building")) {
                map.setFilter("building", null);
              }
              return;
            }
            const bSrc = map.getSource("uiwang-overture-buildings-src") as GeoJSONSource | undefined;
            const rSrc = map.getSource("uiwang-overture-roofs-src") as GeoJSONSource | undefined;
            const tSrc = map.getSource("uiwang-urban-trees-src") as GeoJSONSource | undefined;
            bSrc?.setData(decoded.buildings);
            rSrc?.setData(decoded.roofs);
            tSrc?.setData(buildUrbanTreesGeoJSON(decoded.buildings));
            decodedBuildingsRef.current = decoded.buildings;
            cityLights.setBuildings(decoded.buildings);
            const curCelestial =
              celestialSceneRef.current ??
              resolveCelestialScene(
                resolveLightingMood(latestRef.current.lightingMood),
                latestRef.current.lightingMood === "auto",
                new Date(),
                latestRef.current.weatherNow,
              );
            syncSolarShadowGeometry(map, curCelestial, true);
            // 야경 — 멀리서도 보이는 건물 불빛 점 & 20층+ 타워 항공장애등
            setNightBuildingLights(map, decoded.buildings);

            const outsideClipFilter = ["!", ["within", decoded.clipPolygon]] as ExpressionSpecification;
            if (map.getLayer("uiwang-buildings-3d")) {
              map.setFilter("uiwang-buildings-3d", [
                "all",
                ["!", ["has", "hide_3d"]],
                NEIGHBOR_3D_FILTER,
                outsideClipFilter,
              ]);
            }
            if (map.getLayer("uiwang-buildings-shadow")) {
              map.setFilter("uiwang-buildings-shadow", outsideClipFilter);
            }
            if (map.getLayer("building")) {
              map.setFilter("building", outsideClipFilter);
            }
          });

          map.addLayer({
            id: "dong-3d-prism",
            type: "fill-extrusion",
            source: "dong-polys-src",
            layout: { visibility: "none" },
            paint: {
              "fill-extrusion-color": ["get", "color"],
              "fill-extrusion-height": ["get", "height"],
              "fill-extrusion-base": 0,
              "fill-extrusion-opacity": 0.44,
              "fill-extrusion-vertical-gradient": true,
            },
          });

          map.addLayer({
            id: "dong-3d-label",
            type: "symbol",
            source: "dong-labels-src",
            layout: {
              visibility: "none",
              "text-field": ["get", "label"],
              "text-size": 12.5,
              "text-font": ["Noto Sans Regular"],
              "text-anchor": "center",
              "text-allow-overlap": true,
            },
            paint: {
              "text-color": "#0f172a",
              "text-halo-color": "rgba(255,255,255,0.96)",
              "text-halo-width": 2.4,
            },
          });

          // ── 6개 행정동 상시 위치 라벨 (광역 줌에서 의왕 지명 직관 파악) ──
          map.addLayer({
            id: "dong-overview-labels",
            type: "symbol",
            source: "dong-labels-src",
            minzoom: 10.5,
            maxzoom: 14.3,
            layout: {
              visibility: latestRef.current.activeLayers.dong3d ? "none" : "visible",
              "text-field": ["get", "name"],
              "text-size": 12,
              "text-font": ["Noto Sans Regular"],
              "text-anchor": "center",
            },
            paint: {
              "text-color": "#1e3a5f",
              "text-halo-color": "rgba(248,251,255,0.94)",
              "text-halo-width": 2.2,
              "text-opacity": 0.9,
            },
          });

          // ── 호버·클릭된 3D 건물 강조 하이라이트 (미래형 시안 발광) ──
          map.addLayer({
            id: "uiwang-building-hover",
            type: "fill-extrusion",
            source: "hover-building-src",
            paint: {
              "fill-extrusion-color": "#38bdf8",
              "fill-extrusion-base": ["coalesce", ["get", "minHeight"], 0],
              "fill-extrusion-height": ["coalesce", ["get", "height"], 11],
              "fill-extrusion-opacity": 0.44,
            },
          });
          map.addLayer({
            id: "uiwang-building-picked",
            type: "fill-extrusion",
            source: "picked-building-src",
            paint: {
              "fill-extrusion-color": "#0284c7",
              "fill-extrusion-base": ["coalesce", ["get", "minHeight"], 0],
              "fill-extrusion-height": ["coalesce", ["get", "height"], 12],
              "fill-extrusion-opacity": 0.86,
            },
          });

          // ── 실시간 도로 정체·소통 래스터 타일 (경기도교통정보센터 GITS) ──
          // 3D 건물(uiwang-buildings-3d) 아래에 삽입해 정체선이 도로 위에 선명하게 깔리면서도 건물을 가리지 않는다
          // 야경 가로등·도시 광채 — 교통 소통선보다 아래, 건물보다 아래
          addNightLightLayers(map, NEIGHBOR_POLYGON, beforeBuildings);

          registerTrafficFadeProtocol();
          map.addSource("gits-traffic-raster", {
            type: "raster",
            // 관외로 갈수록 옅어지게 받자마자 알파를 깎는다 (lib/trafficTileFade)
            tiles: [`${TRAFFIC_FADE_PROTOCOL}://{z}/{x}/{y}`],
            tileSize: 256,
            minzoom: 11,
            maxzoom: 16,
            bounds: [126.9, 37.28, 127.08, 37.44],
          });
          const initTrafficVis = latestRef.current.activeLayers.traffic ? "visible" : "none";
          map.addLayer(
            {
              id: "gits-traffic-layer",
              type: "raster",
              source: "gits-traffic-raster",
              minzoom: 11,
              maxzoom: 19,
              layout: { visibility: initTrafficVis },
              paint: {
                "raster-opacity": 0.9,
                "raster-fade-duration": 150,
              },
            },
            beforeBuildings,
          );

          // ── 실시간 도로 소통 리본 (ITS 보강) ──
          map.addLayer(
            {
              id: "traffic-casing",
              type: "line",
              source: "traffic-src",
              layout: { "line-cap": "round", "line-join": "round" },
              paint: {
                "line-color": "#23201c",
                "line-width": [
                  "match",
                  ["get", "level"],
                  "congested",
                  9,
                  "slow",
                  7.5,
                  5.5,
                ],
                "line-opacity": [
                  "*",
                  ["coalesce", ["get", "fade"], 1],
                  ["match", ["get", "level"], "congested", 0.6, "slow", 0.45, 0.2],
                ],
              },
            },
            beforeBuildings,
          );
          map.addLayer(
            {
              id: "traffic-line",
              type: "line",
              source: "traffic-src",
              layout: { "line-cap": "round", "line-join": "round" },
              paint: {
                "line-color": [
                  "match",
                  ["get", "level"],
                  "congested",
                  LEVEL_COLOR.congested,
                  "slow",
                  LEVEL_COLOR.slow,
                  LEVEL_COLOR.smooth,
                ],
                "line-width": [
                  "match",
                  ["get", "level"],
                  "congested",
                  6.2,
                  "slow",
                  5,
                  3.6,
                ],
                "line-opacity": [
                  "*",
                  ["coalesce", ["get", "fade"], 1],
                  ["match", ["get", "level"], "congested", 0.92, "slow", 0.85, 0.52],
                ],
              },
            },
            beforeBuildings,
          );

          // 디지털 트윈 전용: 소통선 위를 흐르는 빛줄기 (대시 무늬를 돌려 움직임을 만든다)
          map.addLayer(
            {
              id: "traffic-flow",
              type: "line",
              source: "traffic-src",
              layout: { visibility: "none", "line-cap": "butt", "line-join": "round" },
              paint: {
                "line-color": [
                  "match",
                  ["get", "level"],
                  "congested",
                  "#fecaca",
                  "slow",
                  "#fef3c7",
                  "#e0f7ff",
                ],
                "line-width": ["interpolate", ["linear"], ["zoom"], 11, 1.2, 15, 2.6, 18, 4],
                "line-blur": 0.8,
                "line-opacity": ["*", ["coalesce", ["get", "fade"], 1], 0.95],
                "line-dasharray": FLOW_DASH_FRAMES[0],
              },
            },
            beforeBuildings,
          );

          // 디지털 트윈 전용: 인접 시 범위 간선도로망 위를 흐르는 시안 빛줄기.
          // 실시간 소통 데이터가 비어 있어도 도시가 살아 움직이는 느낌을 준다.
          map.addLayer(
            {
              id: "twin-road-flow",
              type: "line",
              source: "openmaptiles",
              "source-layer": "transportation",
              minzoom: 11,
              filter: [
                "all",
                ["match", ["get", "class"], ["motorway", "trunk", "primary", "secondary"], true, false],
                ["within", NEIGHBOR_POLYGON],
              ],
              layout: { visibility: "none", "line-cap": "butt", "line-join": "round" },
              paint: {
                "line-color": "#67e8f9",
                "line-width": ["interpolate", ["linear"], ["zoom"], 11, 0.8, 14, 1.6, 17, 2.8],
                "line-blur": 0.6,
                "line-opacity": 0.7,
                "line-dasharray": FLOW_DASH_FRAMES[0],
              },
            },
            beforeBuildings,
          );

          // ── 추적 중인 버스 노선 경로선 ──
          map.addLayer(
            {
              id: "tracked-route-casing",
              type: "line",
              source: "tracked-route-src",
              layout: { "line-cap": "round", "line-join": "round" },
              paint: { "line-color": "#ffffff", "line-width": 8.5, "line-opacity": 0.9 },
            },
            beforeBuildings,
          );
          map.addLayer(
            {
              id: "tracked-route-line",
              type: "line",
              source: "tracked-route-src",
              layout: { "line-cap": "round", "line-join": "round" },
              paint: { "line-color": "#1c7ed6", "line-width": 4.8, "line-opacity": 0.95 },
            },
            beforeBuildings,
          );

          // ── 수도권 1호선(경부선) 실측 선로 및 실시간 운행 버스 노선 ──
          const initTransitVis = latestRef.current.activeLayers.transit ? "visible" : "none";
          map.addLayer(
            {
              id: "line1-track-casing",
              type: "line",
              source: "line1-track-src",
              layout: {
                visibility: initTransitVis,
                "line-cap": "round",
                "line-join": "round",
              },
              paint: {
                "line-color": "#ffffff",
                "line-width": ["interpolate", ["linear"], ["zoom"], 11, 5.5, 16, 11],
                "line-opacity": 0.85,
              },
            },
            beforeBuildings,
          );
          map.addLayer(
            {
              id: "line1-track-line",
              type: "line",
              source: "line1-track-src",
              layout: {
                visibility: initTransitVis,
                "line-cap": "round",
                "line-join": "round",
              },
              paint: {
                "line-color": "#0052a4",
                "line-width": ["interpolate", ["linear"], ["zoom"], 11, 3.2, 16, 6.8],
                "line-opacity": 0.92,
              },
            },
            beforeBuildings,
          );

          // ── 의왕 4대 산 · 2대 호수 3D 등산·산책로 (지형 밀착 라인) ──
          const initTrailsVis = latestRef.current.activeLayers.trails ? "visible" : "none";
          map.addLayer(
            {
              id: "trails-casing",
              type: "line",
              source: "trails-lines-src",
              layout: {
                visibility: initTrailsVis,
                "line-cap": "round",
                "line-join": "round",
              },
              paint: {
                "line-color": ["case", ["==", ["get", "selected"], 1], "#ffffff", "rgba(255,255,255,0.88)"],
                "line-width": [
                  "interpolate",
                  ["linear"],
                  ["zoom"],
                  11,
                  ["case", ["==", ["get", "selected"], 1], 6.4, 4.4],
                  16,
                  ["case", ["==", ["get", "selected"], 1], 10.5, 7.6],
                ],
                "line-opacity": ["case", ["==", ["get", "selected"], 1], 0.95, 0.72],
              },
            },
            beforeBuildings,
          );
          map.addLayer(
            {
              id: "trails-line",
              type: "line",
              source: "trails-lines-src",
              layout: {
                visibility: initTrailsVis,
                "line-cap": "round",
                "line-join": "round",
              },
              paint: {
                "line-color": ["get", "color"],
                "line-width": [
                  "interpolate",
                  ["linear"],
                  ["zoom"],
                  11,
                  ["case", ["==", ["get", "selected"], 1], 4.2, 2.6],
                  16,
                  ["case", ["==", ["get", "selected"], 1], 7.0, 4.8],
                ],
                "line-opacity": ["case", ["==", ["get", "selected"], 1], 1.0, 0.88],
              },
            },
            beforeBuildings,
          );

          // ── 의왕 미래 광역철도망 (GTX-C · 동탄인덕원선 · 월곶~판교선) ──
          const initFutureRailVis = latestRef.current.activeLayers.futureRail ? "visible" : "none";
          map.addLayer(
            {
              id: "future-rail-glow",
              type: "line",
              source: "future-rail-lines-src",
              layout: {
                visibility: initFutureRailVis,
                "line-cap": "round",
                "line-join": "round",
              },
              paint: {
                "line-color": ["get", "glowColor"],
                "line-width": [
                  "interpolate",
                  ["linear"],
                  ["zoom"],
                  11,
                  ["case", ["==", ["get", "selected"], 1], 12, 8],
                  16,
                  ["case", ["==", ["get", "selected"], 1], 20, 14],
                ],
                "line-blur": 4,
                "line-opacity": ["case", ["==", ["get", "selected"], 1], 0.56, 0.24],
              },
            },
            beforeBuildings,
          );
          map.addLayer(
            {
              id: "future-rail-casing",
              type: "line",
              source: "future-rail-lines-src",
              layout: {
                visibility: initFutureRailVis,
                "line-cap": "round",
                "line-join": "round",
              },
              paint: {
                "line-color": "#ffffff",
                "line-width": [
                  "interpolate",
                  ["linear"],
                  ["zoom"],
                  11,
                  ["case", ["==", ["get", "selected"], 1], 6.4, 4.8],
                  16,
                  ["case", ["==", ["get", "selected"], 1], 11.2, 8.6],
                ],
                "line-opacity": 0.86,
              },
            },
            beforeBuildings,
          );
          map.addLayer(
            {
              id: "future-rail-line",
              type: "line",
              source: "future-rail-lines-src",
              layout: {
                visibility: initFutureRailVis,
                "line-cap": "butt",
                "line-join": "round",
              },
              paint: {
                "line-color": ["get", "color"],
                "line-width": [
                  "interpolate",
                  ["linear"],
                  ["zoom"],
                  11,
                  ["case", ["==", ["get", "selected"], 1], 4.2, 3.0],
                  16,
                  ["case", ["==", ["get", "selected"], 1], 7.4, 5.4],
                ],
                "line-dasharray": [2.2, 1.15],
                "line-opacity": 0.96,
              },
            },
            beforeBuildings,
          );

          // ── 의왕시 지역 개발지구 구역 폴리곤 · 발광 경계선 ──
          const initDevZonesVis = latestRef.current.activeLayers.devZones ? "visible" : "none";
          map.addLayer(
            {
              id: "dev-zones-fill",
              type: "fill",
              source: "dev-zones-polys-src",
              layout: { visibility: initDevZonesVis },
              paint: {
                "fill-color": ["get", "color"],
                "fill-opacity": ["case", ["==", ["get", "selected"], 1], 0.34, 0.2],
              },
            },
            beforeBuildings,
          );
          map.addLayer(
            {
              id: "dev-zones-glow",
              type: "line",
              source: "dev-zones-polys-src",
              layout: {
                visibility: initDevZonesVis,
                "line-cap": "round",
                "line-join": "round",
              },
              paint: {
                "line-color": ["get", "color"],
                "line-width": ["case", ["==", ["get", "selected"], 1], 11, 7],
                "line-blur": 4,
                "line-opacity": ["case", ["==", ["get", "selected"], 1], 0.55, 0.26],
              },
            },
            beforeBuildings,
          );
          map.addLayer(
            {
              id: "dev-zones-outline",
              type: "line",
              source: "dev-zones-polys-src",
              layout: {
                visibility: initDevZonesVis,
                "line-cap": "round",
                "line-join": "round",
              },
              paint: {
                "line-color": ["get", "color"],
                "line-width": [
                  "interpolate",
                  ["linear"],
                  ["zoom"],
                  11,
                  ["case", ["==", ["get", "selected"], 1], 3.4, 2.2],
                  16,
                  ["case", ["==", ["get", "selected"], 1], 5.2, 3.4],
                ],
                "line-dasharray": [2.6, 1.2],
                "line-opacity": 0.96,
              },
            },
            beforeBuildings,
          );

          // ── 의왕 지하차도 · 도로 터널 · 보행 지하보도 입구 음영 및 X-Ray 발광 관로 ──
          const initUnderpassVis = latestRef.current.activeLayers.underpasses ? "visible" : "none";
          map.addLayer(
            {
              id: "underpasses-throats",
              type: "fill",
              source: "underpasses-throats-src",
              minzoom: latestRef.current.activeLayers.underpasses ? 11.4 : 13.4,
              paint: {
                "fill-color": ["get", "color"],
                "fill-opacity": latestRef.current.activeLayers.underpasses ? 0.42 : 0.34,
              },
            },
            beforeBuildings,
          );
          map.addLayer(
            {
              id: "underpasses-glow",
              type: "line",
              source: "underpasses-lines-src",
              layout: {
                visibility: initUnderpassVis,
                "line-cap": "round",
                "line-join": "round",
              },
              paint: {
                "line-color": ["get", "glowColor"],
                "line-width": [
                  "interpolate",
                  ["linear"],
                  ["zoom"],
                  11,
                  ["case", ["==", ["get", "selected"], 1], 14, 9.5],
                  16,
                  ["case", ["==", ["get", "selected"], 1], 24, 17],
                ],
                "line-blur": 4.5,
                "line-opacity": ["case", ["==", ["get", "selected"], 1], 0.72, 0.4],
              },
            },
            beforeBuildings,
          );
          map.addLayer(
            {
              id: "underpasses-casing",
              type: "line",
              source: "underpasses-lines-src",
              layout: {
                visibility: initUnderpassVis,
                "line-cap": "round",
                "line-join": "round",
              },
              paint: {
                "line-color": "#082f49",
                "line-width": [
                  "interpolate",
                  ["linear"],
                  ["zoom"],
                  11,
                  ["case", ["==", ["get", "selected"], 1], 7.8, 5.8],
                  16,
                  ["case", ["==", ["get", "selected"], 1], 13.5, 10.5],
                ],
                "line-opacity": 0.92,
              },
            },
            beforeBuildings,
          );
          map.addLayer(
            {
              id: "underpasses-line",
              type: "line",
              source: "underpasses-lines-src",
              layout: {
                visibility: initUnderpassVis,
                "line-cap": "butt",
                "line-join": "round",
              },
              paint: {
                "line-color": ["get", "color"],
                "line-width": [
                  "interpolate",
                  ["linear"],
                  ["zoom"],
                  11,
                  ["case", ["==", ["get", "selected"], 1], 4.8, 3.6],
                  16,
                  ["case", ["==", ["get", "selected"], 1], 8.5, 6.4],
                ],
                "line-dasharray": [2.4, 1.0],
                "line-opacity": 0.98,
              },
            },
            beforeBuildings,
          );
          map.addLayer(
            {
              id: "bus-routes-line",
              type: "line",
              source: "bus-routes-src",
              layout: {
                visibility: initTransitVis,
                "line-cap": "round",
                "line-join": "round",
              },
              paint: {
                "line-color": "#1c7ed6",
                "line-width": ["interpolate", ["linear"], ["zoom"], 12, 1.8, 16, 3.4],
                "line-opacity": 0.34,
              },
            },
            beforeBuildings,
          );
          map.addLayer(
            {
              id: "vehicles-shadow",
              type: "fill",
              source: "vehicles-shadow-src",
              paint: {
                "fill-color": initCelestial.shadowColor,
                "fill-opacity": initCelestial.vehicleShadowOpacity,
                "fill-translate": initCelestial.vehicleShadowTranslate,
                "fill-translate-anchor": "map",
              },
            },
            beforeBuildings,
          );

          // ── 제조업·공장 GPU 클러스터 ──
          map.addLayer({
            id: "factories-clusters",
            type: "circle",
            source: "factories-src",
            filter: ["has", "point_count"],
            paint: {
              "circle-color": [
                "step",
                ["get", "point_count"],
                "#fb923c",
                15,
                "#ea580c",
                50,
                "#c2410c",
              ],
              "circle-radius": ["step", ["get", "point_count"], 15, 15, 19, 50, 24],
              "circle-stroke-width": 2,
              "circle-stroke-color": "#23201c",
              "circle-opacity": 0.9,
            },
          });
          map.addLayer({
            id: "factories-cluster-count",
            type: "symbol",
            source: "factories-src",
            filter: ["has", "point_count"],
            layout: {
              "text-field": ["concat", "공장 ", ["get", "point_count_abbreviated"]],
              "text-size": 10.5,
              "text-font": ["Noto Sans Regular"],
            },
            paint: { "text-color": "#ffffff" },
          });
          map.addLayer({
            id: "factories-points",
            type: "circle",
            source: "factories-src",
            filter: ["!", ["has", "point_count"]],
            paint: {
              "circle-color": ["coalesce", ["get", "color"], "#ea580c"],
              "circle-radius": ["interpolate", ["linear"], ["zoom"], 12, 4.5, 16, 7.5],
              "circle-stroke-width": 1.6,
              "circle-stroke-color": "#ffffff",
            },
          });

          // ── 의왕사랑상품권 가맹점 GPU 클러스터 (동네 줌에서 자동 노출로 전경 시인성 확보) ──
          map.addLayer({
            id: "currency-clusters",
            type: "circle",
            source: "currency-src",
            minzoom: 13.7,
            filter: ["has", "point_count"],
            paint: {
              "circle-color": "#0d9488",
              "circle-radius": ["step", ["get", "point_count"], 12, 20, 15, 60, 18],
              "circle-stroke-width": 1.6,
              "circle-stroke-color": "#ffffff",
              "circle-opacity": 0.88,
            },
          });
          map.addLayer({
            id: "currency-cluster-count",
            type: "symbol",
            source: "currency-src",
            minzoom: 13.7,
            filter: ["has", "point_count"],
            layout: {
              "text-field": ["get", "point_count_abbreviated"],
              "text-size": 10,
              "text-font": ["Noto Sans Regular"],
            },
            paint: { "text-color": "#ffffff" },
          });
          map.addLayer({
            id: "currency-points",
            type: "circle",
            source: "currency-src",
            minzoom: 14.5,
            filter: ["!", ["has", "point_count"]],
            paint: {
              "circle-color": "#0d9488",
              "circle-radius": ["interpolate", ["linear"], ["zoom"], 14.5, 4.5, 16.5, 7],
              "circle-stroke-width": 1.5,
              "circle-stroke-color": "#ffffff",
            },
          });

          // ── 쉼터 & 도서관 ──
          map.addLayer({
            id: "shelters-points",
            type: "circle",
            source: "shelters-src",
            minzoom: 13.4,
            paint: {
              "circle-color": "#2563eb",
              "circle-radius": ["interpolate", ["linear"], ["zoom"], 13.4, 4.5, 16, 7.8],
              "circle-stroke-width": 1.8,
              "circle-stroke-color": "#ffffff",
            },
          });
          map.addLayer({
            id: "shelters-labels",
            type: "symbol",
            source: "shelters-src",
            minzoom: 14.5,
            layout: {
              "text-field": ["get", "name"],
              "text-size": 10.5,
              "text-offset": [0, 1.3],
              "text-anchor": "top",
              "text-allow-overlap": false,
              "text-font": ["Noto Sans Regular"],
            },
            paint: {
              "text-color": "#1e3a8a",
              "text-halo-color": "#ffffff",
              "text-halo-width": 1.8,
            },
          });

          map.addLayer({
            id: "libraries-points",
            type: "symbol",
            source: "libraries-src",
            layout: {
              "icon-image": "pin-LIB",
              "icon-size": ["interpolate", ["linear"], ["zoom"], 11.5, 0.85, 15.5, 1.15],
              "icon-allow-overlap": true,
              "icon-ignore-placement": true,
            },
          });
          map.addLayer({
            id: "libraries-labels",
            type: "symbol",
            source: "libraries-src",
            minzoom: 11.6,
            layout: {
              "text-field": ["get", "name"],
              "text-size": 11.5,
              "text-offset": [0, 1.35],
              "text-anchor": "top",
              "text-allow-overlap": false,
              "text-font": ["Noto Sans Regular"],
            },
            paint: {
              "text-color": "#1e3a8a",
              "text-halo-color": "rgba(255,255,255,0.96)",
              "text-halo-width": 2.1,
            },
          });

          // ── 전기차 충전소 GPU 클러스터 ──
          map.addLayer({
            id: "ev-clusters",
            type: "circle",
            source: "ev-src",
            minzoom: 12.2,
            filter: ["has", "point_count"],
            paint: {
              "circle-color": "#0891b2",
              "circle-radius": ["step", ["get", "point_count"], 12, 12, 15, 30, 18],
              "circle-stroke-width": 1.6,
              "circle-stroke-color": "#ffffff",
              "circle-opacity": 0.9,
            },
          });
          map.addLayer({
            id: "ev-cluster-count",
            type: "symbol",
            source: "ev-src",
            minzoom: 12.2,
            filter: ["has", "point_count"],
            layout: {
              "text-field": ["concat", "EV ", ["get", "point_count_abbreviated"]],
              "text-size": 10,
              "text-font": ["Noto Sans Regular"],
            },
            paint: { "text-color": "#ffffff" },
          });
          map.addLayer({
            id: "ev-points",
            type: "circle",
            source: "ev-src",
            minzoom: 13.5,
            filter: ["!", ["has", "point_count"]],
            paint: {
              "circle-color": [
                "case",
                [">", ["get", "available"], 0],
                "#16a34a",
                "#64748b",
              ],
              "circle-radius": ["interpolate", ["linear"], ["zoom"], 13.5, 7, 16, 9.5],
              "circle-stroke-width": 1.8,
              "circle-stroke-color": "#ffffff",
            },
          });
          map.addLayer({
            id: "ev-points-label",
            type: "symbol",
            source: "ev-src",
            minzoom: 13.5,
            filter: ["!", ["has", "point_count"]],
            layout: {
              "text-field": ["to-string", ["get", "available"]],
              "text-size": 10,
              "text-font": ["Noto Sans Regular"],
              "text-allow-overlap": true,
            },
            paint: { "text-color": "#ffffff" },
          });

          // ── 진료중 병원·약국 ──
          map.addLayer({
            id: "medical-open-points",
            type: "circle",
            source: "medical-open-src",
            paint: {
              "circle-color": [
                "match",
                ["get", "kind"],
                "pharmacy",
                "#16a34a",
                "#e03131",
              ],
              "circle-radius": ["interpolate", ["linear"], ["zoom"], 12, 5.5, 16, 8.8],
              "circle-stroke-width": 2,
              "circle-stroke-color": "#ffffff",
            },
          });
          map.addLayer({
            id: "medical-open-labels",
            type: "symbol",
            source: "medical-open-src",
            minzoom: 14.0,
            layout: {
              "text-field": ["get", "name"],
              "text-size": 10.5,
              "text-offset": [0, 1.3],
              "text-anchor": "top",
              "text-allow-overlap": false,
              "text-font": ["Noto Sans Regular"],
            },
            paint: {
              "text-color": "#23201c",
              "text-halo-color": "#ffffff",
              "text-halo-width": 1.8,
            },
          });

          // ── 의왕시 전체 버스 정류소 422곳 (줌 단계별 밀도 조절로 시내 전역 표시) ──
          map.addLayer({
            id: "stops-points",
            type: "symbol",
            source: "stops-src",
            // 멀리서는 정류소가 필요 없다 — 동네 줌부터 표지 아이콘으로 나타난다
            minzoom: 14,
            layout: {
              "icon-image": "stop-bus",
              "icon-size": ["interpolate", ["linear"], ["zoom"], 14, 0.74, 15.5, 0.92, 17, 1.08],
              // 길 양쪽 정류소처럼 겹치면 하나만 — 가까이 가면 둘 다 보인다
              "icon-allow-overlap": false,
              "icon-padding": 1,
            },
            paint: {
              "icon-opacity": ["interpolate", ["linear"], ["zoom"], 14, 0, 14.5, 1],
            },
          });
          map.addLayer({
            id: "stops-labels",
            type: "symbol",
            source: "stops-src",
            minzoom: 15.3,
            layout: {
              "text-field": ["get", "name"],
              "text-size": ["interpolate", ["linear"], ["zoom"], 15.3, 10, 17, 11.5],
              "text-offset": [0, 1.35],
              "text-anchor": "top",
              "text-padding": 3,
              "text-allow-overlap": false,
              "text-font": ["Noto Sans Regular"],
            },
            paint: {
              "text-color": "#0c4a6e",
              "text-halo-color": "#ffffff",
              "text-halo-width": 2.0,
            },
          });

          // ── 카테고리 장소 핀 (음식점·카페·병원·관공서·학교·마트: 3D 건물 위 고해상도 RGBA 심볼 핀) ──
          // 멀리서는 수백 개 핀이 지도를 덮는다. 장소는 하나도 빼지 않되 무게를 줌에 따라 나눈다.
          //   ~13.5  업종 색의 작은 점 — 밤 도시의 불빛처럼 상권의 밀도만 읽힌다
          //   13.5~  점에 얇은 흰 테
          //   13.2~  길잡이·생활 거점 핀 (겹치면 중요한 곳이 남는다)
          //   15~    나머지 핀과 이름. 자리가 없어 가려진 곳은 점으로 남는다
          map.addLayer({
            id: "places-dots",
            type: "circle",
            source: "places-src",
            paint: {
              "circle-color": ["get", "color"],
              "circle-radius": ["interpolate", ["linear"], ["zoom"], 11.5, 1.7, 13.5, 2.6, 15, 3.6],
              "circle-opacity": ["interpolate", ["linear"], ["zoom"], 11.5, 0.7, 13.5, 0.9],
              "circle-stroke-color": "#ffffff",
              "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 13, 0, 14.5, 1.2],
            },
          });
          map.addLayer({
            id: "places-points",
            type: "symbol",
            source: "places-src",
            minzoom: 15,
            filter: ["==", ["get", "rank"], 2],
            layout: {
              "icon-image": ["coalesce", ["get", "iconKey"], "pin-default"],
              "icon-size": ["interpolate", ["linear"], ["zoom"], 15, 0.92, 17, 1.18],
              "icon-padding": 1,
              ...PLACE_PIN_TEXT,
            },
            paint: PLACE_PIN_TEXT_PAINT,
          });
          // 위 레이어가 먼저 자리를 잡는다 — 길잡이 핀이 음식점·카페 핀에 가리지 않는다
          map.addLayer({
            id: "places-points-key",
            type: "symbol",
            source: "places-src",
            minzoom: 13.2,
            filter: ["<", ["get", "rank"], 2],
            layout: {
              "icon-image": ["coalesce", ["get", "iconKey"], "pin-default"],
              "icon-size": ["interpolate", ["linear"], ["zoom"], 13.2, 0.8, 15, 0.98, 17, 1.18],
              "icon-padding": 1,
              "symbol-sort-key": ["get", "rank"],
              ...PLACE_PIN_TEXT,
            },
            paint: PLACE_PIN_TEXT_PAINT,
          });
          map.addLayer({
            id: "places-selected",
            type: "symbol",
            source: "places-selected-src",
            layout: {
              "icon-image": "pin-selected",
              "icon-size": ["interpolate", ["linear"], ["zoom"], 11.5, 1.15, 14.5, 1.32, 17, 1.48],
              "icon-allow-overlap": true,
              "icon-ignore-placement": true,
              "text-field": ["get", "name"],
              "text-size": 12,
              "text-offset": [0, 1.4],
              "text-anchor": "top",
              "text-font": ["Noto Sans Regular"],
              "text-optional": true,
            },
            paint: {
              "text-color": "#0f172a",
              "text-halo-color": "rgba(255,255,255,0.96)",
              "text-halo-width": 2.1,
            },
          });

          // ── 고속도로 CCTV & 돌발 사고 ──
          map.addLayer({
            id: "cctv-points",
            type: "circle",
            source: "cctv-src",
            paint: {
              "circle-color": "#0f172a",
              // 고속도로를 따라 55곳이 줄지어 있어 멀리서는 점 사슬처럼 보인다 — 작고 옅게 두었다가 다가가면 커진다
              "circle-radius": ["interpolate", ["linear"], ["zoom"], 11, 2.2, 13, 3.2, 14.5, 7.5, 16, 10.5],
              "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 11, 0.8, 13, 1, 14.5, 2.2],
              "circle-stroke-color": "#38bdf8",
              "circle-opacity": ["interpolate", ["linear"], ["zoom"], 12, 0.55, 14, 1],
              "circle-stroke-opacity": ["interpolate", ["linear"], ["zoom"], 12, 0.55, 14, 1],
            },
          });
          map.addLayer({
            id: "cctv-labels",
            type: "symbol",
            source: "cctv-src",
            minzoom: 14.2,
            layout: {
              "text-field": ["concat", "CCTV · ", ["get", "name"]],
              "text-size": ["interpolate", ["linear"], ["zoom"], 13, 9.5, 16, 11],
              "text-font": ["Noto Sans Regular"],
              "text-offset": [0, 1.4],
              "text-anchor": "top",
              "text-allow-overlap": false,
            },
            paint: {
              "text-color": "#f8fafc",
              "text-halo-color": "#0f172a",
              "text-halo-width": 2.0,
            },
          });

          map.addLayer({
            id: "incidents-points",
            type: "circle",
            source: "incidents-src",
            paint: {
              "circle-color": "#dc2626",
              "circle-radius": 11,
              "circle-stroke-width": 2.5,
              "circle-stroke-color": "#fef08a",
            },
          });
          map.addLayer({
            id: "incidents-labels",
            type: "symbol",
            source: "incidents-src",
            layout: {
              "text-field": "!",
              "text-size": 13,
              "text-font": ["Noto Sans Regular"],
              "text-allow-overlap": true,
            },
            paint: { "text-color": "#ffffff" },
          });

          // ── 수도권 1호선 역 노드 (군포·당정·의왕·성균관대) ──
          map.addLayer({
            id: "line1-stations-dots",
            type: "circle",
            source: "line1-stations-src",
            layout: { visibility: initTransitVis },
            paint: {
              "circle-color": "#ffffff",
              "circle-radius": ["case", ["get", "isUiwang"], 7.5, 5],
              "circle-stroke-width": ["case", ["get", "isUiwang"], 3.5, 2.5],
              "circle-stroke-color": "#0052a4",
            },
          });
          map.addLayer({
            id: "line1-stations-labels",
            type: "symbol",
            source: "line1-stations-src",
            layout: {
              visibility: initTransitVis,
              "text-field": ["get", "name"],
              "text-size": ["case", ["get", "isUiwang"], 12, 10.5],
              "text-offset": [0, 1.35],
              "text-anchor": "top",
              "text-font": ["Noto Sans Regular"],
            },
            paint: {
              "text-color": "#003974",
              "text-halo-color": "rgba(255,255,255,0.96)",
              "text-halo-width": 2.2,
            },
          });

          // ── 미래 철도망 정차역 노드 · 이름표 (GTX-C · 인동선 · 월판선) ──
          const darkInitMood =
            resolveLightingMood(latestRef.current.lightingMood) === "night" ||
            resolveLightingMood(latestRef.current.lightingMood) === "twin";
          const labelHaloInit = darkInitMood ? "rgba(15, 23, 42, 0.94)" : "rgba(255, 255, 255, 0.96)";
          map.addLayer({
            id: "future-rail-station-halo",
            type: "circle",
            source: "future-rail-stations-src",
            layout: { visibility: initFutureRailVis },
            paint: {
              "circle-color": ["get", "color"],
              "circle-radius": [
                "case",
                ["==", ["get", "selected"], 1],
                15,
                ["==", ["get", "inUiwang"], 1],
                11.5,
                8.5,
              ],
              "circle-opacity": ["case", ["==", ["get", "selected"], 1], 0.34, 0.2],
            },
          });
          map.addLayer({
            id: "future-rail-stations-dots",
            type: "circle",
            source: "future-rail-stations-src",
            layout: { visibility: initFutureRailVis },
            paint: {
              "circle-color": "#ffffff",
              "circle-radius": [
                "case",
                ["==", ["get", "selected"], 1],
                7.6,
                ["==", ["get", "inUiwang"], 1],
                6.2,
                4.8,
              ],
              "circle-stroke-width": [
                "case",
                ["==", ["get", "selected"], 1],
                3.6,
                ["==", ["get", "inUiwang"], 1],
                3.0,
                2.2,
              ],
              "circle-stroke-color": ["get", "color"],
            },
          });
          map.addLayer({
            id: "future-rail-stations-labels",
            type: "symbol",
            source: "future-rail-stations-src",
            layout: {
              visibility: initFutureRailVis,
              "text-field": ["get", "label"],
              "text-size": [
                "case",
                ["==", ["get", "selected"], 1],
                12.5,
                ["==", ["get", "inUiwang"], 1],
                11.2,
                10,
              ],
              "text-offset": [0, 1.3],
              "text-anchor": "top",
              "text-font": ["Noto Sans Regular"],
              "symbol-sort-key": ["case", ["==", ["get", "inUiwang"], 1], 1, 2],
            },
            paint: {
              "text-color": darkInitMood ? "#f8fafc" : ["get", "color"],
              "text-halo-color": labelHaloInit,
              "text-halo-width": 2.2,
            },
          });

          // ── 의왕 4대 산 · 2대 호수 등산·산책로 거점 마커 · 이름표 ──
          map.addLayer({
            id: "trails-anchors-halo",
            type: "circle",
            source: "trails-anchors-src",
            layout: { visibility: initTrailsVis },
            paint: {
              "circle-color": ["get", "color"],
              "circle-radius": ["case", ["==", ["get", "selected"], 1], 14, 10],
              "circle-opacity": ["case", ["==", ["get", "selected"], 1], 0.34, 0.2],
            },
          });
          map.addLayer({
            id: "trails-anchors-dots",
            type: "circle",
            source: "trails-anchors-src",
            layout: { visibility: initTrailsVis },
            paint: {
              "circle-color": ["get", "color"],
              "circle-radius": ["case", ["==", ["get", "selected"], 1], 6.8, 5.2],
              "circle-stroke-width": 2.2,
              "circle-stroke-color": "#ffffff",
            },
          });
          map.addLayer({
            id: "trails-anchors-labels",
            type: "symbol",
            source: "trails-anchors-src",
            layout: {
              visibility: initTrailsVis,
              "text-field": ["get", "name"],
              "text-size": ["case", ["==", ["get", "selected"], 1], 12.2, 10.8],
              "text-offset": [0, 1.2],
              "text-anchor": "top",
              "text-font": ["Noto Sans Regular"],
            },
            paint: {
              "text-color": darkInitMood ? "#ecfdf5" : "#065f46",
              "text-halo-color": labelHaloInit,
              "text-halo-width": 2.2,
            },
          });

          // ── 의왕시 지역 개발지구 중심 거점 마커 · 이름표 ──
          map.addLayer({
            id: "dev-zones-anchors-halo",
            type: "circle",
            source: "dev-zones-anchors-src",
            layout: { visibility: initDevZonesVis },
            paint: {
              "circle-color": ["get", "color"],
              "circle-radius": ["case", ["==", ["get", "selected"], 1], 15, 11],
              "circle-opacity": ["case", ["==", ["get", "selected"], 1], 0.36, 0.22],
            },
          });
          map.addLayer({
            id: "dev-zones-anchors-dots",
            type: "circle",
            source: "dev-zones-anchors-src",
            layout: { visibility: initDevZonesVis },
            paint: {
              "circle-color": ["get", "color"],
              "circle-radius": ["case", ["==", ["get", "selected"], 1], 7.2, 5.6],
              "circle-stroke-width": 2.4,
              "circle-stroke-color": "#ffffff",
            },
          });
          map.addLayer({
            id: "dev-zones-anchors-labels",
            type: "symbol",
            source: "dev-zones-anchors-src",
            layout: {
              visibility: initDevZonesVis,
              "text-field": ["get", "name"],
              "text-size": ["case", ["==", ["get", "selected"], 1], 12.6, 11.4],
              "text-offset": [0, 1.25],
              "text-anchor": "top",
              "text-font": ["Noto Sans Regular"],
              "text-allow-overlap": true,
              "text-ignore-placement": true,
            },
            paint: {
              "text-color": darkInitMood ? "#fdf2f8" : ["get", "color"],
              "text-halo-color": labelHaloInit,
              "text-halo-width": 2.4,
            },
          });

          // ── 지하차도 · 도로 터널 · 보행 지하보도 3D 입·출구 포털 및 X-Ray 라벨 ──
          map.addLayer({
            id: "underpasses-portals-3d",
            type: "fill-extrusion",
            source: "underpasses-portals-3d-src",
            minzoom: latestRef.current.activeLayers.underpasses ? 11.4 : 13.4,
            paint: {
              "fill-extrusion-color": ["get", "color"],
              "fill-extrusion-base": ["get", "base"],
              "fill-extrusion-height": ["get", "height"],
              "fill-extrusion-vertical-gradient": true,
              "fill-extrusion-opacity": latestRef.current.activeLayers.underpasses ? 0.96 : 0.9,
            },
          });
          map.addLayer({
            id: "underpasses-anchors-halo",
            type: "circle",
            source: "underpasses-anchors-src",
            layout: { visibility: initUnderpassVis },
            paint: {
              "circle-color": ["get", "color"],
              "circle-radius": ["case", ["==", ["get", "selected"], 1], 19, 13],
              "circle-blur": 0.65,
              "circle-opacity": ["case", ["==", ["get", "selected"], 1], 0.56, 0.3],
            },
          });
          map.addLayer({
            id: "underpasses-anchors-dots",
            type: "circle",
            source: "underpasses-anchors-src",
            layout: { visibility: initUnderpassVis },
            paint: {
              "circle-color": ["get", "color"],
              "circle-radius": ["case", ["==", ["get", "selected"], 1], 8.2, 6.2],
              "circle-stroke-width": 2.4,
              "circle-stroke-color": "#082f49",
            },
          });
          map.addLayer({
            id: "underpasses-anchors-labels",
            type: "symbol",
            source: "underpasses-anchors-src",
            layout: {
              visibility: initUnderpassVis,
              "text-field": ["get", "name"],
              "text-size": ["case", ["==", ["get", "selected"], 1], 12.6, 11.2],
              "text-offset": [0, 1.2],
              "text-anchor": "top",
              "text-font": ["Noto Sans Regular"],
              "text-allow-overlap": false,
              "text-padding": 3,
            },
            paint: {
              "text-color": "#ecfeff",
              "text-halo-color": "rgba(8, 20, 38, 0.96)",
              "text-halo-width": 2.4,
            },
          });

          // ── 공공데이터 3D 입체 기둥·비콘 (충전 타워 · 의료 비콘 · 도서관/쉼터 타워) ──
          map.addLayer({
            id: "data-pillars-3d",
            type: "fill-extrusion",
            source: "data-pillars-3d-src",
            minzoom: 12.2,
            paint: {
              "fill-extrusion-color": ["get", "color"],
              "fill-extrusion-base": ["get", "base"],
              "fill-extrusion-height": ["get", "height"],
              "fill-extrusion-vertical-gradient": true,
              "fill-extrusion-opacity": 0.94,
            },
          });

          // ── 추적 중인 버스 노선 경로 진행 방향 화살표 ──
          map.addLayer({
            id: "tracked-route-arrows",
            type: "symbol",
            source: "tracked-route-src",
            layout: {
              "symbol-placement": "line",
              "symbol-spacing": 112,
              "icon-image": "route-dir-arrow",
              "icon-size": ["interpolate", ["linear"], ["zoom"], 11.5, 0.52, 15, 0.72],
              "icon-allow-overlap": true,
              "icon-ignore-placement": true,
              "icon-rotation-alignment": "map",
              "icon-pitch-alignment": "map",
            },
            paint: {
              "icon-opacity": 0.76,
            },
          });

          // ── 실시간 3D 입체 버스 · 6량 편성 1호선 전동차 (지상 / 지하 터널 통과 분리) ──
          map.addLayer({
            id: "vehicles-3d",
            type: "fill-extrusion",
            source: "vehicles-3d-src",
            filter: ["!=", ["get", "underground"], 1],
            paint: {
              "fill-extrusion-color": ["get", "color"],
              "fill-extrusion-base": ["get", "base"],
              "fill-extrusion-height": ["get", "height"],
              "fill-extrusion-vertical-gradient": true,
              "fill-extrusion-opacity": 0.98,
            },
          });
          map.addLayer({
            id: "vehicles-3d-underground",
            type: "fill-extrusion",
            source: "vehicles-3d-src",
            filter: ["==", ["get", "underground"], 1],
            paint: {
              "fill-extrusion-color": ["get", "color"],
              "fill-extrusion-base": ["get", "base"],
              "fill-extrusion-height": ["get", "height"],
              "fill-extrusion-vertical-gradient": true,
              "fill-extrusion-opacity": latestRef.current.activeLayers.underpasses ? 0.84 : 0.42,
            },
          });
          // 줌아웃하면 3D 버스는 몇 픽셀로 줄어 보이지 않는다 — 그 구간은 색 점으로 대신 보인다
          map.addLayer({
            id: "vehicles-dots",
            type: "circle",
            source: "vehicles-labels-src",
            maxzoom: 15.2,
            paint: {
              "circle-color": ["coalesce", ["get", "bg"], "#1c7ed6"],
              "circle-radius": ["interpolate", ["linear"], ["zoom"], 11.5, 4.8, 14, 5.6],
              "circle-stroke-width": 2,
              "circle-stroke-color": "#ffffff",
              "circle-opacity": ["interpolate", ["linear"], ["zoom"], 14, 1, 15.2, 0],
              "circle-stroke-opacity": ["interpolate", ["linear"], ["zoom"], 14, 1, 15.2, 0],
            },
          });
          map.addLayer({
            id: "vehicles-labels",
            type: "symbol",
            source: "vehicles-labels-src",
            layout: {
              "text-field": ["get", "label"],
              "text-font": ["Noto Sans Regular"],
              "text-size": ["interpolate", ["linear"], ["zoom"], 12, 10, 14.5, 11.5],
              "text-offset": [0, -1.6],
              "text-anchor": "bottom",
              "text-padding": 2,
              "text-allow-overlap": false,
            },
            paint: {
              "text-color": "#ffffff",
              "text-halo-color": ["coalesce", ["get", "bg"], "#1e293b"],
              "text-halo-width": 2.4,
            },
          });

          // ── 의왕시 관내 상공 실시간 항공기 (비행운 항적 · 지면 그림자 · 고도 입체 아이콘 · 편명/고도 라벨) ──
          map.addLayer({
            id: "aircraft-trail",
            type: "line",
            source: "aircraft-trail-src",
            layout: { "line-cap": "round", "line-join": "round" },
            paint: {
              "line-color": [
                "case",
                ["==", ["get", "segKind"], "future"],
                "#38bdf8",
                "#e0f2fe",
              ],
              "line-width": [
                "case",
                ["==", ["get", "segKind"], "future"],
                1.6,
                ["interpolate", ["linear"], ["zoom"], 11, 2.2, 15, 3.6],
              ],
              "line-opacity": [
                "case",
                ["==", ["get", "segKind"], "future"],
                0.42,
                0.72,
              ],
              "line-dasharray": [2.2, 2.0],
            },
          });
          map.addLayer({
            id: "aircraft-shadow",
            type: "symbol",
            source: "aircraft-shadow-src",
            layout: {
              "icon-image": "aircraft-shadow",
              "icon-size": ["interpolate", ["linear"], ["zoom"], 10.5, 0.52, 14.5, 0.85],
              "icon-rotate": ["get", "heading"],
              "icon-rotation-alignment": "map",
              "icon-allow-overlap": true,
              "icon-ignore-placement": true,
            },
            paint: {
              "icon-opacity": 0.58,
            },
          });
          map.addLayer({
            id: "aircraft-icons",
            type: "symbol",
            source: "aircraft-icon-src",
            layout: {
              "icon-image": "aircraft-jet",
              "icon-size": ["interpolate", ["linear"], ["zoom"], 10.5, 0.72, 14.5, 1.1],
              "icon-rotate": ["get", "heading"],
              "icon-rotation-alignment": "map",
              "icon-allow-overlap": true,
              "icon-ignore-placement": true,
              "text-field": ["get", "label"],
              "text-font": ["Noto Sans Regular"],
              "text-size": ["interpolate", ["linear"], ["zoom"], 11, 10, 14.5, 11.5],
              "text-offset": [0, 1.65],
              "text-anchor": "top",
              "text-allow-overlap": true,
              "text-optional": true,
            },
            paint: {
              "text-color": "#f0f9ff",
              "text-halo-color": "#0c4a6e",
              "text-halo-width": 2.2,
            },
          });

          // ── 통합 클릭·호버 우선순위 레이어 (1순위: 항공기·장소·라벨·차량·공공핀 → 2순위: 3D 건물·행정동) ──
          // 음식점·카페 등 장소 핀이나 이름표를 클릭할 때 뒤쪽 3D 건물이 먼저 잡히지 않도록
          // 1순위 인터랙티브 피처를 여유 있는 터치 반경으로 먼저 검사한 뒤, 없을 때만 3D 건물을 판정한다.
          const priorityLayers = [
            "aircraft-icons",
            "places-selected",
            "places-points-key",
            "places-points",
            "places-dots",
            "libraries-points",
            "libraries-labels",
            "medical-open-points",
            "medical-open-labels",
            "vehicles-3d",
            "vehicles-3d-underground",
            "vehicles-dots",
            "vehicles-labels",
            "line1-stations-dots",
            "line1-stations-labels",
            "future-rail-stations-dots",
            "future-rail-stations-labels",
            "dev-zones-anchors-dots",
            "dev-zones-anchors-labels",
            "underpasses-anchors-dots",
            "underpasses-anchors-labels",
            "trails-anchors-dots",
            "trails-anchors-labels",
            "incidents-points",
            "incidents-labels",
            "cctv-points",
            "cctv-labels",
            "stops-points",
            "stops-labels",
            "data-pillars-3d",
            "underpasses-portals-3d",
            "ev-points",
            "ev-clusters",
            "shelters-points",
            "shelters-labels",
            "currency-points",
            "currency-clusters",
            "factories-points",
            "factories-clusters",
            "underpasses-line",
            "future-rail-line",
            "trails-line",
            "dev-zones-fill",
          ];
          const priorityRank = new Map<string, number>(
            priorityLayers.map((id, idx) => [id, idx]),
          );
          const buildingLayers = [
            "uiwang-overture-buildings-3d",
            "uiwang-buildings-3d",
            "dong-3d-prism",
          ];

          const isOutsideUiwangBuilding = (
            f: maplibregl.MapGeoJSONFeature,
            fallbackLngLat?: { lat: number; lng: number },
          ): boolean => {
            if (f.layer.id !== "uiwang-buildings-3d") return false;
            // 기본 상태에서는 uiwang-buildings-3d 가 의왕 경계 외부 건물만 표시한다
            if (!overtureFallbackActive) return true;
            const geom = f.geometry;
            const ring =
              geom.type === "Polygon"
                ? geom.coordinates[0]
                : geom.type === "MultiPolygon"
                  ? geom.coordinates[0]?.[0]
                  : undefined;
            if (ring && ring.length > 0) {
              let sumLng = 0;
              let sumLat = 0;
              for (const [lng, lat] of ring) {
                sumLng += lng;
                sumLat += lat;
              }
              return !isInsideUiwang(sumLat / ring.length, sumLng / ring.length);
            }
            return fallbackLngLat ? !isInsideUiwang(fallbackLngLat.lat, fallbackLngLat.lng) : true;
          };

          const pickTopFeature = (
            pt: { x: number; y: number },
            padPx: number,
            ignoreOutsideBuildings = false,
            lngLat?: { lat: number; lng: number },
          ): maplibregl.MapGeoJSONFeature | undefined => {
            if (!map) return undefined;
            const activePri = priorityLayers.filter((id) => map!.getLayer(id));
            const sortPriHits = (hits: maplibregl.MapGeoJSONFeature[]) => {
              if (hits.length <= 1) return hits[0];
              const distSq = (f: maplibregl.MapGeoJSONFeature) => {
                if (f.geometry.type === "Point") {
                  const [lng, lat] = f.geometry.coordinates as [number, number];
                  const proj = map!.project([lng, lat]);
                  return (proj.x - pt.x) ** 2 + (proj.y - pt.y) ** 2;
                }
                return 0;
              };
              hits.sort((a, b) => {
                const ra = priorityRank.get(a.layer.id) ?? 999;
                const rb = priorityRank.get(b.layer.id) ?? 999;
                const da = distSq(a);
                const db = distSq(b);
                if (Math.abs(da - db) > 36) return da - db;
                return ra - rb;
              });
              return hits[0];
            };

            if (activePri.length > 0) {
              // 1A: 정확한 클릭/터치 좌표 위 1순위 피처 (버스 번호판·장소 이름표·핀) 최우선
              const exactHits = map.queryRenderedFeatures([pt.x, pt.y], { layers: activePri });
              if (exactHits.length > 0) return sortPriHits(exactHits);

              // 1B: 손가락 터치 오차를 보완하는 여유 반경 내 가장 가까운 1순위 피처
              if (padPx > 0) {
                const bbox: [maplibregl.PointLike, maplibregl.PointLike] = [
                  [pt.x - padPx, pt.y - padPx],
                  [pt.x + padPx, pt.y + padPx],
                ];
                const nearHits = map.queryRenderedFeatures(bbox, { layers: activePri });
                if (nearHits.length > 0) return sortPriHits(nearHits);
              }
            }

            // 2순위: 장소·핀·차량이 전혀 없을 때만 3D 건물·행정동 선택
            const activeBld = buildingLayers.filter((id) => map!.getLayer(id));
            if (activeBld.length === 0) return undefined;
            const bldHits = map.queryRenderedFeatures([pt.x, pt.y], { layers: activeBld });
            if (ignoreOutsideBuildings) {
              return bldHits.find((f) => !isOutsideUiwangBuilding(f, lngLat));
            }
            return bldHits[0];
          };

          const finePointer =
            typeof window !== "undefined" && window.matchMedia?.("(pointer: fine)").matches;
          let lastHoverId: string | number | null = null;
          let lastHoverCheck = 0;

          map.on("mouseout", () => {
            setHoverTip(null);
            if (lastHoverId !== null) {
              lastHoverId = null;
              (map?.getSource("hover-building-src") as GeoJSONSource | undefined)?.setData(
                emptyFC(),
              );
            }
          });
          map.on("movestart", () => setHoverTip(null));

          map.on("mousemove", (e) => {
            if (!map) return;
            const nowMs = performance.now();
            if (nowMs - lastHoverCheck < 50) return;
            lastHoverCheck = nowMs;

            const top = pickTopFeature(e.point, 8, true, e.lngLat);
            map.getCanvas().style.cursor = top ? "pointer" : "";

            if (!finePointer) return;
            const hoverSrc = map.getSource("hover-building-src") as GeoJSONSource | undefined;
            if (
              hoverSrc &&
              top &&
              (top.layer.id === "uiwang-overture-buildings-3d" ||
                top.layer.id === "uiwang-buildings-3d") &&
              (top.geometry.type === "Polygon" || top.geometry.type === "MultiPolygon")
            ) {
              const fid =
                `${top.layer.id}:${top.id ?? `${e.lngLat.lat.toFixed(4)},${e.lngLat.lng.toFixed(4)}`}`;
              if (fid !== lastHoverId) {
                lastHoverId = fid;
                const propsObj = (top.properties ?? {}) as Record<string, unknown>;
                const h = Number(propsObj.h ?? propsObj.render_height ?? propsObj.height);
                const minH = Number(
                  propsObj.mh ?? propsObj.render_min_height ?? propsObj.min_height,
                );
                hoverSrc.setData({
                  type: "FeatureCollection",
                  features: [
                    {
                      type: "Feature",
                      properties: {
                        height: (Number.isFinite(h) && h > 0 ? h : 10) + 0.4,
                        minHeight: Number.isFinite(minH) && minH >= 0 ? minH : 0,
                      },
                      geometry: top.geometry,
                    },
                  ],
                });
              }
            } else if (hoverSrc && lastHoverId !== null) {
              lastHoverId = null;
              hoverSrc.setData(emptyFC());
            }

            // 데스크톱 즉각 호버 프리뷰 툴팁 (클릭 전에 핵심 수치를 바로 파악)
            if (!top) {
              setHoverTip(null);
              return;
            }
            const lid = LAYER_ALIAS[top.layer.id] ?? top.layer.id;
            const propsObj = (top.properties ?? {}) as Record<string, unknown>;
            const x = e.point.x;
            const y = e.point.y;
            if (lid === "data-pillars-3d") {
              setHoverTip({
                x,
                y,
                title: String(propsObj.name ?? ""),
                subtitle: propsObj.subtitle ? String(propsObj.subtitle) : undefined,
                accent: typeof propsObj.accent === "string" ? propsObj.accent : undefined,
              });
            } else if (lid === "aircraft-icons") {
              const airline = String(propsObj.airline ?? "");
              const cs = String(propsObj.callsign ?? "");
              const altM = Number(propsObj.altM ?? 0);
              const spd = Number(propsObj.speedKmh ?? 0);
              const inCity = Boolean(propsObj.inUiwang);
              setHoverTip({
                x,
                y,
                title: `✈ ${airline ? `${airline} ` : ""}${cs}`,
                subtitle: `${inCity ? "의왕 상공 통과 중" : "의왕 상공 진입 항로"} · 고도 ${altM.toLocaleString("ko-KR")}m · ${spd}km/h`,
                accent: "#0284c7",
              });
            } else if (lid === "vehicles-3d" || lid === "vehicles-labels") {
              if (propsObj.kind === "bus") {
                const nodeName = typeof propsObj.nodeName === "string" ? propsObj.nodeName : "";
                const rawHeading = Number(propsObj.heading);
                const dirText = Number.isFinite(rawHeading)
                  ? ` · ${headingToKoreanDir(rawHeading)} 진행`
                  : "";
                setHoverTip({
                  x,
                  y,
                  title: `${String(propsObj.routeName ?? "")}번 버스${dirText}`,
                  subtitle: `${nodeName ? `${nodeName} 부근 · ` : ""}클릭해 노선 경로 보기`,
                  accent: "#0284c7",
                });
              } else if (propsObj.kind === "subway") {
                const tType = typeof propsObj.trainType === "string" && propsObj.trainType !== "일반" ? ` ${propsObj.trainType}` : "";
                const dest =
                  typeof propsObj.destination === "string" && propsObj.destination
                    ? ` · ${propsObj.destination.endsWith("행") ? propsObj.destination : `${propsObj.destination}행`}`
                    : "";
                const stLabel = typeof propsObj.statusLabel === "string" && propsObj.statusLabel ? `${propsObj.statusLabel} · ` : "";
                setHoverTip({
                  x,
                  y,
                  title: `1호선${tType} ${propsObj.direction === "up" ? "상행" : "하행"}${dest}`,
                  subtitle: `${stLabel}클릭해 의왕역 실시간 도착 확인`,
                  accent: tType ? "#e11d48" : "#0052a4",
                });
              }
            } else if (lid === "stops-points" || lid === "stops-labels") {
              setHoverTip({
                x,
                y,
                title: String(propsObj.name ?? "버스 정류소"),
                subtitle: "클릭해 실시간 도착 버스 보기",
                accent: "#0284c7",
              });
            } else if (
              lid === "places-points" ||
              lid === "libraries-points" ||
              lid === "libraries-labels" ||
              lid === "shelters-points" ||
              lid === "shelters-labels" ||
              lid === "medical-open-points" ||
              lid === "medical-open-labels" ||
              lid === "currency-points" ||
              lid === "factories-points"
            ) {
              setHoverTip({
                x,
                y,
                title: String(propsObj.name ?? ""),
                subtitle: "클릭해 상세 정보 보기",
                accent: typeof propsObj.color === "string" ? propsObj.color : "#0284c7",
              });
            } else if (lid === "ev-points") {
              const av = Number(propsObj.available ?? 0);
              setHoverTip({
                x,
                y,
                title: String(propsObj.name ?? "전기차 충전소"),
                subtitle: av > 0 ? `지금 충전 가능 ${av}기` : "현재 전부 사용 중",
                accent: av > 0 ? "#0891b2" : "#64748b",
              });
            } else if (lid === "cctv-points" || lid === "cctv-labels") {
              const road = typeof propsObj.road === "string" && propsObj.road ? `${propsObj.road} · ` : "";
              setHoverTip({
                x,
                y,
                title: `${String(propsObj.name ?? "도로")} CCTV`,
                subtitle: `${road}클릭해 실시간 도로 영상 보기`,
                accent: "#0891b2",
              });
            } else if (
              lid === "future-rail-stations-dots" ||
              lid === "future-rail-stations-labels"
            ) {
              setHoverTip({
                x,
                y,
                title: String(propsObj.label ?? propsObj.name ?? "미래 철도역"),
                subtitle: `${String(propsObj.badge ?? "미래철도")} · 클릭해 개통·환승 정보 보기`,
                accent: typeof propsObj.color === "string" ? propsObj.color : "#8b5cf6",
              });
            } else if (lid === "future-rail-line") {
              const line = FUTURE_RAIL_LINE_MAP[propsObj.id as FutureRailLineId];
              setHoverTip({
                x,
                y,
                title: line ? line.name : String(propsObj.name ?? "미래 철도 노선"),
                subtitle: line ? `${line.status} · ${line.targetOpen}` : "클릭해 노선 상세 보기",
                accent: typeof propsObj.color === "string" ? propsObj.color : "#8b5cf6",
              });
            } else if (
              lid === "trails-anchors-dots" ||
              lid === "trails-anchors-labels" ||
              lid === "trails-line"
            ) {
              const trail = getUiwangTrailById(String(propsObj.id ?? ""));
              setHoverTip({
                x,
                y,
                title: trail ? trail.name : String(propsObj.name ?? "의왕 등산·산책로"),
                subtitle: trail
                  ? `${trail.distanceKm}km · 최고 ${trail.summitEleM}m · 클릭해 고도 단면 보기`
                  : "클릭해 코스 상세 보기",
                accent: typeof propsObj.color === "string" ? propsObj.color : "#16a34a",
              });
            } else if (
              lid === "dev-zones-anchors-dots" ||
              lid === "dev-zones-anchors-labels" ||
              lid === "dev-zones-fill"
            ) {
              const zone = getUiwangDevZoneById(String(propsObj.id ?? ""));
              setHoverTip({
                x,
                y,
                title: zone ? zone.name : String(propsObj.name ?? "의왕 지역개발지구"),
                subtitle: zone
                  ? `${zone.scaleLabel} · ${zone.status} · 클릭해 개발 정보 보기`
                  : "클릭해 개발 상세 보기",
                accent: typeof propsObj.color === "string" ? propsObj.color : "#ec4899",
              });
            } else if (
              lid === "underpasses-anchors-dots" ||
              lid === "underpasses-anchors-labels" ||
              lid === "underpasses-portals-3d" ||
              lid === "underpasses-line"
            ) {
              const u = getUiwangUnderpassById(String(propsObj.id ?? ""));
              setHoverTip({
                x,
                y,
                title: u ? u.name : String(propsObj.name ?? "의왕 지하도·터널"),
                subtitle: u
                  ? `${u.kindLabel} · 연장 ${u.lengthM}m · 높이제한 ${u.clearanceM.toFixed(1)}m · 클릭해 상세/CCTV 보기`
                  : "클릭해 지하도 상세 보기",
                accent: u ? u.color : "#06b6d4",
              });
            } else if (lid === "incidents-points" || lid === "incidents-labels") {
              setHoverTip({
                x,
                y,
                title: String(propsObj.type ?? "도로 돌발상황"),
                subtitle: "클릭해 상세 안내 확인",
                accent: "#e11d48",
              });
            } else if (lid === "uiwang-overture-buildings-3d" || lid === "uiwang-buildings-3d") {
              const rawH = Number(propsObj.h ?? propsObj.render_height ?? propsObj.height);
              const hM = Number.isFinite(rawH) && rawH > 0 ? Math.round(rawH) : 10;
              const rawF = Number(propsObj.f);
              const floors =
                Number.isFinite(rawF) && rawF > 0 ? Math.round(rawF) : Math.max(1, Math.round(hM / 3.1));
              const catCode = typeof propsObj.c === "string" ? (propsObj.c as BuildingCatCode) : null;
              const catLabel = catCode && catCode in BUILDING_CAT_LABEL ? BUILDING_CAT_LABEL[catCode] : null;
              const overtureName = typeof propsObj.n === "string" && propsObj.n ? propsObj.n : null;
              const bName =
                overtureName ??
                (typeof propsObj["name:ko"] === "string"
                  ? propsObj["name:ko"]
                  : typeof propsObj.name === "string"
                    ? propsObj.name
                    : `${dongFor(e.lngLat.lat, e.lngLat.lng) ?? "의왕시"} ${catLabel ?? "건물"}`);
              setHoverTip({
                x,
                y,
                title: bName,
                subtitle: `${catLabel ? `${catLabel} · ` : ""}약 ${floors}층 (${hM}m) · 클릭해 상세 조회`,
                accent: "#0284c7",
              });
            } else if (lid === "dong-3d-prism") {
              const dName = String(propsObj.name ?? "");
              const dVal = Number(propsObj.value ?? 0);
              const meta = DONG_METRIC_META[latestRef.current.dong3dMetric];
              setHoverTip({
                x,
                y,
                title: dName,
                subtitle: `${meta.label} ${dVal.toLocaleString("ko-KR")}${meta.unit}`,
                accent: "#0284c7",
              });
            } else {
              setHoverTip(null);
            }
          });

          map.on("click", (e) => {
            if (!map) return;
            setHoverTip(null);
            const p = latestRef.current;
            // 터치·클릭 모두 장소 핀·이름표를 정확히 잡도록 12px 여유 반경으로 1순위 피처를 먼저 판정한다
            const top = pickTopFeature(e.point, 12);
            if (!top) {
              // 빈 지도를 터치/클릭하면 버스 노선 경로 표시를 즉시 해제한다
              p.onClearTrack?.();
              return;
            }

            const lid = LAYER_ALIAS[top.layer.id] ?? top.layer.id;
            const propsObj = (top.properties ?? {}) as Record<string, unknown>;

            if (lid === "aircraft-icons") {
              p.onClearTrack?.();
              const found = (p.aircraft ?? []).find((a) => a.icao === propsObj.icao);
              if (found) p.onSelectAircraft?.(found);
              return;
            }

            if (lid === "vehicles-3d" || lid === "vehicles-labels") {
              if (propsObj.kind === "bus" && typeof propsObj.routeId === "string") {
                p.onSelectBus?.(propsObj.routeId, String(propsObj.routeName ?? ""));
              } else if (propsObj.kind === "subway") {
                p.onClearTrack?.();
                p.onSelectSubway?.();
              }
              return;
            }

            // 버스 이외의 다른 곳을 누르면 표시 중인 버스 노선 경로를 자동으로 닫는다
            p.onClearTrack?.();

            if (lid === "places-points") {
              const found = p.places.find((x) => x.id === propsObj.id);
              if (found) p.onSelectPlace(found);
              return;
            }
            if (lid === "libraries-points" || lid === "libraries-labels") {
              const found = p.libraries.find((x) => x.id === propsObj.id);
              if (found) p.onSelectLibrary?.(found);
              return;
            }
            if (lid === "medical-open-points" || lid === "medical-open-labels") {
              const found = p.medicalOpen.find((x) => x.id === propsObj.id);
              if (found) p.onSelectMedical?.(found);
              return;
            }
            if (lid === "line1-stations-dots" || lid === "line1-stations-labels") {
              p.onSelectSubway?.();
              return;
            }
            if (lid === "future-rail-stations-dots" || lid === "future-rail-stations-labels") {
              const st = getFutureRailStationById(String(propsObj.id ?? ""));
              if (st) p.onSelectFutureRailStation?.(st);
              return;
            }
            if (lid === "future-rail-line") {
              const id = String(propsObj.id ?? "") as FutureRailLineId;
              if (id in FUTURE_RAIL_LINE_MAP) p.onSelectFutureRailLine?.(id);
              return;
            }
            if (
              lid === "trails-anchors-dots" ||
              lid === "trails-anchors-labels" ||
              lid === "trails-line"
            ) {
              const trail = getUiwangTrailById(String(propsObj.id ?? ""));
              if (trail) p.onSelectTrail?.(trail);
              return;
            }
            if (
              lid === "dev-zones-anchors-dots" ||
              lid === "dev-zones-anchors-labels" ||
              lid === "dev-zones-fill"
            ) {
              const zone = getUiwangDevZoneById(String(propsObj.id ?? ""));
              if (zone) p.onSelectDevZone?.(zone);
              return;
            }
            if (
              lid === "underpasses-anchors-dots" ||
              lid === "underpasses-anchors-labels" ||
              lid === "underpasses-portals-3d" ||
              lid === "underpasses-line"
            ) {
              const underpass = getUiwangUnderpassById(String(propsObj.id ?? ""));
              if (underpass) p.onSelectUnderpass?.(underpass);
              return;
            }
            if (lid === "data-pillars-3d") {
              const kind = String(propsObj.kind ?? "");
              const id = String(propsObj.id ?? "");
              if (kind === "ev") {
                const found = p.evStations.find((x) => x.id === id);
                if (found) p.onSelectEv?.(found);
              } else if (kind === "medical") {
                const found = p.medicalOpen.find((x) => x.id === id);
                if (found) p.onSelectMedical?.(found);
              } else if (kind === "emergency") {
                const found = p.emergencyRooms.find((x) => x.id === id);
                if (found) p.onSelectEmergency?.(found);
              } else if (kind === "library") {
                const found = p.libraries.find((x) => x.id === id);
                if (found) p.onSelectLibrary?.(found);
              } else if (kind === "shelter") {
                const found = p.shelters.find((x) => x.id === id);
                if (found) p.onSelectShelter?.(found);
              } else if (kind === "cctv") {
                const found = p.cctvs.find((x) => x.id === id);
                if (found) p.onSelectCctv(found);
              }
              return;
            }

            if (lid === "incidents-points" || lid === "incidents-labels") {
              const found = p.incidents.find((x) => x.id === propsObj.id);
              if (found) p.onSelectIncident(found);
              return;
            }
            if (lid === "cctv-points" || lid === "cctv-labels") {
              const found = p.cctvs.find((x) => x.id === propsObj.id);
              if (found) p.onSelectCctv(found);
              return;
            }
            if (lid === "stops-points" || lid === "stops-labels") {
              const found = p.busStops.find((x) => x.stationId === propsObj.id);
              if (found) p.onSelectStop(found);
              return;
            }
            if (lid === "ev-points") {
              const found = p.evStations.find((x) => x.id === propsObj.id);
              if (found) p.onSelectEv?.(found);
              return;
            }
            if (lid === "shelters-points" || lid === "shelters-labels") {
              const found = p.shelters.find((x) => x.id === propsObj.id);
              if (found) p.onSelectShelter?.(found);
              return;
            }
            if (lid === "currency-points") {
              const found = p.localCurrency.find((x) => x.id === propsObj.id);
              if (found) p.onSelectCurrency?.(found);
              return;
            }
            if (lid === "factories-points") {
              const found = p.factories.find((x) => x.name === propsObj.name);
              if (found) p.onSelectFactory?.(found);
              return;
            }

            // 클러스터 클릭 시 해당 클러스터로 부드럽게 확대
            if (lid === "ev-clusters" || lid === "factories-clusters" || lid === "currency-clusters") {
              const srcId =
                lid === "ev-clusters"
                  ? "ev-src"
                  : lid === "factories-clusters"
                    ? "factories-src"
                    : "currency-src";
              const src = map.getSource(srcId) as GeoJSONSource | undefined;
              const clusterId = Number(propsObj.cluster_id);
              if (src && Number.isFinite(clusterId) && top.geometry.type === "Point") {
                const coords = top.geometry.coordinates as [number, number];
                src
                  .getClusterExpansionZoom(clusterId)
                  .then((zoom) => {
                    map?.easeTo({ center: coords, zoom: Math.min(17.5, zoom + 0.5), duration: 480 });
                  })
                  .catch(() => {});
              }
              return;
            }

            // 3D 건물 클릭 → 건물 실측 높이·층수·해발고도·주소·주변 공공시설 카드 표시
            if (lid === "uiwang-overture-buildings-3d" || lid === "uiwang-buildings-3d") {
              const rawH = Number(propsObj.h ?? propsObj.render_height ?? propsObj.height);
              const rawMinH = Number(
                propsObj.mh ?? propsObj.render_min_height ?? propsObj.min_height,
              );
              const heightM = Number.isFinite(rawH) && rawH > 0 ? rawH : 8;
              const minHeightM = Number.isFinite(rawMinH) && rawMinH >= 0 ? rawMinH : 0;
              const rawF = Number(propsObj.f);
              const estimatedFloors =
                Number.isFinite(rawF) && rawF > 0
                  ? Math.round(rawF)
                  : Math.max(1, Math.round((heightM - minHeightM) / 3.1));
              const elev = map.queryTerrainElevation?.(e.lngLat);
              const catCode = typeof propsObj.c === "string" ? (propsObj.c as BuildingCatCode) : null;
              const catLabel =
                catCode && catCode in BUILDING_CAT_LABEL ? BUILDING_CAT_LABEL[catCode] : null;
              const overtureName =
                typeof propsObj.n === "string" && propsObj.n ? propsObj.n : null;
              const building: PickedBuilding = {
                lat: e.lngLat.lat,
                lng: e.lngLat.lng,
                heightM,
                minHeightM,
                estimatedFloors,
                register:
                  propsObj.ug != null
                    ? { underground: Number(propsObj.ug), year: Number(propsObj.yr) || null }
                    : null,
                elevationM: typeof elev === "number" && Number.isFinite(elev) ? elev : null,
                dong: dongFor(e.lngLat.lat, e.lngLat.lng),
                osmName:
                  overtureName ??
                  (typeof propsObj["name:ko"] === "string"
                    ? propsObj["name:ko"]
                    : typeof propsObj.name === "string"
                      ? propsObj.name
                      : null),
                buildingClass:
                  catLabel ??
                  (typeof propsObj.class === "string"
                    ? propsObj.class
                    : typeof propsObj.type === "string"
                      ? propsObj.type
                      : null),
                featureId: top.id ?? null,
              };

              // 클릭한 건물 폴리곤을 시안색으로 하이라이트
              const pickedSrc = map.getSource("picked-building-src") as GeoJSONSource | undefined;
              if (pickedSrc && (top.geometry.type === "Polygon" || top.geometry.type === "MultiPolygon")) {
                pickedSrc.setData({
                  type: "FeatureCollection",
                  features: [
                    {
                      type: "Feature",
                      properties: { height: heightM + 0.8, minHeight: minHeightM },
                      geometry: top.geometry,
                    },
                  ],
                });
              }
              p.onPickBuilding?.(building);
              return;
            }

            if (lid === "dong-3d-prism" && typeof propsObj.name === "string") {
              p.onSelectDong?.(propsObj.name);
            }
          });

          // ── 이동·회전·줌 이벤트 동기화 ──
          const reportBounds = () => {
            if (!map || solvingCameraRef.current) return;
            const c = map.getCenter();
            const b = map.getBounds();
            const lv = zoomToKakaoLevel(map.getZoom());
            ownViewRef.current = { lat: c.lat, lng: c.lng, level: lv };
            const rect = `${b.getWest().toFixed(4)},${b.getSouth().toFixed(4)},${b.getEast().toFixed(4)},${b.getNorth().toFixed(4)}`;
            latestRef.current.onMapMoved({ lat: c.lat, lng: c.lng });
            latestRef.current.onBoundsChanged(rect, { lat: c.lat, lng: c.lng }, lv);
          };

          const reportPose = () => {
            if (!map || solvingCameraRef.current) return;
            latestRef.current.onCameraPose?.({
              pitch: Math.round(map.getPitch()),
              bearing: Math.round(map.getBearing()),
              zoom: map.getZoom(),
            });
          };

          map.on("moveend", () => {
            if (solvingCameraRef.current) return;
            reportBounds();
            reportPose();
          });
          map.on("zoomend", () => {
            if (solvingCameraRef.current) return;
            renderVehiclesRef.current?.();
          });
          map.on("rotate", reportPose);
          map.on("pitch", reportPose);

          mapRef.current = map;
          readyRef.current = true;
          setMapInstance(map);
          setMapReady(true);

          reportBounds();
          reportPose();
        };

        // style.load 시점에 즉시 커스텀 레이어(의왕 건물·버스·정류소·1호선)를 올려 원격 지형 타일 대기를 없앤다
        mlMap.on("style.load", mountCustomLayers);
        mlMap.on("load", mountCustomLayers);
        if (mlMap.isStyleLoaded()) {
          mountCustomLayers();
        }

        mlMap.on("error", (ev) => {
          const msg = ev?.error?.message ?? "";
          if (msg.includes("WebGL")) {
            latestRef.current.onWebGLFallback?.("WebGL 초기화에 실패해 2D 지도로 전환했습니다.");
          }
        });
      } catch (err) {
        if (!cancelled) {
          latestRef.current.onWebGLFallback?.(
            err instanceof Error ? err.message : "3D 지도 스타일을 불러오지 못했습니다.",
          );
        }
      }
    })();

    return () => {
      cancelled = true;
      readyRef.current = false;
      if (busRafRef.current != null) cancelAnimationFrame(busRafRef.current);
      busRafRef.current = null;
      renderVehiclesRef.current = null;
      meMarkerRef.current?.remove();
      subwayMarkerRef.current?.remove();
      for (const m of landmarkMarkersRef.current) m.remove();
      for (const m of emergencyMarkersRef.current) m.remove();
      busMarks.clear();
      subwaySyncRef.current?.clear();
      map?.remove();
      mapRef.current = null;
      setMapInstance(null);
    };
  }, []);

  // ── 2. 품질·조명·지형·대기·3D 건물 레이어 가시성 동기화 ───────────
  const applyQualityAndEnv = () => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    const p = latestRef.current;
    const spec = resolveQuality(p.quality);
    const resolvedMoodId = resolveLightingMood(p.lightingMood);
    const moodSpec = MOOD_SPECS[resolvedMoodId];
    const celestial = resolveCelestialScene(
      resolvedMoodId,
      p.lightingMood === "auto",
      new Date(),
      p.weatherNow,
    );
    celestialSceneRef.current = celestial;

    // 1) PixelRatio 동적 조정 (성능 최적화)
    const targetPr = Math.min(window.devicePixelRatio || 1, spec.maxPixelRatio);
    if (Math.abs(map.getPixelRatio() - targetPr) > 0.05) {
      map.setPixelRatio(targetPr);
    }

    // 2) 실시간 해·달 방향광 (anchor: "map" — 지도를 회전해도 실제 동서남북 일조·월광 방향 유지)
    map.setLight({
      anchor: "map",
      color: celestial.lightColor,
      intensity: celestial.lightIntensity,
      position: celestial.lightPosition,
    });
    if (p.activeLayers.buildings) {
      syncSolarShadowGeometry(map, celestial);
    }

    const xray = Boolean(p.activeLayers.underpasses);
    const isSnowing =
      !xray &&
      p.activeLayers.weatherFx &&
      Boolean(p.weatherNow && /눈|진눈깨비/.test(p.weatherNow.precipitation ?? ""));

    // 2-1) 배경 지도를 모드·X-Ray·적설 조합 색으로 다시 칠한다 (조합이 바뀔 때만)
    const baseMoodKey = `${moodSpec.id}:${xray ? "xray" : isSnowing ? "snow" : "std"}`;
    if (appliedBaseMoodRef.current !== baseMoodKey) {
      const targetPal = xray
        ? XRAY_BASE_PALETTE
        : isSnowing
          ? SNOW_BASE_PALETTES[moodSpec.id]
          : moodSpec.base;
      applyBasePalette(map, targetPal, xray);
      appliedBaseMoodRef.current = baseMoodKey;
    }

    const terrainOn = p.activeLayers.terrain && spec.terrain;
    const terrainLiftM = terrainOn ? 3.5 : 0;
    const darkMap = xray || moodSpec.id === "night" || moodSpec.id === "twin";
    for (const [id, ink] of Object.entries(LABEL_INK)) {
      if (!map.getLayer(id)) continue;
      map.setPaintProperty(id, "text-color", darkMap ? "#e6f1ff" : ink);
      map.setPaintProperty(
        id,
        "text-halo-color",
        darkMap ? "rgba(7, 14, 30, 0.88)" : "rgba(255, 255, 255, 0.96)",
      );
    }
    if (map.getLayer("twin-ground-grid")) {
      map.setLayoutProperty("twin-ground-grid", "visibility", !xray && moodSpec.twin ? "visible" : "none");
    }
    cityLightsRef.current?.setState({
      mood: moodSpec.id,
      quality: spec.id,
      xray,
      buildings: p.activeLayers.buildings,
      liftM: terrainLiftM,
      growFrom: spec.buildingMinZoom,
      growTo: spec.buildingFadeZoom,
      light: {
        color: celestial.lightColor,
        intensity: celestial.lightIntensity,
        position: celestial.lightPosition,
      },
    });

    // 3) 3D 건물 가시성 · 줌 임계값 · 조명별 건축 팔레트 (X-Ray 모드에서는 반투명 유리 실루엣으로 전환)
    // MapLibre 는 건물 중심점(centroid) 고도 하나를 기준으로 지붕 높이를 계산한다.
    // 경사면 넓은 건물(시청·도서관·학교 등)이 오르막 지형에 파묻히지 않도록
    // 3D 지형 활성 시 지붕 여유고(+3.5m)를 두고 바닥 base=0 으로 -10m 스커트를 유지한다.
    if (map.getLayer("uiwang-buildings-3d")) {
      map.setLayoutProperty(
        "uiwang-buildings-3d",
        "visibility",
        p.activeLayers.buildings ? "visible" : "none",
      );
      map.setLayerZoomRange("uiwang-buildings-3d", spec.buildingMinZoom, 24);
      const targetHeight: ExpressionSpecification =
        terrainLiftM > 0
          ? ["+", ["max", ["coalesce", ["get", "render_height"], 10], 8], terrainLiftM]
          : ["max", ["coalesce", ["get", "render_height"], 10], 6];
      const hExpr: ExpressionSpecification = [
        "interpolate",
        ["linear"],
        ["zoom"],
        spec.buildingMinZoom,
        0,
        spec.buildingFadeZoom,
        targetHeight,
      ];
      map.setPaintProperty("uiwang-buildings-3d", "fill-extrusion-height", hExpr);
      map.setPaintProperty(
        "uiwang-buildings-3d",
        "fill-extrusion-base",
        terrainOn
          ? 0
          : [
              "interpolate",
              ["linear"],
              ["zoom"],
              spec.buildingMinZoom,
              0,
              spec.buildingFadeZoom,
              ["coalesce", ["get", "render_min_height"], 0],
            ],
      );
      const [c0, c1, c2, c3, c4] = moodSpec.outsideBuildingColors;
      const colorExpr: ExpressionSpecification = [
        "interpolate",
        ["linear"],
        ["coalesce", ["get", "render_height"], 10],
        0,
        c0,
        10,
        c1,
        22,
        c2,
        42,
        c3,
        70,
        c4,
      ];
      map.setPaintProperty(
        "uiwang-buildings-3d",
        "fill-extrusion-color",
        xray
          ? "#24364e"
          : isSnowing
            ? moodSpec.id === "night" || moodSpec.id === "twin"
              ? "#344e6e"
              : "#d6e2ef"
            : colorExpr,
      );
      map.setPaintProperty(
        "uiwang-buildings-3d",
        "fill-extrusion-opacity",
        xray ? 0.08 : moodSpec.outsideBuildingOpacity,
      );
    }
    if (map.getLayer("uiwang-overture-buildings-3d")) {
      map.setLayoutProperty(
        "uiwang-overture-buildings-3d",
        "visibility",
        p.activeLayers.buildings ? "visible" : "none",
      );
      map.setLayerZoomRange("uiwang-overture-buildings-3d", spec.buildingMinZoom, 24);
      const ovHeight: ExpressionSpecification =
        terrainLiftM > 0
          ? ["+", ["max", ["coalesce", ["get", "h"], 9], 5], terrainLiftM]
          : ["max", ["coalesce", ["get", "h"], 9], 4];
      map.setPaintProperty("uiwang-overture-buildings-3d", "fill-extrusion-height", [
        "interpolate",
        ["linear"],
        ["zoom"],
        spec.buildingMinZoom,
        0,
        spec.buildingFadeZoom,
        ovHeight,
      ]);
      map.setPaintProperty(
        "uiwang-overture-buildings-3d",
        "fill-extrusion-base",
        terrainOn
          ? 0
          : [
              "interpolate",
              ["linear"],
              ["zoom"],
              spec.buildingMinZoom,
              0,
              spec.buildingFadeZoom,
              ["coalesce", ["get", "mh"], 0],
            ],
      );
      map.setPaintProperty(
        "uiwang-overture-buildings-3d",
        "fill-extrusion-color",
        xray
          ? "#385478"
          : moodSpec.id === "night"
            ? NIGHT_ROOF_COLOR // 창 있는 외벽 아래로 비치는 바탕
            : buildArchitecturalColorExpr(moodSpec.id),
      );
      // 창 있는 외벽은 cityLights 가 층수에 맞춰 이 벽 위에 그린다
      const wallsOn = showsWalls(moodSpec.id, spec.id, xray);
      if (map.getLayer("uiwang-overture-roof-cap")) {
        const showRoofCap = !xray && p.activeLayers.buildings && (wallsOn || isSnowing);
        map.setLayoutProperty(
          "uiwang-overture-roof-cap",
          "visibility",
          showRoofCap ? "visible" : "none",
        );
        // 강설 시에는 모든 건물 옥상을 하얀 적설 지붕으로 덮는다
        const snowRoofColor =
          moodSpec.id === "night" || moodSpec.id === "twin"
            ? "#8eaed1"
            : moodSpec.id === "sunset"
              ? "#f5ecee"
              : "#f7fbff";
        map.setPaintProperty(
          "uiwang-overture-roof-cap",
          "fill-extrusion-color",
          isSnowing
            ? snowRoofColor
            : moodSpec.id === "night"
              ? NIGHT_ROOF_COLOR
              : buildArchitecturalColorExpr(moodSpec.id),
        );
        map.setLayerZoomRange("uiwang-overture-roof-cap", spec.buildingMinZoom, 24);
        // 건물 높이 식을 그대로 따라 올라가야 줌인 중 솟아오를 때도 지붕을 덮는다
        const grow = (v: ExpressionSpecification): ExpressionSpecification => [
          "interpolate",
          ["linear"],
          ["zoom"],
          spec.buildingMinZoom,
          0,
          spec.buildingFadeZoom,
          v,
        ];
        map.setPaintProperty(
          "uiwang-overture-roof-cap",
          "fill-extrusion-height",
          grow(["+", ovHeight, isSnowing ? 0.45 : 0.15]),
        );
        map.setPaintProperty("uiwang-overture-roof-cap", "fill-extrusion-base", grow(["-", ovHeight, 0.6]));
      }
      // X-Ray는 반투명 투시 유리 매스, 트윈은 살짝 비치는 유리 매스
      map.setPaintProperty(
        "uiwang-overture-buildings-3d",
        "fill-extrusion-opacity",
        xray ? 0.18 : moodSpec.twin ? 0.93 : 1,
      );
    }
    if (map.getLayer("uiwang-overture-roofs-3d")) {
      const showRoofs = !xray && p.activeLayers.buildings && spec.id !== "low";
      map.setLayoutProperty(
        "uiwang-overture-roofs-3d",
        "visibility",
        showRoofs ? "visible" : "none",
      );
      map.setPaintProperty(
        "uiwang-overture-roofs-3d",
        "fill-extrusion-base",
        terrainLiftM > 0
          ? ["+", ["coalesce", ["get", "base"], 22], terrainLiftM]
          : ["coalesce", ["get", "base"], 22],
      );
      map.setPaintProperty(
        "uiwang-overture-roofs-3d",
        "fill-extrusion-height",
        terrainLiftM > 0
          ? ["+", ["coalesce", ["get", "h"], 24.5], terrainLiftM]
          : ["coalesce", ["get", "h"], 24.5],
      );
      const snowCoreColor =
        moodSpec.id === "night" || moodSpec.id === "twin"
          ? "#7696ba"
          : moodSpec.id === "sunset"
            ? "#ebe2e6"
            : "#eaf3fc";
      map.setPaintProperty(
        "uiwang-overture-roofs-3d",
        "fill-extrusion-color",
        isSnowing ? snowCoreColor : buildRoofColorExpr(moodSpec.id),
      );
    }
    if (map.getLayer("uiwang-solar-shadow-fill")) {
      const showCast =
        !xray &&
        p.activeLayers.buildings &&
        celestial.castShadowOpacity > 0.005 &&
        celestial.shadowLengthRatio > 0.04;
      map.setLayoutProperty("uiwang-solar-shadow-fill", "visibility", showCast ? "visible" : "none");
      map.setPaintProperty("uiwang-solar-shadow-fill", "fill-color", celestial.shadowColor);
      map.setPaintProperty("uiwang-solar-shadow-fill", "fill-opacity", [
        "interpolate",
        ["linear"],
        ["zoom"],
        11.4,
        0,
        12.8,
        celestial.castShadowOpacity,
      ]);
    }
    if (map.getLayer("uiwang-solar-shadow-penumbra")) {
      const showPenumbra =
        !xray &&
        p.activeLayers.buildings &&
        spec.id !== "low" &&
        celestial.penumbraOpacity > 0.005 &&
        celestial.shadowLengthRatio > 0.04;
      map.setLayoutProperty(
        "uiwang-solar-shadow-penumbra",
        "visibility",
        showPenumbra ? "visible" : "none",
      );
      map.setPaintProperty("uiwang-solar-shadow-penumbra", "line-color", celestial.shadowColor);
      map.setPaintProperty("uiwang-solar-shadow-penumbra", "line-width", celestial.penumbraWidth);
      map.setPaintProperty("uiwang-solar-shadow-penumbra", "line-blur", celestial.penumbraBlur);
      map.setPaintProperty("uiwang-solar-shadow-penumbra", "line-opacity", [
        "interpolate",
        ["linear"],
        ["zoom"],
        12.2,
        0,
        13.6,
        celestial.penumbraOpacity,
      ]);
    }
    if (map.getLayer("uiwang-overture-contact-shadow")) {
      map.setLayoutProperty(
        "uiwang-overture-contact-shadow",
        "visibility",
        !xray && p.activeLayers.buildings ? "visible" : "none",
      );
      map.setPaintProperty("uiwang-overture-contact-shadow", "fill-color", celestial.shadowColor);
      map.setPaintProperty(
        "uiwang-overture-contact-shadow",
        "fill-translate",
        celestial.contactShadowTranslate,
      );
      map.setPaintProperty("uiwang-overture-contact-shadow", "fill-opacity", [
        "interpolate",
        ["linear"],
        ["zoom"],
        12.2,
        0,
        13.6,
        celestial.contactShadowOpacity,
      ]);
    }
    if (map.getLayer("uiwang-overture-footprint")) {
      map.setLayoutProperty(
        "uiwang-overture-footprint",
        "visibility",
        p.activeLayers.buildings ? "visible" : "none",
      );
      map.setPaintProperty(
        "uiwang-overture-footprint",
        "fill-color",
        xray ? "#102138" : moodSpec.footprintFill,
      );
    }
    if (map.getLayer("uiwang-overture-outline")) {
      map.setLayoutProperty(
        "uiwang-overture-outline",
        "visibility",
        p.activeLayers.buildings && spec.id !== "low" ? "visible" : "none",
      );
      map.setPaintProperty(
        "uiwang-overture-outline",
        "line-color",
        xray ? "rgba(56, 189, 248, 0.34)" : moodSpec.footprintOutline,
      );
      map.setPaintProperty(
        "uiwang-overture-outline",
        "line-width",
        xray || moodSpec.twin
          ? ["interpolate", ["linear"], ["zoom"], 13.4, 0.9, 16.5, 1.8]
          : ["interpolate", ["linear"], ["zoom"], 13.4, 0.6, 16.5, 1.3],
      );
    }
    if (map.getLayer("uiwang-twin-edge-glow")) {
      map.setLayoutProperty(
        "uiwang-twin-edge-glow",
        "visibility",
        !xray && moodSpec.twin && p.activeLayers.buildings && spec.id !== "low" ? "visible" : "none",
      );
    }
    if (map.getLayer("traffic-flow")) {
      map.setLayoutProperty("traffic-flow", "visibility", !xray && moodSpec.twin ? "visible" : "none");
    }
    setNightLightsVisible(
      map,
      xray ? "off" : moodSpec.id === "night" ? "night" : moodSpec.id === "sunset" ? "dusk" : "off",
    );
    const showTrees = !xray && p.activeLayers.buildings && spec.id !== "low";
    if (map.getLayer("uiwang-urban-trees-3d")) {
      map.setLayoutProperty("uiwang-urban-trees-3d", "visibility", showTrees ? "visible" : "none");
      map.setPaintProperty(
        "uiwang-urban-trees-3d",
        "fill-extrusion-color",
        buildTreeCanopyColorExpr(moodSpec.id, isSnowing),
      );
      map.setPaintProperty(
        "uiwang-urban-trees-3d",
        "fill-extrusion-opacity",
        moodSpec.twin ? 0.78 : 0.94,
      );
    }
    if (map.getLayer("uiwang-urban-trees-shadow")) {
      map.setLayoutProperty(
        "uiwang-urban-trees-shadow",
        "visibility",
        showTrees && celestial.castShadowOpacity > 0.01 ? "visible" : "none",
      );
      map.setPaintProperty("uiwang-urban-trees-shadow", "fill-color", celestial.shadowColor);
      map.setPaintProperty(
        "uiwang-urban-trees-shadow",
        "fill-translate",
        celestial.vehicleShadowTranslate,
      );
      map.setPaintProperty("uiwang-urban-trees-shadow", "fill-opacity", [
        "interpolate",
        ["linear"],
        ["zoom"],
        13.4,
        0,
        14.4,
        Number((celestial.castShadowOpacity * 0.72).toFixed(3)),
      ]);
    }
    if (map.getLayer("underpasses-portals-3d")) {
      map.setLayerZoomRange("underpasses-portals-3d", xray ? 11.4 : 13.4, 24);
      map.setPaintProperty("underpasses-portals-3d", "fill-extrusion-opacity", xray ? 0.96 : 0.9);
    }
    if (map.getLayer("underpasses-throats")) {
      map.setLayerZoomRange("underpasses-throats", xray ? 11.4 : 13.4, 24);
      map.setPaintProperty("underpasses-throats", "fill-opacity", xray ? 0.42 : 0.34);
    }
    if (map.getLayer("vehicles-3d-underground")) {
      map.setPaintProperty("vehicles-3d-underground", "fill-extrusion-opacity", xray ? 0.85 : 0.42);
    }
    if (map.getLayer("uiwang-water-shoreline")) {
      map.setPaintProperty(
        "uiwang-water-shoreline",
        "line-color",
        xray || moodSpec.id === "night" || moodSpec.id === "twin"
          ? "rgba(56, 189, 248, 0.34)"
          : moodSpec.id === "sunset"
            ? "rgba(255, 224, 184, 0.52)"
            : "rgba(226, 245, 255, 0.62)",
      );
    }
    if (map.getLayer("uiwang-highway-divider")) {
      map.setPaintProperty(
        "uiwang-highway-divider",
        "line-color",
        xray
          ? "rgba(148, 163, 184, 0.14)"
          : moodSpec.id === "night" || moodSpec.id === "twin"
            ? "rgba(203, 213, 225, 0.22)"
            : "rgba(255, 255, 255, 0.68)",
      );
    }
    if (map.getLayer("twin-road-flow")) {
      map.setLayoutProperty("twin-road-flow", "visibility", !xray && moodSpec.twin ? "visible" : "none");
    }
    if (map.getLayer("gits-traffic-layer")) {
      map.setPaintProperty("gits-traffic-layer", "raster-opacity", xray || moodSpec.twin ? 0.6 : 0.9);
    }
    if (map.getLayer("traffic-casing")) {
      map.setLayoutProperty("traffic-casing", "visibility", xray || moodSpec.twin ? "none" : "visible");
    }
    if (map.getLayer("traffic-line")) {
      const k = moodSpec.twin ? 0.55 : 1;
      map.setPaintProperty("traffic-line", "line-width", [
        "match",
        ["get", "level"],
        "congested",
        6.2 * k,
        "slow",
        5 * k,
        3.6 * k,
      ]);
      // 트윈에서는 소통 색을 한 단계 눌러 위를 흐르는 빛줄기가 주인공이 되게 한다
      map.setPaintProperty("traffic-line", "line-opacity", [
        "*",
        ["coalesce", ["get", "fade"], 1],
        [
          "match",
          ["get", "level"],
          "congested",
          moodSpec.twin ? 0.7 : 0.92,
          "slow",
          moodSpec.twin ? 0.6 : 0.85,
          moodSpec.twin ? 0.32 : 0.52,
        ],
      ]);
    }
    if (map.getLayer("uiwang-building-hover")) {
      map.setPaintProperty(
        "uiwang-building-hover",
        "fill-extrusion-height",
        terrainLiftM > 0
          ? ["+", ["max", ["coalesce", ["get", "height"], 11], 8], terrainLiftM + 0.4]
          : ["coalesce", ["get", "height"], 11],
      );
      map.setPaintProperty(
        "uiwang-building-hover",
        "fill-extrusion-base",
        terrainOn ? 0 : ["coalesce", ["get", "minHeight"], 0],
      );
    }
    if (map.getLayer("uiwang-building-picked")) {
      map.setPaintProperty(
        "uiwang-building-picked",
        "fill-extrusion-height",
        terrainLiftM > 0
          ? ["+", ["max", ["coalesce", ["get", "height"], 12], 8], terrainLiftM + 0.6]
          : ["coalesce", ["get", "height"], 12],
      );
      map.setPaintProperty(
        "uiwang-building-picked",
        "fill-extrusion-base",
        terrainOn ? 0 : ["coalesce", ["get", "minHeight"], 0],
      );
    }
    if (map.getLayer("building")) {
      map.setPaintProperty("building", "fill-color", xray ? "#102036" : moodSpec.outsideFootprintFill);
      map.setPaintProperty("building", "fill-opacity", xray ? 0.22 : 0.42);
      map.setPaintProperty("building", "fill-outline-color", moodSpec.outsideFootprintOutline);
    }
    if (map.getLayer("uiwang-buildings-shadow")) {
      map.setLayoutProperty(
        "uiwang-buildings-shadow",
        "visibility",
        !xray && p.activeLayers.buildings ? "visible" : "none",
      );
      map.setPaintProperty("uiwang-buildings-shadow", "fill-color", celestial.shadowColor);
      map.setPaintProperty("uiwang-buildings-shadow", "fill-translate", celestial.shadowTranslate);
      map.setPaintProperty("uiwang-buildings-shadow", "fill-opacity", [
        "interpolate",
        ["linear"],
        ["zoom"],
        12.2,
        0,
        13.6,
        Number((celestial.shadowOpacity * 0.42).toFixed(3)),
      ]);
    }
    if (map.getLayer("vehicles-shadow")) {
      map.setPaintProperty("vehicles-shadow", "fill-color", celestial.shadowColor);
      map.setPaintProperty("vehicles-shadow", "fill-translate", celestial.vehicleShadowTranslate);
      map.setPaintProperty(
        "vehicles-shadow",
        "fill-opacity",
        xray ? 0.08 : celestial.vehicleShadowOpacity,
      );
    }
    if (map.getLayer("aircraft-shadow")) {
      const airShadowAlpha =
        celestial.activeBody === "sun" && celestial.activeAltitudeDeg > 1
          ? Number((0.46 * celestial.skyClearness).toFixed(3))
          : 0.14;
      map.setPaintProperty("aircraft-shadow", "icon-opacity", xray ? 0.08 : airShadowAlpha);
    }

    // 4) 산악 3D 지형(Terrain) & 실시간 태양 방위·고도 결합 음영(Hillshade)
    // 과도한 과장(1.45)은 경사면 건물을 파묻으므로 0.85 로 자연스러운 산악 입체감과 건물 정합을 균형 있게 유지
    const currentTerrain = map.getTerrain();
    if (terrainOn && !currentTerrain) {
      map.setTerrain({ source: "terrain-dem", exaggeration: 0.85 });
    } else if (!terrainOn && currentTerrain) {
      map.setTerrain(null);
    }

    if (map.getLayer("uiwang-hillshade")) {
      map.setLayoutProperty(
        "uiwang-hillshade",
        "visibility",
        p.activeLayers.terrain && spec.hillshade ? "visible" : "none",
      );
      map.setPaintProperty("uiwang-hillshade", "hillshade-illumination-direction", [
        celestial.hillshadeDirection,
      ]);
      map.setPaintProperty("uiwang-hillshade", "hillshade-illumination-altitude", [
        celestial.hillshadeAltitude,
      ]);
      map.setPaintProperty(
        "uiwang-hillshade",
        "hillshade-exaggeration",
        xray ? 0.22 : isSnowing ? 0.34 : celestial.hillshadeExaggeration,
      );
      const isNightMood = moodSpec.id === "night" || moodSpec.id === "twin";
      map.setPaintProperty("uiwang-hillshade", "hillshade-highlight-color", [
        xray
          ? "#1e3a5f"
          : isSnowing
            ? isNightMood
              ? "#668bb5"
              : "#ffffff"
            : celestial.hillshadeHighlight,
      ]);
      map.setPaintProperty("uiwang-hillshade", "hillshade-shadow-color", [
        xray
          ? "#060e1c"
          : isSnowing
            ? isNightMood
              ? "#14243b"
              : "#8fa8c4"
            : celestial.hillshadeShadow,
      ]);
      map.setPaintProperty(
        "uiwang-hillshade",
        "hillshade-accent-color",
        xray
          ? "#0f2947"
          : isSnowing
            ? isNightMood
              ? "#294366"
              : "#c7d9ec"
            : moodSpec.hillshadeAccent,
      );
    }

    // 5) 실시간 태양 고도·날씨·미세먼지를 연속 보간한 대기 원근감 & 스카이 톤
    try {
      if (spec.sky) {
        if (xray) {
          map.setSky({
            "sky-color": "#060f1e",
            "horizon-color": "#112847",
            "fog-color": "#0b1a30",
            "sky-horizon-blend": 0.45,
            "horizon-fog-blend": 0.65,
            "fog-ground-blend": 0.52,
          });
        } else if (isSnowing) {
          const isNightSnow = moodSpec.id === "night" || moodSpec.id === "twin";
          map.setSky({
            "sky-color": isNightSnow ? "#172945" : moodSpec.id === "sunset" ? "#6c6d8e" : "#aebfd4",
            "horizon-color": isNightSnow ? "#3e577d" : moodSpec.id === "sunset" ? "#d9c2cd" : "#e3ecf6",
            "fog-color": isNightSnow ? "#2a3e5e" : moodSpec.id === "sunset" ? "#ebe0e6" : "#edf3fa",
            "sky-horizon-blend": 0.55,
            "horizon-fog-blend": 0.72,
            "fog-ground-blend": 0.56,
          });
        } else {
          const isDayLike = moodSpec.id === "day" || moodSpec.id === "sunset";
          const badAir = isDayLike && (p.airGrade === "나쁨" || p.airGrade === "매우나쁨");
          const rainy = isDayLike && !!p.weatherPrecip && p.weatherPrecip !== "없음";
          map.setSky({
            "sky-color": rainy ? "#8fa1b3" : badAir ? "#c9b89c" : celestial.skyColor,
            "horizon-color": rainy ? "#cfd8e3" : badAir ? "#e8d6b9" : celestial.horizonColor,
            "fog-color": rainy ? "#d8e0e8" : badAir ? "#ede0cb" : celestial.fogColor,
            "sky-horizon-blend": moodSpec.twin ? 0.5 : 0.62,
            "horizon-fog-blend": 0.72,
            "fog-ground-blend": moodSpec.fogGroundBlend,
          });
        }
      } else {
        map.setSky({ "atmosphere-blend": 0 });
      }
    } catch {
      /* 구형 WebGL 컨텍스트에서 스카이 미지원 시 무시 */
    }

    // 6) 시간대 지면 베일 · 원경 안개 · 시 경계 스포트라이트 음영 · 경계선 동기화
    if (map.getLayer("uiwang-mood-veil")) {
      map.setPaintProperty(
        "uiwang-mood-veil",
        "fill-color",
        moodSpec.id === "sunset" ? "#d97742" : "#0b1324",
      );
      // 밤·트윈은 바탕을 직접 어둡게 칠하므로 베일이 필요 없다. 노을만 엷은 노을빛을 얹는다
      map.setPaintProperty("uiwang-mood-veil", "fill-opacity", moodSpec.id === "sunset" ? 0.05 : 0);
    }
    if (map.getLayer("uiwang-far-fade")) {
      map.setPaintProperty("uiwang-far-fade", "fill-color", moodSpec.farFadeColor);
    }
    if (map.getLayer("uiwang-mask-fill")) {
      map.setPaintProperty("uiwang-mask-fill", "fill-color", moodSpec.maskColor);
      map.setPaintProperty(
        "uiwang-mask-fill",
        "fill-opacity",
        p.dimOutside ? moodSpec.maskOpacityDim : moodSpec.maskOpacitySoft,
      );
    }
    if (map.getLayer("uiwang-border-outer-glow")) {
      map.setPaintProperty("uiwang-border-outer-glow", "line-color", moodSpec.borderGlow);
    }
    if (map.getLayer("uiwang-border-line")) {
      map.setPaintProperty("uiwang-border-line", "line-color", moodSpec.borderCore);
    }
  };

  // ── 3. 모든 공공데이터 레이어 GeoJSON 동기화 ──────────────────────
  const syncDataLayers = () => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    const p = latestRef.current;

    const setSrc = (id: string, data: GeoJSON.FeatureCollection) => {
      const src = map.getSource(id) as GeoJSONSource | undefined;
      if (src) src.setData(data);
    };

    // 3-1) 행정동 경계 & 3D 프리즘
    const metricMeta = DONG_METRIC_META[p.dong3dMetric];
    const metricValue = (d: (typeof DONG_POPULATION)[number]) => {
      if (p.dong3dMetric === "population") return d.population;
      if (p.dong3dMetric === "density") return calcDensity(d.population, d.area);
      if (p.dong3dMetric === "factories") return p.dongFactoryCounts[d.name] ?? 0;
      return p.dongEvCounts[d.name] ?? 0;
    };
    const vals = DONG_POPULATION.map(metricValue);
    const maxVal = Math.max(1, ...vals);
    const minVal = Math.min(...vals);

    setSrc("dong-polys-src", {
      type: "FeatureCollection",
      features: DONG_POPULATION.map((d) => {
        const v = metricValue(d);
        const ratio = maxVal === minVal ? 0.5 : (v - minVal) / (maxVal - minVal);
        return {
          type: "Feature",
          properties: {
            name: d.name,
            active: p.activeDong === d.name,
            value: v,
            height: Math.round(45 + ratio * 220),
            color: interpolateHex(metricMeta.colorLow, metricMeta.colorHigh, ratio),
          },
          geometry: {
            type: "Polygon",
            coordinates: [ringToLngLat(DONG_BOUNDARIES[d.name])],
          },
        };
      }),
    });

    setSrc("dong-labels-src", {
      type: "FeatureCollection",
      features: DONG_POPULATION.map((d) => {
        const v = metricValue(d);
        return {
          type: "Feature",
          properties: {
            name: d.name,
            label: `${d.name}\n${v.toLocaleString("ko-KR")}${metricMeta.unit}`,
          },
          geometry: { type: "Point", coordinates: [d.lng, d.lat] },
        };
      }),
    });

    const dongVis = p.activeLayers.dong3d ? "visible" : "none";
    if (map.getLayer("dong-3d-prism")) map.setLayoutProperty("dong-3d-prism", "visibility", dongVis);
    if (map.getLayer("dong-3d-label")) map.setLayoutProperty("dong-3d-label", "visibility", dongVis);
    if (map.getLayer("dong-overview-labels")) {
      map.setLayoutProperty(
        "dong-overview-labels",
        "visibility",
        p.activeLayers.dong3d ? "none" : "visible",
      );
    }

    // 3-1b) 전기차 충전 타워 · 진료중 병원/약국/응급실 비콘 · 도서관 · 쉼터 · 도로 CCTV 3D 입체 기둥
    setSrc(
      "data-pillars-3d-src",
      buildDataPillarsGeoJSON({
        evEnabled: p.activeLayers.ev,
        evStations: p.evStations,
        medicalEnabled: p.activeLayers.medical,
        medicalOpen: p.medicalOpen,
        emergencyRooms: p.emergencyRooms,
        libraryEnabled: p.activeLayers.library,
        civicEnabled: p.activeLayers.civic,
        libraries: p.libraries,
        shelters: p.shelters,
        cctvEnabled: p.activeLayers.cctv,
        cctvs: p.cctvs,
      }),
    );

    // 3-2) 선택 해제 시 건물 하이라이트 비우기
    if (!p.pickedBuilding) {
      setSrc("picked-building-src", emptyFC());
    }

    // 3-3) 실시간 도로 소통 & 돌발 (교통상황 단독) & CCTV (CCTV 단독)
    if (map.getLayer("gits-traffic-layer")) {
      map.setLayoutProperty(
        "gits-traffic-layer",
        "visibility",
        p.activeLayers.traffic ? "visible" : "none",
      );
    }
    setSrc(
      "traffic-src",
      p.activeLayers.traffic
        ? {
            type: "FeatureCollection",
            // 관외 구간은 짧게 잘라 경계에서 멀수록 옅게 (fade 0..1)
            features: p.trafficSegments.flatMap((seg) =>
              fadeSegments(seg.path).map((part, i) => ({
                type: "Feature" as const,
                properties: { id: `${seg.key}:${i}`, level: seg.level, speed: seg.speed, fade: part.fade },
                geometry: { type: "LineString" as const, coordinates: part.coords },
              })),
            ),
          }
        : emptyFC(),
    );

    setSrc(
      "incidents-src",
      p.activeLayers.traffic
        ? {
            type: "FeatureCollection",
            features: p.incidents
              .filter((inc) => inc.lat != null && inc.lng != null)
              .map((inc) => ({
                type: "Feature",
                properties: { id: inc.id, type: inc.type },
                geometry: { type: "Point", coordinates: [inc.lng!, inc.lat!] },
              })),
          }
        : emptyFC(),
    );

    setSrc(
      "cctv-src",
      p.activeLayers.cctv
        ? {
            type: "FeatureCollection",
            features: p.cctvs.map((c) => ({
              type: "Feature",
              properties: { id: c.id, name: c.name, road: c.road },
              geometry: { type: "Point", coordinates: [c.lng, c.lat] },
            })),
          }
        : emptyFC(),
    );

    // 3-4) 추적 버스 노선 & 정류소 (양방향 X자 꼬임 제거 + 연속 구간별 LineString 분리)
    const displayTrackedChunks = collapseCenterlineForDisplay(p.trackedRoutePath);
    setSrc(
      "tracked-route-src",
      displayTrackedChunks.length > 0
        ? {
            type: "FeatureCollection",
            features: displayTrackedChunks
              .filter((chunk) => chunk.length >= 2)
              .map((chunk, idx) => ({
                type: "Feature",
                properties: { idx },
                geometry: {
                  type: "LineString",
                  coordinates: chunk.map(([lat, lng]) => [lng, lat]),
                },
              })),
          }
        : emptyFC(),
    );

    setSrc(
      "stops-src",
      p.activeLayers.transit
        ? {
            type: "FeatureCollection",
            features: p.busStops.map((s) => ({
              type: "Feature",
              properties: { id: s.stationId, name: s.name },
              geometry: { type: "Point", coordinates: [s.lng, s.lat] },
            })),
          }
        : emptyFC(),
    );

    // 3-5) 진료중 병원·약국
    setSrc(
      "medical-open-src",
      p.activeLayers.medical
        ? {
            type: "FeatureCollection",
            features: p.medicalOpen
              .filter((m) => m.lat != null && m.lng != null)
              .map((m) => ({
                type: "Feature",
                properties: { id: m.id, name: m.name, kind: m.kind },
                geometry: { type: "Point", coordinates: [m.lng!, m.lat!] },
              })),
          }
        : emptyFC(),
    );

    // 3-6) 전기차 충전소
    setSrc(
      "ev-src",
      p.activeLayers.ev
        ? {
            type: "FeatureCollection",
            features: p.evStations.map((ev) => ({
              type: "Feature",
              properties: { id: ev.id, name: ev.name, available: ev.available },
              geometry: { type: "Point", coordinates: [ev.lng, ev.lat] },
            })),
          }
        : emptyFC(),
    );

    // 3-7) 제조업·공장 분포
    setSrc(
      "factories-src",
      p.activeLayers.factories
        ? {
            type: "FeatureCollection",
            features: p.factories
              .filter((f) => f.lat != null && f.lng != null)
              .map((f) => ({
                type: "Feature",
                properties: {
                  name: f.name,
                  color: industryGroup(f.industry).color,
                },
                geometry: { type: "Point", coordinates: [f.lng!, f.lat!] },
              })),
          }
        : emptyFC(),
    );

    // 3-8) 쉼터·도서관·의왕사랑상품권 (도서관은 단독 필터 activeLayers.library 로 제어)
    setSrc(
      "shelters-src",
      p.activeLayers.civic
        ? {
            type: "FeatureCollection",
            features: p.shelters.map((s) => ({
              type: "Feature",
              properties: { id: s.id, name: s.name },
              geometry: { type: "Point", coordinates: [s.lng, s.lat] },
            })),
          }
        : emptyFC(),
    );

    setSrc(
      "libraries-src",
      p.activeLayers.library
        ? {
            type: "FeatureCollection",
            features: p.libraries
              .filter((l) => l.lat != null && l.lng != null)
              .map((l) => ({
                type: "Feature",
                properties: { id: l.id, name: l.name },
                geometry: { type: "Point", coordinates: [l.lng!, l.lat!] },
              })),
          }
        : emptyFC(),
    );

    setSrc(
      "currency-src",
      p.activeLayers.civic
        ? {
            type: "FeatureCollection",
            features: p.localCurrency
              .filter((c) => c.lat != null && c.lng != null)
              .map((c) => ({
                type: "Feature",
                properties: { id: c.id, name: c.name },
                geometry: { type: "Point", coordinates: [c.lng!, c.lat!] },
              })),
          }
        : emptyFC(),
    );

    // 3-9) 카테고리 장소 (음식점·카페·병원·관공서·학교·마트·보육·AED·키오스크·주차·공원·화장실 등)
    const KNOWN_PINS = new Set([
      "FD6",
      "CE7",
      "HP8",
      "PM9",
      "PO3",
      "SC4",
      "MT1",
      "KIDS",
      "AED",
      "KIOSK",
      "PKG",
      "PARK",
      "WC",
    ]);
    const selectedPlace = p.places.find((pl) => pl.id === p.selectedPlaceId);
    setSrc("places-selected-src", {
      type: "FeatureCollection",
      features: selectedPlace
        ? [
            {
              type: "Feature",
              properties: { id: selectedPlace.id, name: selectedPlace.name },
              geometry: { type: "Point", coordinates: [selectedPlace.lng, selectedPlace.lat] },
            },
          ]
        : [],
    });
    setSrc("places-src", {
      type: "FeatureCollection",
      features: p.places.filter((pl) => pl.id !== p.selectedPlaceId).map((pl) => ({
        type: "Feature",
        properties: {
          id: pl.id,
          name: pl.name,
          color: CATEGORY_MAP[pl.category]?.color ?? "#0284c7",
          iconKey: KNOWN_PINS.has(pl.category) ? `pin-${pl.category}` : "pin-default",
          rank: PLACE_RANK[pl.category] ?? 2,
        },
        geometry: { type: "Point", coordinates: [pl.lng, pl.lat] },
      })),
    });

    // 3-10) 의왕역 1호선 실시간 마커
    subwayMarkerRef.current?.remove();
    subwayMarkerRef.current = null;
    subwayEtaSpanRef.current = null;
    if (p.activeLayers.transit) {
      const { el, etaSpan } = createSubwayBadgeEl(
        p.subway,
        subwaySyncRef.current?.getNextArrivalEtaSec("up"),
        subwaySyncRef.current?.getNextArrivalEtaSec("down"),
      );
      subwayEtaSpanRef.current = etaSpan;
      lastSubwayBadgeMsRef.current = Date.now();
      el.addEventListener("click", (ev) => {
        ev.stopPropagation();
        latestRef.current.onSelectSubway?.();
      });
      subwayMarkerRef.current = new maplibregl.Marker({ element: el, anchor: "bottom" })
        .setLngLat([UIWANG_STATION.lng, UIWANG_STATION.lat])
        .addTo(map);
    }

    // 3-11) 응급실 실시간 가용 병상 배지 마커 (기관 약칭 정규화 + 프로스티드 글래스 배지)
    for (const m of emergencyMarkersRef.current) m.remove();
    emergencyMarkersRef.current = [];
    if (p.activeLayers.medical) {
      for (const room of p.emergencyRooms) {
        const el = document.createElement("div");
        let shortName = room.name
          .replace(/\(.*?\)/g, "")
          .replace(/^(의료법인|학교법인|사회복지법인|재단법인)\s*/g, "")
          .replace(/^[가-힣]{2,6}(의료|학원|복지|장학)재단\s*/g, "")
          .replace(/^경기도의료원\s*/, "경기의료원")
          .replace(/^근로복지공단\s*/, "근로복지")
          .replace(/대학교/g, "대")
          .replace(/부속|부설/g, "")
          .trim();
        if (shortName.length >= 7 && shortName.endsWith("병원")) {
          shortName = shortName.slice(0, -2);
        }
        if (shortName.length > 8) shortName = shortName.slice(0, 8);

        const bedsText =
          room.beds == null ? "응급" : room.beds <= 0 ? "포화" : `${room.beds}`;
        const statusColor =
          room.beds == null
            ? "#94a3b8"
            : room.beds <= 0
              ? "#fb7185"
              : room.beds <= 2
                ? "#fbbf24"
                : "#34d399";
        el.style.cssText = `
          display:flex;align-items:center;gap:5px;
          padding:3px 8px 3px 6px;border-radius:999px;
          background:rgba(15,23,42,0.84);color:#f8fafc;
          border:1px solid rgba(255,255,255,0.22);cursor:pointer;
          backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);
          box-shadow:0 3px 10px rgba(2,6,23,0.34);
          font-size:11px;font-weight:700;white-space:nowrap;
          font-variant-numeric:tabular-nums;
          font-family:Pretendard,-apple-system,"Apple SD Gothic Neo",sans-serif;`;
        const dot = document.createElement("span");
        dot.style.cssText = `width:7px;height:7px;border-radius:999px;background:${statusColor};flex-shrink:0;box-shadow:0 0 6px ${statusColor}99`;
        const nameSpan = document.createElement("span");
        nameSpan.textContent = shortName;
        const countSpan = document.createElement("span");
        countSpan.style.cssText = `color:${statusColor};font-weight:800`;
        countSpan.textContent =
          room.beds != null && room.beds > 0 ? `${bedsText}병상` : bedsText;
        el.append(dot, nameSpan, countSpan);
        el.addEventListener("click", (ev) => {
          ev.stopPropagation();
          latestRef.current.onSelectEmergency?.(room);
        });
        emergencyMarkersRef.current.push(
          new maplibregl.Marker({ element: el, anchor: "bottom" })
            .setLngLat([room.lng, room.lat])
            .addTo(map),
        );
      }
    }

    // 3-12) 대표 명소 마커 (둘러보기 모드)
    for (const m of landmarkMarkersRef.current) m.remove();
    landmarkMarkersRef.current = [];
    for (const lm of p.landmarks) {
      const el = document.createElement("div");
      el.style.cssText = `
        display:flex;align-items:center;gap:5px;
        padding:3px 9px 3px 7px;border-radius:999px;
        background:rgba(255,255,255,0.94);color:#1e293b;border:1px solid rgba(15,23,42,0.14);
        box-shadow:0 2px 8px rgba(15,23,42,0.14);cursor:pointer;
        font-size:11px;font-weight:700;white-space:nowrap;
        font-family:Pretendard,-apple-system,"Apple SD Gothic Neo",sans-serif;`;
      const ico = document.createElement("span");
      ico.style.cssText = "display:inline-flex;align-items:center";
      ico.innerHTML = MARKER_SVG.landmark;
      const txt = document.createElement("span");
      txt.textContent = lm.name;
      el.append(ico, txt);
      el.addEventListener("click", (ev) => {
        ev.stopPropagation();
        latestRef.current.onSelectLandmark?.(lm);
      });
      landmarkMarkersRef.current.push(
        new maplibregl.Marker({ element: el, anchor: "bottom" })
          .setLngLat([lm.lng, lm.lat])
          .addTo(map),
      );
    }

    // 3-13) 내 위치 마커
    meMarkerRef.current?.remove();
    meMarkerRef.current = null;
    if (p.me) {
      meMarkerRef.current = new maplibregl.Marker({ element: createMeEl(), anchor: "center" })
        .setLngLat([p.me.lng, p.me.lat])
        .addTo(map);
    }
  };

  // ── 4. 실시간 3D 버스 · 6량 1호선 전동차 · 의왕 상공 항공기 동기화 엔진 ────────
  const syncTransit3D = () => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    const p = latestRef.current;
    const marks = busMarksRef.current;
    const keep = new Set<string>();
    const now = performance.now();
    const nowWallMs = Date.now();

    const transitVis = p.activeLayers.transit ? "visible" : "none";
    for (const lid of [
      "line1-track-casing",
      "line1-track-line",
      "bus-routes-line",
      "line1-stations-dots",
      "line1-stations-labels",
    ]) {
      if (map.getLayer(lid)) map.setLayoutProperty(lid, "visibility", transitVis);
    }

    const flightsVis = p.activeLayers.flights ? "visible" : "none";
    for (const lid of ["aircraft-trail", "aircraft-shadow", "aircraft-icons"]) {
      if (map.getLayer(lid)) map.setLayoutProperty(lid, "visibility", flightsVis);
    }

    const setSrc = (id: string, data: GeoJSON.FeatureCollection) => {
      const src = map.getSource(id) as GeoJSONSource | undefined;
      if (src) src.setData(data);
    };

    // 배경 다중 노선선은 도로 교차로에서 여러 노선의 상·하행 선이 겹쳐 X자 혼잡을 만들므로
    // 기본 화면에서는 그리지 않고, 버스를 눌러 특정 노선을 추적할 때(tracked-route-src)만
    // 중앙선 보정된 단일 경로선으로 선명하게 표시한다. (실제 3D 버스 주행에는 busPaths 전체를 그대로 사용)
    setSrc("bus-routes-src", emptyFC());

    /** 1회 폴링 누락(허브 간 공백 등) 시 급작스러운 점멸을 막는 관성 유예 (ms) */
    const GRACE_COAST_MS = 24_000;
    /** 기점·종점 장기 정차/고스트 단말 판정 기준 (신규 폴링 4회 연속 정지 & 140초 이상) */
    const GHOST_PARKED_POLLS = 4;
    const GHOST_PARKED_MS = 140_000;
    /** 의왕 경계 이탈(폴리라인 말단 도달) 후 정리 대기 (ms) */
    const BORDER_EXIT_EVICT_MS = 26_000;

    if (p.activeLayers.transit) {
      for (const route of p.busPositions) {
        const segs = p.busPaths[route.routeId];
        const hasSegs = Boolean(segs && segs.length > 0);
        const routeObsMs = resolveObservedAtMs(route.observedAt, route.updatedAt, nowWallMs);

        for (const b of route.positions) {
          const key = `${route.routeId}:${b.vehicleNo || `${b.lat.toFixed(4)},${b.lng.toFixed(4)}`}`;
          keep.add(key);
          const to: LatLng = [b.lat, b.lng];
          const prefHeading = b.heading ?? null;
          const stateCd = b.stateCd ?? null;
          const stopGapM = b.stopGapM ?? null;
          const prev = marks.get(key);

          if (!prev) {
            const snapped = hasSegs ? snapWithHeading(segs!, to, prefHeading) : null;
            const stopPos = snapped ? snapped.pos : to;
            const stopAnchor = snapped ? snapped.anchor : null;
            const initSpeed = defaultBusSpeedMps(route.category);
            const trafficFactor = sampleTrafficSpeedFactor(stopPos, trafficGridRef.current);
            const cal =
              hasSegs && stopAnchor
                ? computeCalibratedBusPos({
                    segs: segs!,
                    stopPos,
                    anchor: stopAnchor,
                    preferredHeading: prefHeading,
                    observedAtMs: routeObsMs,
                    nowWallMs,
                    speedMps: initSpeed,
                    category: route.category,
                    stateCd,
                    stopGapM,
                    trafficFactor,
                  })
                : null;
            const startPos = cal ? cal.pos : stopPos;
            const startAnchor = cal ? cal.anchor : stopAnchor;
            marks.set(key, {
              routeId: route.routeId,
              routeName: route.routeName,
              category: route.category,
              crowded: b.crowded ?? null,
              lowPlate: Boolean(b.lowPlate),
              nodeName: b.nodeName ?? "",
              nodeOrder: b.nodeOrder ?? null,
              rawTo: to,
              fallbackTarget: startPos,
              shown: startPos,
              stopPos,
              stopAnchor,
              heading: cal ? cal.heading : snapped ? snapped.heading : (prefHeading ?? 0),
              preferredHeading: prefHeading,
              anchor: startAnchor,
              snappedToRoad: Boolean(snapped),
              observedAtMs: routeObsMs,
              lastPollObsMs: routeObsMs,
              stallCount: 0,
              maxForwardM: cal?.forwardM ?? 0,
              lastMovedWallMs: nowWallMs,
              consecutiveSamePolls: 0,
              missedSinceWallMs: null,
              reachedEndWallMs: cal?.reachedEnd ? nowWallMs : null,
              stateCd,
              stopGapM,
              speedMps: initSpeed,
              speedSamples: [],
              curSpeedMps: cal?.saturated || stateCd === 1 ? 0 : initSpeed * trafficFactor * 0.85,
              lastFrameMs: now,
            });
          } else {
            const nextNodeName = b.nodeName ?? "";
            const nextNodeOrder = b.nodeOrder ?? null;
            const moved =
              Math.hypot(to[0] - prev.rawTo[0], to[1] - prev.rawTo[1]) > 0.00014 ||
              (nextNodeOrder != null && prev.nodeOrder != null && nextNodeOrder !== prev.nodeOrder);

            prev.routeName = route.routeName;
            prev.category = route.category ?? prev.category;
            prev.crowded = b.crowded ?? null;
            prev.lowPlate = Boolean(b.lowPlate);
            prev.nodeName = nextNodeName;
            prev.nodeOrder = nextNodeOrder ?? prev.nodeOrder;
            prev.stateCd = stateCd;
            prev.stopGapM = stopGapM ?? prev.stopGapM;
            prev.missedSinceWallMs = null;
            if (prefHeading != null) prev.preferredHeading = prefHeading;

            if (moved) {
              const snapped = hasSegs
                ? snapWithHeading(segs!, to, prev.preferredHeading, prev.stopAnchor ?? prev.anchor)
                : null;
              const newStopPos = snapped ? snapped.pos : to;
              const newStopAnchor = snapped ? snapped.anchor : null;

              // 직전 확인 정류소 → 새 정류소 간 실측 도로 거리를 최근 3구간 누적 표정속도에 반영
              const dtObsSec = Math.max(1, (routeObsMs - prev.observedAtMs) / 1000);
              const stopToStopRun =
                hasSegs && prev.stopAnchor
                  ? planRun(segs!, prev.stopPos, newStopPos, {
                      preferredHeading: prev.preferredHeading,
                      prevAnchor: prev.stopAnchor,
                    })
                  : null;
              const measuredRoadM = stopToStopRun
                ? stopToStopRun.length
                : distM(prev.stopPos, newStopPos);
              const speedUpdate = recordBusSpeedSample(
                prev.speedMps,
                prev.speedSamples,
                measuredRoadM,
                dtObsSec,
                prev.category,
              );
              prev.speedMps = speedUpdate.speedMps;
              prev.speedSamples = speedUpdate.samples;

              prev.rawTo = to;
              prev.fallbackTarget = newStopPos;
              prev.stopPos = newStopPos;
              prev.stopAnchor = newStopAnchor;
              prev.observedAtMs = routeObsMs;
              prev.lastPollObsMs = routeObsMs;
              prev.stallCount = 0;
              prev.maxForwardM = 0;
              prev.lastMovedWallMs = nowWallMs;
              prev.consecutiveSamePolls = 0;
              prev.reachedEndWallMs = null;
              prev.snappedToRoad = Boolean(snapped);

              // 아직 도로 앵커가 없던 경우(폴리라인 지연 로드)만 현재 위치를 도로에 안착시킨다.
              // 이미 도로 위를 주행 중이면 탄성 속도 제어기가 물리 속도·가감속 한계 내에서 부드럽게 합류한다.
              if (hasSegs && newStopAnchor && !prev.anchor) {
                const trafficFactor = sampleTrafficSpeedFactor(newStopPos, trafficGridRef.current);
                const cal = computeCalibratedBusPos({
                  segs: segs!,
                  stopPos: newStopPos,
                  anchor: newStopAnchor,
                  preferredHeading: prev.preferredHeading,
                  observedAtMs: routeObsMs,
                  nowWallMs,
                  speedMps: prev.speedMps,
                  category: prev.category,
                  stateCd,
                  stopGapM: prev.stopGapM,
                  stallCount: 0,
                  trafficFactor,
                });
                prev.shown = cal.pos;
                prev.heading = cal.heading;
                prev.anchor = cal.anchor;
                prev.maxForwardM = cal.forwardM;
                prev.lastFrameMs = now;
              }
            } else {
              // 동일 정류소 유지: 신규 상류 폴링에서도 이동이 없으면 정체 카운트만 완만히 올리고
              // 이미 도달한 maxForwardM 뒤로 되감지 않아 도로 위 급정지(멈춤) 현상을 차단한다.
              if (routeObsMs > prev.lastPollObsMs + 5_000) {
                prev.lastPollObsMs = routeObsMs;
                prev.stallCount = Math.min(6, prev.stallCount + 1);
                prev.consecutiveSamePolls += 1;
              }
              // 차고지·종점 장기 정차 또는 멈춘 고스트 단말 차량은 한참 뒤 갑자기 사라지지 않도록 조기 정리
              if (
                prev.consecutiveSamePolls >= GHOST_PARKED_POLLS &&
                nowWallMs - prev.lastMovedWallMs >= GHOST_PARKED_MS
              ) {
                marks.delete(key);
                keep.delete(key);
                continue;
              }
              if (hasSegs && !prev.snappedToRoad) {
                // 노선 폴리라인이 버스 위치보다 늦게 도착한 경우 즉시 도로 차선과 지연 보정 좌표에 안착
                const snapped = snapWithHeading(segs!, prev.rawTo, prev.preferredHeading);
                if (snapped) {
                  const trafficFactor = sampleTrafficSpeedFactor(snapped.pos, trafficGridRef.current);
                  const cal = computeCalibratedBusPos({
                    segs: segs!,
                    stopPos: snapped.pos,
                    anchor: snapped.anchor,
                    preferredHeading: prev.preferredHeading,
                    observedAtMs: prev.observedAtMs,
                    nowWallMs,
                    speedMps: prev.speedMps,
                    category: prev.category,
                    stateCd: prev.stateCd,
                    stopGapM: prev.stopGapM,
                    stallCount: prev.stallCount,
                    trafficFactor,
                    minForwardM: prev.maxForwardM,
                  });
                  prev.stopPos = snapped.pos;
                  prev.stopAnchor = snapped.anchor;
                  prev.fallbackTarget = cal.pos;
                  prev.shown = cal.pos;
                  prev.heading = cal.heading;
                  prev.anchor = cal.anchor;
                  prev.maxForwardM = Math.max(prev.maxForwardM, cal.forwardM);
                  prev.snappedToRoad = true;
                  prev.lastFrameMs = now;
                }
              }
            }
          }
        }
      }
    }

    for (const [k, item] of marks.entries()) {
      if (!p.activeLayers.transit) {
        marks.delete(k);
        continue;
      }
      if (!keep.has(k)) {
        // 경계 말단에 도달했거나 정차 중이던 버스는 즉시 제거하고,
        // 시내 정상 주행 중 일시 누락된 차량만 최대 24초(1폴링 유예) 부드럽게 관성 주행한다.
        if (item.reachedEndWallMs != null || item.consecutiveSamePolls >= 2) {
          marks.delete(k);
        } else if (item.missedSinceWallMs == null) {
          item.missedSinceWallMs = nowWallMs;
        } else if (nowWallMs - item.missedSinceWallMs >= GRACE_COAST_MS) {
          marks.delete(k);
        }
      }
    }

    const renderVehiclesFrame = (perfNow: number): boolean => {
      const m = mapRef.current;
      if (!m || !readyRef.current) return false;
      const cur = latestRef.current;
      const batch: Vehicle3DBatch = { shadows: [], extrusions: [], labels: [] };
      const frameWallMs = Date.now();
      let anyBusMoving = false;

      if (cur.activeLayers.transit) {
        const z = m.getZoom();
        const zoomScale = Math.max(0.95, Math.min(3.6, Math.pow(2, 15.6 - z) * 0.95));
        const compactFleet = marks.size > 35 && z < 15.2;
        const trafficGrid = trafficGridRef.current;
        const toEvict: string[] = [];

        for (const [key, item] of marks.entries()) {
          // 1회 폴링 누락 유예 만료 시 깔끔히 제거
          if (item.missedSinceWallMs != null && frameWallMs - item.missedSinceWallMs >= GRACE_COAST_MS) {
            toEvict.push(key);
            continue;
          }

          const segs = cur.busPaths[item.routeId];
          const hasSegs = Boolean(segs && segs.length > 0);
          const dtSec = Math.max(0.016, Math.min(0.45, (perfNow - item.lastFrameMs) / 1000));
          item.lastFrameMs = perfNow;

          const trafficFactor = sampleTrafficSpeedFactor(item.shown, trafficGrid);

          if (hasSegs && item.stopAnchor && item.anchor) {
            // 단일 연속 탄성 속도 제어: maxForwardM 하한으로 목표 되감기(급정지 멈춤)를 원천 차단
            const cal = computeCalibratedBusPos({
              segs: segs!,
              stopPos: item.stopPos,
              anchor: item.stopAnchor,
              preferredHeading: item.preferredHeading,
              observedAtMs: item.observedAtMs,
              nowWallMs: frameWallMs,
              speedMps: item.speedMps,
              category: item.category,
              stateCd: item.stateCd,
              stopGapM: item.stopGapM,
              stallCount: item.stallCount,
              trafficFactor,
              minForwardM: item.maxForwardM,
            });
            item.maxForwardM = Math.max(item.maxForwardM, cal.forwardM);

            // 노선 의왕 구간 말단(시 경계)에 도달한 채 26초 이상 새 정류소가 없으면 시외 이탈로 정리
            if (cal.reachedEnd) {
              if (item.reachedEndWallMs == null) {
                item.reachedEndWallMs = frameWallMs;
              } else if (frameWallMs - item.reachedEndWallMs >= BORDER_EXIT_EVICT_MS) {
                toEvict.push(key);
                continue;
              }
            } else {
              item.reachedEndWallMs = null;
            }

            const step = stepElasticBusPhysics({
              segs: segs!,
              currentAnchor: item.anchor,
              currentPos: item.shown,
              currentHeading: item.heading,
              currentSpeedMps: item.curSpeedMps,
              targetAnchor: cal.anchor,
              targetPos: cal.pos,
              targetHeading: cal.heading,
              targetSaturated: cal.saturated,
              cruiseSpeedMps: item.speedMps,
              trafficFactor,
              category: item.category,
              dtSec,
            });
            item.shown = step.pos;
            item.heading = step.snapped
              ? step.heading
              : stepAngleDeg(item.heading, step.heading, 200 * dtSec);
            item.anchor = step.anchor;
            item.curSpeedMps = step.speedMps;
            // 정류소 승하차 체류(stateCd=1) 중인 버스도 체류 종료 후 즉시 재출발하도록 루프 유지
            const inDwell = item.stateCd === 1 && frameWallMs - item.observedAtMs < 10_000;
            if (step.moving || inDwell) {
              anyBusMoving = true;
            }
          } else {
            // 도로 폴리라인이 아직 없는 예외 노선 폴백:
            // 장거리(>55m)는 건물을 사선으로 가로지르지 않도록 즉시 목표 정류소에 안착하고,
            // 근거리(<=55m) 이동 시에는 실제 이동 벡터(bearingDeg)와 차체 각도를 일치시켜 게걸음 사선 주행을 차단한다.
            const directDist = distM(item.shown, item.fallbackTarget);
            if (directDist > 55) {
              item.shown = item.fallbackTarget;
              if (item.preferredHeading != null) item.heading = item.preferredHeading;
              item.curSpeedMps = 0;
            } else if (directDist > 1.2) {
              const capV = Math.min(12, maxPhysicalSpeedMps(item.category));
              const stepM = Math.min(directDist, capV * dtSec);
              const ratio = stepM / directDist;
              const nextPos: LatLng = [
                item.shown[0] + (item.fallbackTarget[0] - item.shown[0]) * ratio,
                item.shown[1] + (item.fallbackTarget[1] - item.shown[1]) * ratio,
              ];
              const moveHeading = bearingDeg(item.shown, nextPos);
              item.heading = stepAngleDeg(item.heading, moveHeading, 200 * dtSec);
              item.shown = nextPos;
              if (directDist - stepM > 1.0) {
                anyBusMoving = true;
              }
            }
          }

          appendBus3D(
            batch,
            {
              key,
              routeId: item.routeId,
              routeName: item.routeName,
              category: item.category,
              lat: item.shown[0],
              lng: item.shown[1],
              heading: item.heading,
              crowded: item.crowded,
              lowPlate: item.lowPlate,
              nodeName: item.nodeName,
              underground: isPointInRoadUnderpass(item.shown[0], item.shown[1]),
            },
            zoomScale,
            compactFleet,
          );
        }

        for (const k of toEvict) marks.delete(k);

        if (!subwaySyncRef.current) subwaySyncRef.current = new SubwayTrackSync();
        const subNowMs = Date.now();
        appendSubwayTrains3D(batch, cur.subway, subNowMs, zoomScale, subwaySyncRef.current);

        // 의왕역 1호선 배지 도착시간을 3D 열차 실제 선로 위치와 2초 주기로 실시간 동기화
        if (subwayEtaSpanRef.current && subNowMs - lastSubwayBadgeMsRef.current >= 2_000) {
          lastSubwayBadgeMsRef.current = subNowMs;
          const nextText = formatSubwayBadgeEtaText(
            cur.subway,
            subNowMs,
            subwaySyncRef.current.getNextArrivalEtaSec("up"),
            subwaySyncRef.current.getNextArrivalEtaSec("down"),
          );
          if (subwayEtaSpanRef.current.textContent !== nextText) {
            subwayEtaSpanRef.current.textContent = nextText;
            subwayEtaSpanRef.current.style.display = nextText ? "" : "none";
          }
        }
      }

      const shadowSrc = m.getSource("vehicles-shadow-src") as GeoJSONSource | undefined;
      const extrudeSrc = m.getSource("vehicles-3d-src") as GeoJSONSource | undefined;
      const labelSrc = m.getSource("vehicles-labels-src") as GeoJSONSource | undefined;
      if (shadowSrc) shadowSrc.setData({ type: "FeatureCollection", features: batch.shadows });
      if (extrudeSrc) extrudeSrc.setData({ type: "FeatureCollection", features: batch.extrusions });
      if (labelSrc) labelSrc.setData({ type: "FeatureCollection", features: batch.labels });

      // ── 의왕시 관내 상공 실시간 항공기 60fps 항적 보간 + 고도 그림자 시차 렌더 ──
      const trailFeatures: GeoJSON.Feature[] = [];
      const airShadowFeatures: GeoJSON.Feature[] = [];
      const airIconFeatures: GeoJSON.Feature[] = [];
      const liveFlights = cur.activeLayers.flights ? (cur.aircraft ?? []) : [];

      if (liveFlights.length > 0) {
        const pitchRatio = Math.sin((m.getPitch() * Math.PI) / 180);
        const cel = celestialSceneRef.current;
        const shRad = ((cel?.shadowBearingDeg ?? 315) * Math.PI) / 180;
        const shRatio = Math.min(2.6, Math.max(0.45, (cel?.shadowLengthRatio ?? 1.4) * 0.65));
        for (const a of liveFlights) {
          const dtFlight = Math.max(0, Math.min(35, (frameWallMs - a.observedAt) / 1000));
          const speedMps = (a.speedKmh * 1000) / 3600;
          const rad = (a.heading * Math.PI) / 180;
          const cosLat = Math.max(0.2, Math.cos((a.lat * Math.PI) / 180));
          const curLat = a.lat + (Math.cos(rad) * speedMps * dtFlight) / 111_132;
          const curLng = a.lng + (Math.sin(rad) * speedMps * dtFlight) / (111_320 * cosLat);

          // 실시간 태양 방위·고도와 항공기 고도(altM)에 따른 지면 투사 그림자 오프셋
          const altNorm = Math.min(1, Math.max(0.14, a.altM / 9_000));
          const shadowDistM = (180 + 260 * altNorm * (0.65 + pitchRatio * 0.45)) * shRatio;
          const shadowLat = curLat + (Math.cos(shRad) * shadowDistM) / 111_132;
          const shadowLng = curLng + (Math.sin(shRad) * shadowDistM) / (111_320 * cosLat);

          // 뒤쪽 비행운 항적 (~1.6km)
          const trailM = Math.min(2_200, Math.max(900, speedMps * 12));
          const tailLat = curLat - (Math.cos(rad) * trailM) / 111_132;
          const tailLng = curLng - (Math.sin(rad) * trailM) / (111_320 * cosLat);
          trailFeatures.push({
            type: "Feature",
            geometry: {
              type: "LineString",
              coordinates: [
                [tailLng, tailLat],
                [curLng, curLat],
              ],
            },
            properties: { icao: a.icao, segKind: "past" },
          });

          // 의왕 진입 예정 항공기는 전방 예상 항로도 점선으로 미리 표시
          if (!a.inUiwang) {
            const leadM = Math.min(3_200, Math.max(1_400, speedMps * 18));
            const leadLat = curLat + (Math.cos(rad) * leadM) / 111_132;
            const leadLng = curLng + (Math.sin(rad) * leadM) / (111_320 * cosLat);
            trailFeatures.push({
              type: "Feature",
              geometry: {
                type: "LineString",
                coordinates: [
                  [curLng, curLat],
                  [leadLng, leadLat],
                ],
              },
              properties: { icao: a.icao, segKind: "future" },
            });
          }

          airShadowFeatures.push({
            type: "Feature",
            geometry: { type: "Point", coordinates: [shadowLng, shadowLat] },
            properties: { icao: a.icao, heading: a.heading },
          });

          const vArrow =
            a.verticalStatus === "climbing"
              ? " ↗"
              : a.verticalStatus === "descending"
                ? " ↘"
                : "";
          const altKm = a.altM >= 1000 ? `${(a.altM / 1000).toFixed(1)}km` : `${a.altM}m`;
          const shortAirline =
            a.airline && a.airline !== "민간/국제 항공편" && a.airline !== "국내 등록 항공기"
              ? a.airline.replace(/항공$/, "")
              : "";
          const label = shortAirline
            ? `${shortAirline} ${a.callsign}\n${altKm}${vArrow}`
            : `${a.callsign}\n${altKm}${vArrow}`;

          airIconFeatures.push({
            type: "Feature",
            geometry: { type: "Point", coordinates: [curLng, curLat] },
            properties: {
              icao: a.icao,
              callsign: a.callsign,
              airline: a.airline,
              altM: a.altM,
              speedKmh: a.speedKmh,
              inUiwang: a.inUiwang,
              heading: a.heading,
              label,
            },
          });
        }
      }

      const trailSrc = m.getSource("aircraft-trail-src") as GeoJSONSource | undefined;
      const airShSrc = m.getSource("aircraft-shadow-src") as GeoJSONSource | undefined;
      const airIcSrc = m.getSource("aircraft-icon-src") as GeoJSONSource | undefined;
      if (trailSrc) trailSrc.setData({ type: "FeatureCollection", features: trailFeatures });
      if (airShSrc) airShSrc.setData({ type: "FeatureCollection", features: airShadowFeatures });
      if (airIcSrc) airIcSrc.setData({ type: "FeatureCollection", features: airIconFeatures });

      return anyBusMoving || liveFlights.length > 0;
    };

    renderVehiclesRef.current = () => {
      renderVehiclesFrame(performance.now());
    };

    // 즉시 1프레임 갱신
    const initiallyMoving = renderVehiclesFrame(now);
    lastVehicleDrawRef.current = now;

    const hasSubwayData = (s: SubwayPayload | null) =>
      Boolean(
        s &&
          ((s.trains && s.trains.length > 0) ||
            s.up.length > 0 ||
            s.down.length > 0),
      );
    const hasLiveSubway = Boolean(
      p.activeLayers.transit && (hasSubwayData(p.subway) || subwaySyncRef.current?.hasActive()),
    );
    const hasLiveFlights = Boolean(p.activeLayers.flights && (p.aircraft?.length ?? 0) > 0);

    if (
      (!p.activeLayers.transit && !hasLiveFlights) ||
      (!initiallyMoving && !hasLiveSubway && !hasLiveFlights)
    ) {
      if (busRafRef.current != null) {
        cancelAnimationFrame(busRafRef.current);
        busRafRef.current = null;
      }
      return;
    }

    // 이동 중인 3D 버스 · 1호선 전동차 · 의왕 상공 항공기가 있으면 GPU 애니메이션 루프 가동
    if (busRafRef.current == null) {
      const tick = (t: number) => {
        const cur = latestRef.current;
        const flightsActive = Boolean(cur.activeLayers.flights && (cur.aircraft?.length ?? 0) > 0);
        if ((!cur.activeLayers.transit && !flightsActive) || !readyRef.current) {
          busRafRef.current = null;
          return;
        }
        const subwayActive = Boolean(
          cur.activeLayers.transit &&
            (hasSubwayData(cur.subway) || subwaySyncRef.current?.hasActive()),
        );
        const minInterval = busMarksRef.current.size > 40 ? 95 : 55;
        if (t - lastVehicleDrawRef.current < minInterval) {
          busRafRef.current = requestAnimationFrame(tick);
          return;
        }
        lastVehicleDrawRef.current = t;
        const stillMoving = renderVehiclesFrame(t);
        busRafRef.current =
          stillMoving || subwayActive || flightsActive ? requestAnimationFrame(tick) : null;
      };
      busRafRef.current = requestAnimationFrame(tick);
    }
  };

  // 품질·조명·환경·레이어 가시성·지하 투시(X-Ray)·적설 설경 변경 반영
  useEffect(() => {
    if (!mapReady) return;
    applyQualityAndEnv();
  }, [
    mapReady,
    quality,
    lightingMood,
    activeLayers.buildings,
    activeLayers.terrain,
    activeLayers.weatherFx,
    activeLayers.underpasses,
    airGrade,
    weatherPrecip,
    weatherNow?.sky,
    weatherNow?.precipitation,
    dimOutside,
  ]);

  // 보는 내내 태양·달 위치와 일출·일몰 조명이 실시간 경과에 따라 움직이도록 60초마다 재동기화
  useEffect(() => {
    if (!mapReady) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) applyQualityAndEnv();
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [mapReady]);

  // 디지털 트윈: 간선도로와 (켜져 있으면) 소통선 위로 빛줄기를 흘린다. 트윈일 때만 돈다
  useEffect(() => {
    if (!mapReady || lightingMood !== "twin") return;
    const layers = activeLayers.traffic ? ["twin-road-flow", "traffic-flow"] : ["twin-road-flow"];
    let frame = 0;
    const timer = window.setInterval(() => {
      const map = mapRef.current;
      if (!map || document.hidden) return;
      frame = (frame + 1) % FLOW_DASH_FRAMES.length;
      for (const id of layers) {
        if (map.getLayer(id)) map.setPaintProperty(id, "line-dasharray", FLOW_DASH_FRAMES[frame]);
      }
    }, FLOW_FRAME_MS);
    return () => window.clearInterval(timer);
  }, [mapReady, lightingMood, activeLayers.traffic]);

  // 미래 철도망(GTX-C·인동선·월판선) · 지하 투시(X-Ray) · 개발지구 · 등산/산책로 가시성 및 선택 강조 동기화
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    // 지하 투시(X-Ray) 모드에서는 대심도 미래철도망(GTX-C·인동선·월판선)도 함께 투시한다
    const railVis =
      activeLayers.futureRail || activeLayers.underpasses ? "visible" : "none";
    for (const lid of [
      "future-rail-glow",
      "future-rail-casing",
      "future-rail-line",
      "future-rail-station-halo",
      "future-rail-stations-dots",
      "future-rail-stations-labels",
    ]) {
      if (map.getLayer(lid)) map.setLayoutProperty(lid, "visibility", railVis);
    }

    const trailVis = activeLayers.trails ? "visible" : "none";
    for (const lid of [
      "trails-casing",
      "trails-line",
      "trails-anchors-halo",
      "trails-anchors-dots",
      "trails-anchors-labels",
    ]) {
      if (map.getLayer(lid)) map.setLayoutProperty(lid, "visibility", trailVis);
    }

    const devZonesVis = activeLayers.devZones ? "visible" : "none";
    for (const lid of [
      "dev-zones-fill",
      "dev-zones-glow",
      "dev-zones-outline",
      "dev-zones-anchors-halo",
      "dev-zones-anchors-dots",
      "dev-zones-anchors-labels",
    ]) {
      if (map.getLayer(lid)) map.setLayoutProperty(lid, "visibility", devZonesVis);
    }

    const underpassesVis = activeLayers.underpasses ? "visible" : "none";
    for (const lid of [
      "underpasses-glow",
      "underpasses-casing",
      "underpasses-line",
      "underpasses-anchors-halo",
      "underpasses-anchors-dots",
      "underpasses-anchors-labels",
    ]) {
      if (map.getLayer(lid)) map.setLayoutProperty(lid, "visibility", underpassesVis);
    }

    const floodLevel = getUnderpassFloodStatus(weatherNow).level;
    const portals = buildUnderpassPortals3DGeoJSON(
      selectedUnderpassId,
      Boolean(activeLayers.underpasses),
    );
    (map.getSource("underpasses-lines-src") as GeoJSONSource | undefined)?.setData(
      buildUnderpassLinesGeoJSON(selectedUnderpassId, floodLevel),
    );
    (map.getSource("underpasses-portals-3d-src") as GeoJSONSource | undefined)?.setData(
      portals.structures,
    );
    (map.getSource("underpasses-throats-src") as GeoJSONSource | undefined)?.setData(
      portals.throats,
    );
    (map.getSource("underpasses-anchors-src") as GeoJSONSource | undefined)?.setData(
      buildUnderpassAnchorsGeoJSON(selectedUnderpassId, floodLevel),
    );

    (map.getSource("future-rail-lines-src") as GeoJSONSource | undefined)?.setData(
      buildFutureRailLinesGeoJSON(selectedFutureRailLineId),
    );
    (map.getSource("future-rail-stations-src") as GeoJSONSource | undefined)?.setData(
      buildFutureRailStationsGeoJSON(selectedFutureRailStationId),
    );
    (map.getSource("trails-lines-src") as GeoJSONSource | undefined)?.setData(
      buildTrailsLinesGeoJSON(selectedTrailId),
    );
    (map.getSource("trails-anchors-src") as GeoJSONSource | undefined)?.setData(
      buildTrailAnchorsGeoJSON(selectedTrailId),
    );
    (map.getSource("dev-zones-polys-src") as GeoJSONSource | undefined)?.setData(
      buildDevZonesPolygonsGeoJSON(selectedDevZoneId),
    );
    (map.getSource("dev-zones-anchors-src") as GeoJSONSource | undefined)?.setData(
      buildDevZonesAnchorsGeoJSON(selectedDevZoneId),
    );

    const resolvedMood = resolveLightingMood(lightingMood);
    const isDark =
      activeLayers.underpasses || resolvedMood === "night" || resolvedMood === "twin";
    const halo = isDark ? "rgba(15, 23, 42, 0.94)" : "rgba(255, 255, 255, 0.96)";
    if (map.getLayer("future-rail-stations-labels")) {
      map.setPaintProperty(
        "future-rail-stations-labels",
        "text-color",
        isDark ? "#f8fafc" : (["get", "color"] as ExpressionSpecification),
      );
      map.setPaintProperty("future-rail-stations-labels", "text-halo-color", halo);
    }
    if (map.getLayer("trails-anchors-labels")) {
      map.setPaintProperty("trails-anchors-labels", "text-color", isDark ? "#ecfdf5" : "#065f46");
      map.setPaintProperty("trails-anchors-labels", "text-halo-color", halo);
    }
    if (map.getLayer("dev-zones-anchors-labels")) {
      map.setPaintProperty(
        "dev-zones-anchors-labels",
        "text-color",
        isDark ? "#fdf2f8" : (["get", "color"] as ExpressionSpecification),
      );
      map.setPaintProperty("dev-zones-anchors-labels", "text-halo-color", halo);
    }
  }, [
    mapReady,
    activeLayers.futureRail,
    activeLayers.trails,
    activeLayers.devZones,
    activeLayers.underpasses,
    selectedFutureRailLineId,
    selectedFutureRailStationId,
    selectedTrailId,
    selectedDevZoneId,
    selectedUnderpassId,
    weatherNow,
    lightingMood,
  ]);

  // 공공데이터 소스 갱신 반영
  useEffect(() => {
    if (!mapReady) return;
    syncDataLayers();
  }, [
    mapReady,
    places,
    incidents,
    busStops,
    medicalOpen,
    emergencyRooms,
    trackedRoutePath,
    landmarks,
    evStations,
    shelters,
    libraries,
    factories,
    localCurrency,
    subway,
    trafficSegments,
    me,
    cctvs,
    activeDong,
    dongFactoryCounts,
    dongEvCounts,
    selectedPlaceId,
    activeLayers,
    dong3dMetric,
    pickedBuilding,
  ]);

  // 실시간 3D 버스 · 1호선 전동차 · 의왕 상공 항공기 위치·경로 갱신 반영
  useEffect(() => {
    if (!mapReady) return;
    syncTransit3D();
  }, [mapReady, busPositions, busPaths, subway, aircraft, activeLayers.transit, activeLayers.flights]);

  // WASD 키보드 네비게이션 (한글 IME 무관하게 물리 키코드 KeyW/A/S/D 지원, Q/E 시점 회전, Shift 고속 이동)
  useEffect(() => {
    if (!mapReady) return;
    const pressed = new Set<string>();
    let rafId: number | null = null;
    let lastMs = 0;
    let vx = 0;
    let vy = 0;
    let vRot = 0;

    const NAV_CODES = new Set([
      "KeyW",
      "KeyA",
      "KeyS",
      "KeyD",
      "KeyQ",
      "KeyE",
      "ShiftLeft",
      "ShiftRight",
    ]);

    const isEditableTarget = (target: EventTarget | null): boolean => {
      const el = (target instanceof HTMLElement ? target : document.activeElement) as HTMLElement | null;
      if (!el) return false;
      const tag = el.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
      if (el.isContentEditable) return true;
      const role = el.getAttribute("role");
      return role === "textbox" || role === "searchbox" || role === "combobox";
    };

    const tick = (now: number) => {
      const map = mapRef.current;
      if (!map || !readyRef.current) {
        rafId = null;
        return;
      }
      const dt = lastMs > 0 ? Math.max(0.004, Math.min(0.05, (now - lastMs) / 1000)) : 0.016;
      lastMs = now;

      let ix = 0;
      let iy = 0;
      if (pressed.has("KeyW")) iy -= 1;
      if (pressed.has("KeyS")) iy += 1;
      if (pressed.has("KeyA")) ix -= 1;
      if (pressed.has("KeyD")) ix += 1;

      const len = Math.hypot(ix, iy);
      if (len > 0) {
        ix /= len;
        iy /= len;
      }

      const boost = pressed.has("ShiftLeft") || pressed.has("ShiftRight") ? 1.85 : 1;
      const pitchBoost = 1 + (map.getPitch() / 64) * 0.25;
      const baseSpeed = 520 * boost * pitchBoost;

      const targetVx = ix * baseSpeed;
      const targetVy = iy * baseSpeed;
      const rotDir = (pressed.has("KeyE") ? 1 : 0) - (pressed.has("KeyQ") ? 1 : 0);
      const targetVRot = rotDir * 58 * (boost > 1 ? 1.4 : 1);

      const alpha = 1 - Math.exp(-15 * dt);
      vx += (targetVx - vx) * alpha;
      vy += (targetVy - vy) * alpha;
      vRot += (targetVRot - vRot) * alpha;

      const moving = Math.hypot(vx, vy) > 1.2;
      const rotating = Math.abs(vRot) > 0.25;

      if (moving) {
        map.panBy([vx * dt, vy * dt], { animate: false });
      }
      if (rotating) {
        map.setBearing(map.getBearing() + vRot * dt);
      }

      const anyActiveKey =
        pressed.has("KeyW") ||
        pressed.has("KeyA") ||
        pressed.has("KeyS") ||
        pressed.has("KeyD") ||
        pressed.has("KeyQ") ||
        pressed.has("KeyE");

      if (anyActiveKey || moving || rotating) {
        rafId = requestAnimationFrame(tick);
      } else {
        vx = 0;
        vy = 0;
        vRot = 0;
        rafId = null;
        lastMs = 0;
      }
    };

    const startLoop = () => {
      if (rafId == null) {
        lastMs = performance.now();
        rafId = requestAnimationFrame(tick);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (!NAV_CODES.has(e.code)) return;
      if (isEditableTarget(e.target)) return;

      const isMoveKey = e.code !== "ShiftLeft" && e.code !== "ShiftRight";
      if (isMoveKey) {
        // 스크롤·버튼 기본 동작 간섭 없이 지도를 부드럽게 이동
        e.preventDefault();
        mapRef.current?.stop();
      }
      pressed.add(e.code);
      if (isMoveKey) startLoop();
    };

    const onKeyUp = (e: KeyboardEvent) => {
      pressed.delete(e.code);
    };

    const resetKeys = () => {
      pressed.clear();
    };

    const onVisibility = () => {
      if (document.hidden) pressed.clear();
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", resetKeys);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      if (rafId != null) cancelAnimationFrame(rafId);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", resetKeys);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [mapReady]);

  // ── 5. 외부 카메라 이동 명령 동기화 (center / level / fitBounds / focusTarget / preset / angle) ──
  const viewPadding = () =>
    window.innerWidth >= 640
      ? {
          top: 112,
          left: sheetRef.current ? 384 : 32,
          right: 56,
          bottom: 44,
        }
      : {
          top: 138,
          left: 16,
          right: 16,
          bottom: sheetRef.current ? Math.round(window.innerHeight * 0.4) : 48,
        };

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    const own = ownViewRef.current;
    if (
      own &&
      Math.abs(own.lat - center.lat) < 0.0005 &&
      Math.abs(own.lng - center.lng) < 0.0005 &&
      own.level === level
    ) {
      return;
    }
    map.easeTo({
      center: [center.lng, center.lat],
      zoom: kakaoLevelToZoom(level),
      duration: 420,
    });
  }, [center.lat, center.lng, level]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current || !fitBounds) return;
    const isFullCity =
      Math.abs(fitBounds.minLat - UIWANG_BBOX.minLat) < 0.001 &&
      Math.abs(fitBounds.maxLat - UIWANG_BBOX.maxLat) < 0.001 &&
      Math.abs(fitBounds.minLng - UIWANG_BBOX.minLng) < 0.001 &&
      Math.abs(fitBounds.maxLng - UIWANG_BBOX.maxLng) < 0.001;
    if (isFullCity) {
      const target = solveTightUiwangCamera(
        map,
        cityFillPadding(sheetRef.current),
        42,
        -16,
        solvingCameraRef,
        false,
      );
      map.flyTo({
        ...target,
        padding: { top: 0, right: 0, bottom: 0, left: 0 },
        duration: 720,
        essential: true,
      });
    } else {
      map.fitBounds(
        [
          [fitBounds.minLng, fitBounds.minLat],
          [fitBounds.maxLng, fitBounds.maxLat],
        ],
        {
          padding: viewPadding(),
          maxZoom: 16.4,
          duration: 650,
        },
      );
    }
    map.once("moveend", () => {
      const c = map.getCenter();
      const lv = zoomToKakaoLevel(map.getZoom());
      ownViewRef.current = { lat: c.lat, lng: c.lng, level: lv };
      latestRef.current.onViewFitted({ lat: c.lat, lng: c.lng }, lv);
    });
  }, [fitBounds]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current || !focusTarget) return;
    const targetPitch = focusTarget.pitch ?? Math.max(52, Math.round(map.getPitch()));
    map.flyTo({
      center: [focusTarget.lng, focusTarget.lat],
      zoom: focusTarget.zoom,
      pitch: targetPitch,
      padding: viewPadding(),
      duration: 780,
      essential: true,
    });
    map.once("moveend", () => {
      const c = map.getCenter();
      const lv = zoomToKakaoLevel(map.getZoom());
      ownViewRef.current = { lat: c.lat, lng: c.lng, level: lv };
      latestRef.current.onViewFitted({ lat: c.lat, lng: c.lng }, lv);
    });
  }, [focusTarget]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current || !cameraPreset) return;
    const { preset } = cameraPreset;
    if (preset.id === "city") {
      const target = solveTightUiwangCamera(
        map,
        cityFillPadding(sheetRef.current),
        preset.pitch,
        preset.bearing,
        solvingCameraRef,
        false,
      );
      map.flyTo({
        ...target,
        padding: { top: 0, right: 0, bottom: 0, left: 0 },
        duration: 950,
        essential: true,
      });
      return;
    }
    map.flyTo({
      center: [preset.lng, preset.lat],
      zoom: preset.zoom,
      pitch: preset.pitch,
      bearing: preset.bearing,
      padding: viewPadding(),
      duration: 1050,
      essential: true,
    });
  }, [cameraPreset]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current || !cameraCommand) return;
    if (cameraCommand.kind === "pitch" && cameraCommand.value != null) {
      map.easeTo({ pitch: cameraCommand.value, duration: 420 });
    } else if (cameraCommand.kind === "resetNorth") {
      map.easeTo({ bearing: 0, duration: 420 });
    }
  }, [cameraCommand]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    const t = setTimeout(() => map.resize(), 180);
    return () => clearTimeout(t);
  }, [sheetOpen]);

  const xrayFlood = activeLayers.underpasses ? getUnderpassFloodStatus(weatherNow) : null;

  return (
    <div className="relative h-full w-full">
      <div
        ref={containerRef}
        className="h-full w-full"
        aria-label="의왕시 3D 인터랙티브 지도"
      />
      <div aria-hidden className="city-lens" />
      <UiwangWeatherOverlay
        map={mapInstance}
        enabled={activeLayers.weatherFx && !activeLayers.underpasses}
        weather={weatherNow ?? null}
        resolvedMood={
          // 날씨 연출은 트윈·X-Ray를 밤과 같이 그린다
          activeLayers.underpasses || resolveLightingMood(lightingMood) === "twin"
            ? "night"
            : resolveLightingMood(lightingMood)
        }
        lightingMood={lightingMood}
        sheetOpen={sheetOpen}
      />
      {activeLayers.underpasses && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none absolute inset-x-0 top-[calc(134px+env(safe-area-inset-top,0px))] z-20 flex justify-center px-3 sm:top-[108px]"
        >
          <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 rounded-full border border-cyan-400/35 bg-slate-950/82 px-3.5 py-1.5 text-[11px] font-bold text-cyan-50 shadow-lg backdrop-blur-md">
            <span className="inline-flex items-center gap-1.5 font-extrabold text-cyan-300">
              <span className="h-2 w-2 animate-pulse rounded-full bg-cyan-400" aria-hidden />
              지하 투시 X-Ray
            </span>
            <span className="text-slate-400" aria-hidden>
              |
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-cyan-400" aria-hidden />
              지하차도 {UNDERPASS_COUNTS.underpass}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-sky-400" aria-hidden />
              터널 {UNDERPASS_COUNTS.tunnel}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-emerald-400" aria-hidden />
              지하보도 {UNDERPASS_COUNTS.pedestrian}
            </span>
            <span className="hidden items-center gap-1 sm:inline-flex">
              <span className="h-2 w-2 rounded-full bg-violet-400" aria-hidden />
              대심도 철도 3
            </span>
            {xrayFlood && xrayFlood.level !== "normal" && (
              <span className="rounded-full bg-amber-500/25 px-2 py-0.5 text-[10.5px] font-extrabold text-amber-300">
                {xrayFlood.label}
              </span>
            )}
          </div>
        </div>
      )}
      {hoverTip && (
        <div
          aria-hidden
          className="glass-elevated pointer-events-none absolute z-30 hidden max-w-[260px] -translate-x-1/2 -translate-y-full rounded-[var(--radius)] px-2.5 py-1.5 sm:block"
          style={{
            left: Math.max(120, hoverTip.x),
            top: Math.max(76, hoverTip.y - 14),
          }}
        >
          <div className="flex items-center gap-1.5">
            {hoverTip.accent && (
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full border border-black/20"
                style={{ background: hoverTip.accent }}
              />
            )}
            <p className="truncate text-[12px] font-extrabold leading-tight text-[var(--text)]">
              {hoverTip.title}
            </p>
          </div>
          {hoverTip.subtitle && (
            <p className="mt-0.5 truncate text-[10.5px] font-semibold leading-tight text-[var(--text-muted)]">
              {hoverTip.subtitle}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
