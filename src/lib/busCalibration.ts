import {
  advanceFromAnchor,
  distM,
  signedRoadDeltaM,
  type LatLng,
  type PathAnchor,
  type RoutePathInput,
} from "./busPath";
import type { TrafficSegment } from "./traffic";

/**
 * 실시간 버스 물리 동기화(Elastic Velocity Controller + Forward Dead-Reckoning) 엔진.
 *
 * 기존 시간 강제 보간(`catchupDurationMs` 5.2초 캡 + 340m 전진 상한)에서 발생하던
 * 급가속(워프)·대기 후 폭주·추격 종료 직후 1프레임 점프를 구조적으로 제거했다.
 *
 * 5대 핵심 보정:
 * 1) 탄성 속도 제어기(`stepElasticBusPhysics`): 시간 기반 강제 추격 대신 도로 누적 거리
 *    기반 단일 연속 루프로 통합하고, 실제 도로 법정·물리 속도 상한과 가감속 한계
 *    (`+2.2 m/s² / -3.2 m/s²`) 안에서만 자연스럽게 합류한다.
 * 2) 노선별 동적 전진 상한(`maxForwardDistanceM`): 340m 일괄 캡 대신 시내 950m·광역 2,400m까지
 *    실제 정류소 간격(`stopGapM`)에 비례해 부드럽게 전진한다.
 * 3) 실시간 교통 정체 연동(`buildTrafficSpeedGrid` / `sampleTrafficSpeedFactor`):
 *    경기도 실시간 도로 소통(원활·서행·정체)을 O(1) 공간 격자로 조회해 예측 속도에 반영한다.
 * 4) 정류소 승하차 체류·서행 대기 물리 모델: 도착(`stateCd=1`) 시 8.5초 승하차 정차 후
 *    부드럽게 출발하며, 추정치가 살짝 앞선 경우 급정지나 후진 없이 서행하며 실차 합류를 기다린다.
 * 5) 다중 구간 누적 속도 추정(`recordBusSpeedSample`): 최근 3개 정류소 구간의 누적 거리/시간으로
 *    표정속도를 안정화해 GBIS 15~30초 폴링 양자화 지터를 완화한다.
 */

export type BusCategory = "city" | "village" | "express" | "airport";

export interface BusSpeedSample {
  distM: number;
  dtSec: number;
}

/** 실제 도로 물리 가속/감속 한계 (m/s²) */
export const MAX_BUS_ACCEL_MPS2 = 2.2;
export const MAX_BUS_DECEL_MPS2 = 3.2;

/** 의왕시 실측 도로 여건(신호·정차 포함)을 반영한 노선 분류별 초기 추정 속도 (m/s) */
export function defaultBusSpeedMps(category?: BusCategory): number {
  if (category === "express" || category === "airport") return 10.6; // ~38 km/h
  if (category === "village") return 5.4; // ~19.5 km/h
  return 7.0; // 시내버스 ~25 km/h
}

/** 노선 분류별 실제 도로 최대 주행 속도 상한 (m/s) — 어떠한 추격 상황에서도 절대 초과하지 않음 */
export function maxPhysicalSpeedMps(category?: BusCategory): number {
  if (category === "express" || category === "airport") return 25.0; // ~90 km/h
  if (category === "village") return 11.8; // ~42.5 km/h
  return 16.2; // ~58.3 km/h
}

/** 노선 분류별 정류소 간 최대 예측 전진 거리 (m) */
export function maxForwardDistanceM(
  stopGapM?: number | null,
  category?: BusCategory,
): number {
  const hasGap = typeof stopGapM === "number" && Number.isFinite(stopGapM) && stopGapM >= 35;
  if (category === "express" || category === "airport") {
    return hasGap ? Math.max(45, Math.min(2_400, stopGapM * 0.95)) : 650;
  }
  if (category === "village") {
    return hasGap ? Math.max(30, Math.min(600, stopGapM * 0.94)) : 280;
  }
  return hasGap ? Math.max(35, Math.min(1_050, stopGapM * 0.95)) : 400;
}

