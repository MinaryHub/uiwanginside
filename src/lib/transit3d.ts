/**
 * 3D 실시간 대중교통(3D 버스 · 3D 수도권 1호선 전동차) 기하학 엔진.
 *
 * OpenFreeMap z14 벡터 타일에서 직접 추출한 경부선(1호선) 실측 선로 폴리라인과
 * 도로·선로 접선 방향에 정확히 정렬되는 WebGL fill-extrusion 3D 차량 모델을 생성한다.
 * DOM 마커 대신 단일 GPU GeoJSON 소스로 그려 수십 대의 버스와 6량 편성 열차가
 * 3D 건물 사이를 실제 경로를 따라 부드럽게 이동해도 60fps 를 유지한다.
 */

import { bearingDeg, type LatLng } from "./busPath";
import type { SubwayArrival, SubwayPayload } from "./types";

const METERS_PER_LAT = 111_132;
const METERS_PER_LNG = 88_650;

/**
 * 수도권 1호선(경부선) 의왕 구간 실측 선로 중심선 (북: 군포역 → 당정역 → 의왕역 → 남: 성균관대역).
 * OpenFreeMap z14 transportation(class=rail) 벡터 타일에서 추출해 3D 지도 선로와 100% 일치한다.
 */
export const LINE1_TRACK: LatLng[] = [
  [37.3536, 126.94846], // 군포역
  [37.35045, 126.94842],
  [37.34772, 126.94834],
  [37.34601, 126.94834],
  [37.34433, 126.94833], // 당정역
  [37.34164, 126.94837],
  [37.33984, 126.94839],
  [37.33593, 126.94835],
  [37.33495, 126.9483],
  [37.33346, 126.9482],
  [37.33101, 126.94785],
  [37.32974, 126.94809],
  [37.32763, 126.94772],
  [37.32472, 126.94785],
  [37.32391, 126.9478],
  [37.32151, 126.94816],
  [37.32083, 126.9482], // 의왕역
  [37.31924, 126.94812],
  [37.31802, 126.94826],
  [37.31515, 126.94856],
  [37.31413, 126.94934],
  [37.31092, 126.9511],
  [37.30838, 126.95301],
  [37.30738, 126.95385],
  [37.30427, 126.95835],
  [37.30162, 126.96209],
  [37.30046, 126.96965], // 성균관대역
];

export interface Line1StationNode {
  name: string;
  lat: number;
  lng: number;
  isUiwang?: boolean;
}

export const LINE1_STATIONS: Line1StationNode[] = [
  { name: "군포역", lat: 37.3536, lng: 126.94846 },
  { name: "당정역", lat: 37.34433, lng: 126.94833 },
  { name: "의왕역", lat: 37.32083, lng: 126.9482, isUiwang: true },
  { name: "성균관대역", lat: 37.30046, lng: 126.96965 },
];

function distM(a: LatLng, b: LatLng): number {
  return Math.hypot((a[0] - b[0]) * METERS_PER_LAT, (a[1] - b[1]) * METERS_PER_LNG);
}

/** 선로 각 꼭짓점의 누적 거리 (m) */
const LINE1_CUM_M: number[] = (() => {
  const out = [0];
  for (let i = 1; i < LINE1_TRACK.length; i++) {
    out.push(out[i - 1] + distM(LINE1_TRACK[i - 1], LINE1_TRACK[i]));
  }
  return out;
})();

export const LINE1_TOTAL_M = LINE1_CUM_M[LINE1_CUM_M.length - 1];
/** 의왕역의 선로 상 누적 거리 (index 16) */
export const UIWANG_STATION_M = LINE1_CUM_M[16];

/** 선로 누적 거리 d(m)에 해당하는 좌표와 남행(군포→성균관대) 기준 접선 방위각 */
export function sampleLine1(distanceM: number): { pos: LatLng; headingDown: number } | null {
  if (distanceM < 0 || distanceM > LINE1_TOTAL_M) return null;
  for (let i = 0; i < LINE1_CUM_M.length - 1; i++) {
    const d0 = LINE1_CUM_M[i];
    const d1 = LINE1_CUM_M[i + 1];
    if (distanceM <= d1 || i === LINE1_CUM_M.length - 2) {
      const span = d1 - d0;
      const t = span <= 0 ? 0 : Math.max(0, Math.min(1, (distanceM - d0) / span));
      const a = LINE1_TRACK[i];
      const b = LINE1_TRACK[i + 1];
      return {
        pos: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t],
        headingDown: bearingDeg(a, b),
      };
    }
  }
  return null;
}