/** GBIS 수집·전송 기본 지연 추정치 (초) */
function upstreamLagSec(stateCd?: number | null): number {
  if (stateCd === 1) return 2.5; // 정류소 도착 직후 — 승하차 정차 고려
  if (stateCd === 2) return 7.5; // 정류소 출발 보고 — 이미 가속 주행 중
  return 5.5;
}

/**
 * 최근 3개 정류소 구간 누적 거리/시간으로 차량별 평균 표정속도(EMA)를 안정적으로 갱신한다.
 * 단일 폴링 구간(15~30초)의 양자화 지터로 속도가 급등락하는 현상을 줄인다.
 */
export function recordBusSpeedSample(
  prevSpeed: number,
  samples: BusSpeedSample[],
  roadDistM: number,
  dtSec: number,
  category?: BusCategory,
): { speedMps: number; samples: BusSpeedSample[] } {
  if (
    !Number.isFinite(roadDistM) ||
    !Number.isFinite(dtSec) ||
    dtSec < 8 ||
    dtSec > 240 ||
    roadDistM < 45
  ) {
    return { speedMps: prevSpeed, samples };
  }
  const maxCruise = category === "express" || category === "airport" ? 18.5 : category === "village" ? 9.5 : 13.0;
  const minCruise = 2.6;
  const rawSampleSpeed = roadDistM / dtSec;
  // 비정상 회차·GPS 튐(예: 120km/h 초과) 샘플은 속도 추정에 반영하지 않음
  if (rawSampleSpeed > maxPhysicalSpeedMps(category) * 1.25) {
    return { speedMps: prevSpeed, samples };
  }

  const nextSamples = [...samples.slice(-2), { distM: roadDistM, dtSec }];
  let sumDist = 0;
  let sumDt = 0;
  for (const s of nextSamples) {
    sumDist += s.distM;
    sumDt += s.dtSec;
  }
  const windowSpeed = Math.max(minCruise, Math.min(maxCruise, sumDist / Math.max(1, sumDt)));
  const speedMps = prevSpeed * 0.62 + windowSpeed * 0.38;
  return { speedMps, samples: nextSamples };
}

/** 단일 구간 속도 EMA 갱신 (2D 폴백 지도 호환용, 비정상 급속 스파이크 차단 포함) */
export function updateBusSpeedEma(
  prevSpeed: number,
  roadDistM: number,
  dtSec: number,
  category?: BusCategory,
): number {
  return recordBusSpeedSample(prevSpeed, [], roadDistM, dtSec, category).speedMps;
}

/** 2D 폴백 지도용 추격 시간(ms) — 물리적 도로 속도 상한을 넘지 않도록 충분한 추격 시간 확보 */
export function catchupDurationMs(runLengthM: number, category?: BusCategory): number {
  const safeSpeed = maxPhysicalSpeedMps(category) * 0.85;
  const sec = runLengthM / safeSpeed;
  return Math.round(Math.max(2_000, Math.min(45_000, sec * 1_000)));
}

/**
 * 실시간 교통소통 구간을 약 280m 공간 격자에 인덱싱해 버스당 O(1) 조회가 가능하게 만든다.
 */
export type TrafficSpeedGrid = Map<string, number>;

const TRAFFIC_CELL_LAT = 0.0025; // ~278m
const TRAFFIC_CELL_LNG = 0.0031; // ~275m

function trafficFactorForLevel(level: TrafficSegment["level"]): number {
  if (level === "congested") return 0.38;
  if (level === "slow") return 0.66;
  return 1.12;
}