/**
 * 중심 좌표·방위각(북=0° 시계방향)·길이(m)·폭(m)·전후/좌우 오프셋(m)으로
 * 정확히 회전된 GeoJSON 직사각형 링([lng, lat][])을 만든다.
 */
export function orientedBoxRing(
  lat: number,
  lng: number,
  headingDeg: number,
  lengthM: number,
  widthM: number,
  forwardOffsetM = 0,
  rightOffsetM = 0,
): [number, number][] {
  const rad = (headingDeg * Math.PI) / 180;
  const sinH = Math.sin(rad);
  const cosH = Math.cos(rad);
  // 진행 방향 단위벡터 (east=sinH, north=cosH), 오른쪽 단위벡터 (east=cosH, north=-sinH)
  const halfL = lengthM * 0.5;
  const halfW = widthM * 0.5;

  const corners: [number, number][] = [
    [forwardOffsetM + halfL, rightOffsetM - halfW],
    [forwardOffsetM + halfL, rightOffsetM + halfW],
    [forwardOffsetM - halfL, rightOffsetM + halfW],
    [forwardOffsetM - halfL, rightOffsetM - halfW],
  ];

  const ring: [number, number][] = corners.map(([f, r]) => {
    const eastM = f * sinH + r * cosH;
    const northM = f * cosH - r * sinH;
    return [lng + eastM / METERS_PER_LNG, lat + northM / METERS_PER_LAT];
  });
  ring.push(ring[0]);
  return ring;
}

/** 한국 버스 노선 분류·혼잡도에 맞춘 실제 도색 색상 */
export function busBodyColor(
  routeName: string,
  crowded?: number | null,
  category?: "city" | "village" | "express" | "airport",
): string {
  if (category === "village") return "#16a34a"; // 마을버스 초록
  if (category === "express") return "#dc2626"; // 광역·직행 빨강
  if (category === "airport") return "#d97706"; // 공항버스 앰버
  if (category === "city") return "#1c7ed6"; // 경기 시내 파랑
  if (crowded === 4) return "#e11d48"; // 매우혼잡 강조
  if (crowded === 3) return "#ea580c"; // 혼잡
  if (/^(M|G|P)\d|^3\d{3}|^4\d{2}|^7\d{2}|^3030|^441|^502|^777/.test(routeName)) {
    return "#dc2626"; // 광역·간선 빨강
  }
  if (/^0\d|마을/.test(routeName)) {
    return "#16a34a"; // 마을버스 초록
  }
  return "#1c7ed6"; // 경기 시내 파랑
}

export interface Bus3DInput {
  key: string;
  routeId: string;
  routeName: string;
  category?: "city" | "village" | "express" | "airport";
  lat: number;
  lng: number;
  heading: number;
  crowded?: number | null;
  lowPlate?: boolean;
  nodeName?: string;
}

export interface Vehicle3DBatch {
  shadows: GeoJSON.Feature[];
  extrusions: GeoJSON.Feature[];
  labels: GeoJSON.Feature[];
}

/**
 * 실시간 버스 1대를 실제 미니어처 3D 버스(그림자 + 차체 + 지붕 에어컨 + 전면 유리 + 노선 라벨)로 변환한다.
 * 도시 전체(150대+) 동시 렌더링 시에는 compact 모드로 하부 스커트를 생략해 폴리곤 수를 절감하면서도
 * 차체·전면유리·지붕 포드 실루엣을 그대로 유지한다.
 */
export function appendBus3D(
  batch: Vehicle3DBatch,
  b: Bus3DInput,
  zoomScale = 1,
  compact = false,
): void {
  const s = Math.max(0.85, Math.min(3.4, zoomScale));
  const L = (compact ? 13.8 : 15.8) * s;
  const W = (compact ? 4.6 : 5.2) * s;
  const H = 1.15 * s;
  const bodyColor = busBodyColor(b.routeName, b.crowded, b.category);

  const meta = {
    kind: "bus",
    routeId: b.routeId,
    routeName: b.routeName,
    nodeName: b.nodeName ?? "",
    key: b.key,
  };

  // 1) 노면 그림자
  batch.shadows.push({
    type: "Feature",
    properties: meta,
    geometry: {
      type: "Polygon",
      coordinates: [orientedBoxRing(b.lat, b.lng, b.heading, L * 1.08, W * 1.18, -0.5 * s, 0.7 * s)],
    },
  });

  // 2) 하부 휠베이스/범퍼 스커트 (근접 줌 또는 추적 모드)
  if (!compact) {
    batch.extrusions.push({
      type: "Feature",
      properties: { ...meta, color: "#1e293b", base: 0.2, height: 1.4 * H },
      geometry: {
        type: "Polygon",
        coordinates: [orientedBoxRing(b.lat, b.lng, b.heading, L * 0.96, W * 0.94)],
      },
    });
  }

  // 3) 메인 3D 버스 차체
  batch.extrusions.push({
    type: "Feature",
    properties: { ...meta, color: bodyColor, base: compact ? 0.5 * H : 1.1 * H, height: 4.9 * H },
    geometry: {
      type: "Polygon",
      coordinates: [orientedBoxRing(b.lat, b.lng, b.heading, L, W)],
    },
  });

  // 4) 파노라마 측면·전면 유리창 밴드 (근접 시 실제 버스 창문 실루엣 강조)
  if (!compact) {
    batch.extrusions.push({
      type: "Feature",
      properties: { ...meta, color: "#132238", base: 2.5 * H, height: 4.35 * H },
      geometry: {
        type: "Polygon",
        coordinates: [orientedBoxRing(b.lat, b.lng, b.heading, L * 0.88, W * 1.03, L * 0.03, 0)],
      },
    });
    // 전면 LED 헤드라이트 바
    batch.extrusions.push({
      type: "Feature",
      properties: { ...meta, color: "#fef08a", base: 1.35 * H, height: 2.1 * H },
      geometry: {
        type: "Polygon",
        coordinates: [orientedBoxRing(b.lat, b.lng, b.heading, L * 0.07, W * 0.9, L * 0.49, 0)],
      },
    });
    // 후면 테일램프 바
    batch.extrusions.push({
      type: "Feature",
      properties: { ...meta, color: "#ef4444", base: 1.45 * H, height: 2.15 * H },
      geometry: {
        type: "Polygon",
        coordinates: [orientedBoxRing(b.lat, b.lng, b.heading, L * 0.06, W * 0.88, -L * 0.49, 0)],
      },
    });
  } else {
    // 원거리 모드: 전면 유리창으로 주행 방향 명확화
    batch.extrusions.push({
      type: "Feature",
      properties: { ...meta, color: "#0f172a", base: 2.1 * H, height: 4.75 * H },
      geometry: {
        type: "Polygon",
        coordinates: [orientedBoxRing(b.lat, b.lng, b.heading, L * 0.16, W * 1.04, L * 0.44, 0)],
      },
    });
  }

  // 5) 지붕 에어컨·전기배터리 포드 (저상·전기버스는 이중 루프 포드로 구분)
  if (!compact && b.lowPlate) {
    batch.extrusions.push({
      type: "Feature",
      properties: { ...meta, color: "#f8fafc", base: 4.9 * H, height: 5.95 * H },
      geometry: {
        type: "Polygon",
        coordinates: [orientedBoxRing(b.lat, b.lng, b.heading, L * 0.34, W * 0.68, L * 0.16, 0)],
      },
    });
    batch.extrusions.push({
      type: "Feature",
      properties: { ...meta, color: "#e2e8f0", base: 4.9 * H, height: 5.85 * H },
      geometry: {
        type: "Polygon",
        coordinates: [orientedBoxRing(b.lat, b.lng, b.heading, L * 0.28, W * 0.64, -L * 0.24, 0)],
      },
    });
  } else {
    batch.extrusions.push({
      type: "Feature",
      properties: { ...meta, color: "#f8fafc", base: 4.9 * H, height: 6.0 * H },
      geometry: {
        type: "Polygon",
        coordinates: [orientedBoxRing(b.lat, b.lng, b.heading, L * 0.5, W * 0.66, -L * 0.04, 0)],
      },
    });
  }

  // 6) 상단 노선번호 라벨 (OpenFreeMap Noto Sans 폰트에 없는 이모지 제외해 404 방지)
  batch.labels.push({
    type: "Feature",
    properties: {
      ...meta,
      label: !compact && b.lowPlate ? `${b.routeName} 저상` : b.routeName,
      bg: bodyColor,
    },
    geometry: { type: "Point", coordinates: [b.lng, b.lat] },
  });
}