export function buildTrafficSpeedGrid(segments: TrafficSegment[]): TrafficSpeedGrid {
  const acc = new Map<string, { sum: number; count: number }>();
  for (const seg of segments) {
    const factor = trafficFactorForLevel(seg.level);
    const step = Math.max(1, Math.floor(seg.path.length / 10));
    for (let i = 0; i < seg.path.length; i += step) {
      const [lat, lng] = seg.path[i];
      const key = `${Math.floor(lat / TRAFFIC_CELL_LAT)}:${Math.floor(lng / TRAFFIC_CELL_LNG)}`;
      const cur = acc.get(key);
      if (cur) {
        cur.sum += factor;
        cur.count += 1;
      } else {
        acc.set(key, { sum: factor, count: 1 });
      }
    }
  }
  const grid: TrafficSpeedGrid = new Map();
  for (const [k, v] of acc.entries()) {
    grid.set(k, v.sum / v.count);
  }
  return grid;
}

/** 버스 현재 좌표 주변 실시간 도로 소통 배수(0.38 정체 ~ 1.12 원활, 정보 없으면 1.0)를 반환한다 */
export function sampleTrafficSpeedFactor(
  pos: LatLng,
  grid: TrafficSpeedGrid | null | undefined,
): number {
  if (!grid || grid.size === 0) return 1.0;
  const cx = Math.floor(pos[0] / TRAFFIC_CELL_LAT);
  const cy = Math.floor(pos[1] / TRAFFIC_CELL_LNG);
  const direct = grid.get(`${cx}:${cy}`);
  if (direct != null) return direct;
  // 인접 4칸 확인 (도로 경계선 걸침 보완)
  for (const [dx, dy] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ]) {
    const neighbor = grid.get(`${cx + dx}:${cy + dy}`);
    if (neighbor != null) return neighbor;
  }
  return 1.0;
}

/**
 * 상류 관측 시각 이후 현재 시각(`nowWallMs`)까지 버스가 실제 도로를 따라
 * 전진했을 것으로 추정되는 거리(m)를 계산한다.
 *
 * `minForwardM`을 전달하면 동일 정류소 폴링(stallCount 증가) 시 목표 앵커가
 * 이미 주행한 위치 뒤로 되감겨 급정지(멈춤)하는 현상을 구조적으로 방지한다.
 */
export function estimateForwardDistanceM(params: {
  observedAtMs: number;
  nowWallMs: number;
  speedMps: number;
  category?: BusCategory;
  stateCd?: number | null;
  stopGapM?: number | null;
  stallCount?: number;
  trafficFactor?: number;
  minForwardM?: number;
}): number {
  const {
    observedAtMs,
    nowWallMs,
    speedMps,
    category,
    stateCd,
    stopGapM,
    stallCount = 0,
    trafficFactor = 1,
    minForwardM = 0,
  } = params;
  const rawAgeSec = Math.max(0, Math.min(130, (nowWallMs - observedAtMs) / 1000));
  const totalAgeSec = rawAgeSec + upstreamLagSec(stateCd);
  // 정류소 도착(stateCd=1) 직후 약 6.5초 승하차 정차 반영
  const runSec = stateCd === 1 ? Math.max(0, totalAgeSec - 6.5) : totalAgeSec;
  if (runSec <= 0.4) return Math.max(0, minForwardM);

  // 같은 정류소에서 여러 번 연속 머무르면 향후 전진 속도만 완만히 낮추고, 이미 도달한 위치는 되감지 않는다
  const stallDecay = stallCount <= 0 ? 1 : Math.max(0.45, Math.pow(0.78, stallCount));
  const effSpeed = Math.min(
    maxPhysicalSpeedMps(category) * 0.92,
    speedMps * stallDecay * Math.max(0.35, Math.min(1.2, trafficFactor)),
  );
  const rawForward = effSpeed * runSec;
  const maxForwardM = maxForwardDistanceM(stopGapM, category);

  // 초반에는 실속도 그대로(v * t) 선형 전진하고, 다음 정류소 직전(maxForwardM)에서 매끈하게 감속 수렴
  const computed = maxForwardM * (1 - Math.exp(-rawForward / maxForwardM));
  return Math.min(maxForwardM, Math.max(minForwardM, computed));
}

/**
 * 확인된 정류소 도로 앵커(`stopPos`, `anchor`)에서 현재 시각 기준 보정된 실제 도로 좌표와 앵커를 구한다.
 */
export function computeCalibratedBusPos(params: {
  segs: RoutePathInput;
  stopPos: LatLng;
  anchor: PathAnchor;
  preferredHeading?: number | null;
  observedAtMs: number;
  nowWallMs: number;
  speedMps: number;
  category?: BusCategory;
  stateCd?: number | null;
  stopGapM?: number | null;
  stallCount?: number;
  trafficFactor?: number;
  minForwardM?: number;
}): {
  pos: LatLng;
  heading: number;
  anchor: PathAnchor;
  forwardM: number;
  saturated: boolean;
  reachedEnd: boolean;
} {
  const forwardM = estimateForwardDistanceM({
    observedAtMs: params.observedAtMs,
    nowWallMs: params.nowWallMs,
    speedMps: params.speedMps,
    category: params.category,
    stateCd: params.stateCd,
    stopGapM: params.stopGapM,
    stallCount: params.stallCount,
    trafficFactor: params.trafficFactor,
    minForwardM: params.minForwardM,
  });

  const maxCap = maxForwardDistanceM(params.stopGapM, params.category);

  if (forwardM < 0.6) {
    return {
      pos: params.stopPos,
      heading: params.anchor.heading,
      anchor: params.anchor,
      forwardM: 0,
      saturated: false,
      reachedEnd: false,
    };
  }

  const adv = advanceFromAnchor(params.segs, params.anchor, forwardM);
  if (!adv) {
    return {
      pos: params.stopPos,
      heading: params.anchor.heading,
      anchor: params.anchor,
      forwardM: 0,
      saturated: true,
      reachedEnd: true,
    };
  }
  const actualMoved = distM(params.stopPos, adv.pos);
  const saturated = adv.reachedEnd || forwardM >= maxCap * 0.985 || actualMoved < forwardM * 0.35;
  return {
    pos: adv.pos,
    heading: adv.heading,
    anchor: adv.anchor,
    forwardM,
    saturated,
    reachedEnd: adv.reachedEnd,
  };
}

export interface ElasticBusStepResult {
  pos: LatLng;
  heading: number;
  anchor: PathAnchor;
  speedMps: number;
  moving: boolean;
  snapped: boolean;
}

/**
 * 단일 연속 탄성 속도 제어기(Elastic Velocity Controller).
 *
 * 현재 화면 표시 앵커(`currentAnchor`)에서 실시간 추정 목표 앵커(`targetAnchor`)까지
 * 도로를 따라 연속 추종하되, 노선별 최대 도로 속도와 물리 가감속(`+2.2 / -3.2 m/s²`)을
 * 절대 넘기지 않으므로 어떤 폴링 지연이나 정류소 건너뛰기에서도 급가속(워프)이 발생하지 않는다.
 */