/**
 * 실시간 의왕역 1호선 도착정보(ETA · 진입/도착/출발 메시지)로부터
 * 경부선 실측 복선 선로 위를 달리는 6량 편성 3D 전동차를 생성한다.
 *
 * - 상행(서울 방면): 우측 선로를 따라 남(성균관대) → 북(의왕→당정→군포) 이동
 * - 하행(수원/신창 방면): 반대편 선로를 따라 북(군포→당정→의왕) → 남(성균관대) 이동
 * - API 응답 시각(updatedAt) 이후 흐른 초를 실시간 반영해 선로를 따라 부드럽게 주행한다.
 */
function estimateTrainEtaSec(arr: SubwayArrival, elapsedSec: number): number | null {
  const msg = arr.arvlMsg ?? "";
  let baseEta = arr.etaSec;

  if (baseEta == null) {
    if (/도착|승강장/.test(msg)) baseEta = 0;
    else if (/진입/.test(msg)) baseEta = 18;
    else if (/출발/.test(msg)) baseEta = -10;
    else if (/전역/.test(msg)) baseEta = 120;
    else return null;
  }

  // 도착 후 약 25초 정차했다가 천천히 출발하는 실제 전철 거동
  const rawRemaining = baseEta - elapsedSec;
  if (rawRemaining <= 0 && rawRemaining > -25) {
    return 0; // 의왕역 승강장 정차 중
  }
  if (rawRemaining <= -25) {
    return rawRemaining + 25; // 출발 후 가속 이탈 (음수 = 의왕역 통과 후 경과초)
  }
  return rawRemaining;
}

const SUBWAY_CRUISE_MPS = 14.8; // 약 53km/h (1호선 역간 표정속도 반영)
const SUBWAY_CAR_COUNT = 6;