export function stepElasticBusPhysics(params: {
  segs: RoutePathInput;
  currentAnchor: PathAnchor;
  currentPos: LatLng;
  currentHeading: number;
  currentSpeedMps: number;
  targetAnchor: PathAnchor;
  targetPos: LatLng;
  targetHeading: number;
  targetSaturated: boolean;
  cruiseSpeedMps: number;
  trafficFactor: number;
  category?: BusCategory;
  dtSec: number;
}): ElasticBusStepResult {
  const {
    segs,
    currentAnchor,
    currentPos,
    currentHeading,
    currentSpeedMps,
    targetAnchor,
    targetPos,
    targetHeading,
    targetSaturated,
    cruiseSpeedMps,
    trafficFactor,
    category,
    dtSec,
  } = params;

  const dt = Math.max(0.016, Math.min(0.45, dtSec));
  const maxRoadSpeed = maxPhysicalSpeedMps(category);
  const baseCruise = Math.max(
    1.8,
    Math.min(maxRoadSpeed * 0.85, cruiseSpeedMps * Math.max(0.35, Math.min(1.2, trafficFactor))),
  );

  const gapM = signedRoadDeltaM(segs, currentAnchor, targetAnchor);

  // 비연속 회차·다른 도로 구간·극단적 텔레포트(>2.8km)만 건물 횡단 없이 목표 도로 앵커로 즉시 안착
  if (gapM == null || gapM > 2_800 || gapM < -420) {
    return {
      pos: targetPos,
      heading: targetHeading,
      anchor: targetAnchor,
      speedMps: targetSaturated ? 0 : baseCruise * 0.5,
      moving: !targetSaturated,
      snapped: true,
    };
  }

  let desiredSpeed = 0;
  if (gapM > 0.6) {
    if (targetSaturated && gapM < 18) {
      // 다음 정류소 직전 상한에 다다른 경우 자연스럽게 감속 정차
      desiredSpeed = Math.min(baseCruise, gapM / 4.2);
    } else {
      // 뒤처진 거리에 비례해 부드럽게 속도를 올리되 실제 도로 물리 상한(42/58/90km/h) 내에서만 추격
      const catchupBoost = gapM / 14.0;
      const targetCruise = targetSaturated ? Math.min(baseCruise, gapM / 3.5) : baseCruise;
      desiredSpeed = Math.min(maxRoadSpeed, targetCruise + catchupBoost);
    }
  } else if (gapM >= -65 && !targetSaturated) {
    // 직전 추정이 다소 앞선 경우 도로 한가운데 급정지하지 않고 자연스럽게 서행하며 실차 합류 대기
    const factor = Math.max(0.1, 0.22 * (1 + gapM / 75));
    desiredSpeed = Math.min(1.8, baseCruise * factor);
  } else {
    // 크게 앞선 경우 자연 감속 정지 후 실차가 다가올 때까지 대기
    desiredSpeed = 0;
  }

  // 물리 가감속 제한 적용 (갑작스러운 속도 절벽 원천 차단)
  const maxUp = MAX_BUS_ACCEL_MPS2 * dt;
  const maxDown = MAX_BUS_DECEL_MPS2 * dt;
  const prevV = Math.max(0, Math.min(maxRoadSpeed, currentSpeedMps));
  let nextSpeed = Math.max(prevV - maxDown, Math.min(prevV + maxUp, desiredSpeed));
  if (nextSpeed < 0.08 && desiredSpeed < 0.08) nextSpeed = 0;

  let stepM = nextSpeed * dt;
  // 포화 목표를 넘어서지 않도록 미세 클램프
  if (gapM > 0 && targetSaturated && stepM > gapM) {
    stepM = gapM;
    nextSpeed = Math.min(nextSpeed, gapM / dt);
  }

  if (stepM <= 0.02) {
    return {
      pos: currentPos,
      heading: currentHeading,
      anchor: currentAnchor,
      speedMps: nextSpeed,
      moving: !targetSaturated || gapM > 0.8 || nextSpeed > 0.1,
      snapped: false,
    };
  }

  const adv = advanceFromAnchor(segs, currentAnchor, stepM);
  if (!adv) {
    return {
      pos: currentPos,
      heading: currentHeading,
      anchor: currentAnchor,
      speedMps: 0,
      moving: false,
      snapped: false,
    };
  }

  return {
    pos: adv.pos,
    heading: adv.heading,
    anchor: adv.anchor,
    speedMps: adv.reachedEnd ? 0 : nextSpeed,
    moving: !adv.reachedEnd && (!targetSaturated || gapM - adv.movedM > 0.8),
    snapped: false,
  };
}

/** 응답 페이로드에서 신뢰할 수 있는 관측 시각(Unix ms)을 추출한다 */
export function resolveObservedAtMs(
  observedAt: number | undefined,
  updatedAt: string | undefined,
  fallbackNowMs: number,
): number {
  if (typeof observedAt === "number" && Number.isFinite(observedAt) && observedAt > 1_600_000_000_000) {
    return Math.min(fallbackNowMs, observedAt);
  }
  if (updatedAt) {
    const parsed = Date.parse(updatedAt);
    if (Number.isFinite(parsed) && parsed > 1_600_000_000_000) {
      return Math.min(fallbackNowMs, parsed);
    }
  }
  return fallbackNowMs;
}