export function appendSubwayTrains3D(
  batch: Vehicle3DBatch,
  subway: SubwayPayload | null,
  nowMs: number,
  zoomScale = 1,
): void {
  if (!subway || (subway.up.length === 0 && subway.down.length === 0)) return;
  const updatedMs = Date.parse(subway.updatedAt);
  const elapsedSec = Number.isFinite(updatedMs)
    ? Math.max(0, Math.min(90, (nowMs - updatedMs) / 1000))
    : 0;

  const s = Math.max(0.9, Math.min(3.4, zoomScale));
  const carL = 20.5 * s;
  const carW = 5.4 * s;
  const carGap = 23.0 * s;
  const H = 1.2 * s;

  // 상·하행 모든 1호선 전동차를 빠짐없이 표시한다
  const trains = [...subway.up, ...subway.down];

  for (const t of trains) {
    const remSec = estimateTrainEtaSec(t, elapsedSec);
    if (remSec === null) continue;
    // 의왕역 기준 선로 상 거리 계산 (군포~당정~의왕~성균관대 전 구간 커버)
    const offsetFromUiwang = remSec * SUBWAY_CRUISE_MPS;
    if (Math.abs(offsetFromUiwang) > 4600) continue;

    // 상행(남→북): 도착 전에는 의왕역보다 남쪽(+offset), 통과 후에는 북쪽(-offset)
    // 하행(북→남): 도착 전에는 의왕역보다 북쪽(-offset), 통과 후에는 남쪽(+offset)
    const isUp = t.direction === "up";
    const headDistM = isUp
      ? UIWANG_STATION_M + offsetFromUiwang
      : UIWANG_STATION_M - offsetFromUiwang;

    const isExpress = /급행|특급/.test(t.trainType);
    const roofStripeColor = isExpress ? "#dc2626" : "#0052a4";
    const bodyColor = "#f1f5f9";
    // 복선 평행 오프셋: 줌 스케일에 맞춰 상·하행 열차가 겹치지 않게 분리
    const trackOffsetM = Math.max(3.8, carW * 0.68);

    const meta = {
      kind: "subway",
      trainId: t.id,
      direction: t.direction,
      trainType: t.trainType,
    };

    let leadPos: LatLng | null = null;

    for (let c = 0; c < SUBWAY_CAR_COUNT; c++) {
      // 뒤따르는 객차는 선두차 뒤쪽(상행은 +남쪽, 하행은 -북쪽)에 순차 배치 → 곡선 선로를 따라 자연스럽게 휘어짐!
      const carDistM = isUp ? headDistM + c * carGap : headDistM - c * carGap;
      const sample = sampleLine1(carDistM);
      if (!sample) continue;

      const heading = isUp ? (sample.headingDown + 180) % 360 : sample.headingDown;
      const [lat, lng] = sample.pos;
      if (c === 0) leadPos = [lat, lng];

      // 1) 선로 위 그림자
      batch.shadows.push({
        type: "Feature",
        properties: meta,
        geometry: {
          type: "Polygon",
          coordinates: [
            orientedBoxRing(lat, lng, heading, carL * 1.06, carW * 1.18, 0, trackOffsetM + 0.8 * s),
          ],
        },
      });

      // 2) 코레일 은백색 3D 전동차 차체
      batch.extrusions.push({
        type: "Feature",
        properties: { ...meta, color: bodyColor, base: 0.7 * H, height: 5.0 * H },
        geometry: {
          type: "Polygon",
          coordinates: [orientedBoxRing(lat, lng, heading, carL, carW, 0, trackOffsetM)],
        },
      });

      // 3) 측면 객실 유리창 띠
      batch.extrusions.push({
        type: "Feature",
        properties: { ...meta, color: "#1e293b", base: 2.4 * H, height: 4.15 * H },
        geometry: {
          type: "Polygon",
          coordinates: [orientedBoxRing(lat, lng, heading, carL * 0.9, carW * 1.03, 0, trackOffsetM)],
        },
      });

      // 4) 1호선 남색(또는 급행 빨강) 지붕 띠 및 냉방기 유닛
      batch.extrusions.push({
        type: "Feature",
        properties: { ...meta, color: roofStripeColor, base: 5.0 * H, height: 6.1 * H },
        geometry: {
          type: "Polygon",
          coordinates: [
            orientedBoxRing(lat, lng, heading, carL * 0.94, carW * 0.88, 0, trackOffsetM),
          ],
        },
      });
      batch.extrusions.push({
        type: "Feature",
        properties: { ...meta, color: "#e2e8f0", base: 6.1 * H, height: 6.8 * H },
        geometry: {
          type: "Polygon",
          coordinates: [
            orientedBoxRing(lat, lng, heading, carL * 0.42, carW * 0.56, 0, trackOffsetM),
          ],
        },
      });

      // 5) 선두차 전조등·운전실 (진행 방향 앞머리)
      if (c === 0) {
        batch.extrusions.push({
          type: "Feature",
          properties: { ...meta, color: "#fde047", base: 1.5 * H, height: 3.4 * H },
          geometry: {
            type: "Polygon",
            coordinates: [
              orientedBoxRing(lat, lng, heading, carL * 0.14, carW * 0.92, carL * 0.48, trackOffsetM),
            ],
          },
        });
      }
    }

    if (leadPos) {
      const etaLabel =
        remSec === 0
          ? "의왕 정차"
          : remSec < 0
            ? "의왕 출발"
            : remSec < 60
              ? "곧 도착"
              : `${Math.max(1, Math.round(remSec / 60))}분`;
      const dirLabel = isUp ? "상행" : "하행";
      const prefix = isExpress ? "1호선 급행" : "1호선";
      batch.labels.push({
        type: "Feature",
        properties: {
          ...meta,
          label: `${prefix} ${dirLabel} · ${etaLabel}`,
          bg: roofStripeColor,
        },
        geometry: { type: "Point", coordinates: [leadPos[1], leadPos[0]] },
      });
    }
  }
}

export function buildLine1TrackGeoJSON(): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: { name: "수도권 전철 1호선 (경부선)" },
        geometry: {
          type: "LineString",
          coordinates: LINE1_TRACK.map(([lat, lng]) => [lng, lat]),
        },
      },
    ],
  };
}

export function buildLine1StationsGeoJSON(): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: LINE1_STATIONS.map((st) => ({
      type: "Feature",
      properties: { name: st.name, isUiwang: !!st.isUiwang },
      geometry: { type: "Point", coordinates: [st.lng, st.lat] },
    })),
  };
}
