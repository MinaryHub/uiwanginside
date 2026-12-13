import {
  advanceAlongPath,
  distM,
  type LatLng,
  type PathAnchor,
  type RoutePathInput,
} from "./busPath";

/**
 * 실시간 버스 위치 지연 보정(Forward-Compensated Dead-Reckoning) 엔진.
 *
 * 기존 방식은 GBIS 가 "정류소 B 통과"를 알렸을 때(이미 실제 버스는 10~25초 전에
 * 정류소 B 를 지나간 상태), 그제야 정류소 A → 정류소 B 를 20~60초에 걸쳐 천천히
 * 따라가 실제 버스보다 1~2정류장 뒤처져 보이는 문제가 있었다.
 *
 * 보정 원리:
 * 1) 상류 실제 관측 시각(`observedAt`)과 GBIS 수집 지연(`stateCd` 반영)을 합산해
 *    실제 경과 시간 `effectiveAgeSec` 을 구한다.
 * 2) 차량별 실측 정류소 간 도로 이동 속도(EMA) 또는 노선 분류별 평균 표정속도로
 *    현재 도로 위 예상 전진 거리 `forwardM` 을 계산한다.
 * 3) 아직 다음 정류소 통과 보고가 오지 않았으므로 `stopGapM * 0.82`(최대 340m)를
 *    상한으로 지수 포화(soft-cap)해 절대 미확인 다음 정류소를 넘지 않도록 보호한다.
 * 4) 새 정류소 확인 시에는 2~5초의 빠른 도로 추격(catch-up)으로 지연 보정 위치에
 *    합류하고, 폴링 사이에도 도로 앵커를 따라 실시간 속도로 부드럽게 전진한다.
 */

export type BusCategory = "city" | "village" | "express" | "airport";

/** 의왕시 실측 도로 여건(신호·정차 포함)을 반영한 노선 분류별 초기 추정 속도 (m/s) */
export function defaultBusSpeedMps(category?: BusCategory): number {
  if (category === "express" || category === "airport") return 10.4; // ~37 km/h
  if (category === "village") return 5.4; // ~19.5 km/h
  return 7.0; // 시내버스 ~25 km/h
}

/** GBIS 수집·전송 기본 지연 추정치 (초) */
function upstreamLagSec(stateCd?: number | null): number {
  if (stateCd === 1) return 2.5; // 정류소 도착 직후 — 승하차 정차 고려
  if (stateCd === 2) return 8.0; // 정류소 출발 보고 — 이미 가속 주행 중
  return 6.0;
}

/**
 * 관측된 정류소 간 실제 도로 거리와 경과 시간으로 차량별 이동 속도 EMA 를 갱신한다.
 */
export function updateBusSpeedEma(
  prevSpeed: number,
  roadDistM: number,
  dtSec: number,
  category?: BusCategory,
): number {
  if (!Number.isFinite(roadDistM) || !Number.isFinite(dtSec) || dtSec < 6 || dtSec > 180 || roadDistM < 40) {
    return prevSpeed;
  }
  const maxSpd = category === "express" || category === "airport" ? 16.5 : 13.0;
  const minSpd = 3.0;
  const sample = Math.max(minSpd, Math.min(maxSpd, roadDistM / dtSec));
  return prevSpeed * 0.58 + sample * 0.42;
}

/**
 * 상류 관측 시각 이후 현재 시각(`nowWallMs`)까지 버스가 실제 도로를 따라
 * 전진했을 것으로 추정되는 거리(m)를 계산한다.
 *
 * - `stopGapM` 이 있으면 다음 정류소 거리의 82% 앞에서 자연스럽게 감속·대기해
 *   실제보다 과도하게 앞서가는 오차를 원천 차단한다.
 * - 정체·신호 대기로 같은 정류소에 2회 이상 머물면 `stallFactor` 로 속도를 낮춘다.
 */
export function estimateForwardDistanceM(params: {
  observedAtMs: number;
  nowWallMs: number;
  speedMps: number;
  stateCd?: number | null;
  stopGapM?: number | null;
  stallCount?: number;
}): number {
  const { observedAtMs, nowWallMs, speedMps, stateCd, stopGapM, stallCount = 0 } = params;
  const rawAgeSec = Math.max(0, Math.min(72, (nowWallMs - observedAtMs) / 1000));
  const totalAgeSec = rawAgeSec + upstreamLagSec(stateCd);
  // 정류소 도착(stateCd=1) 직후 약 5.5초 승하차 정차 반영
  const runSec = stateCd === 1 ? Math.max(0, totalAgeSec - 5.5) : totalAgeSec;
  if (runSec <= 0.4) return 0;

  // 같은 정류소에서 여러 번 연속 머무르면 정체/회차 대기로 판단해 전진 속도를 낮춤
  const stallDecay = stallCount <= 0 ? 1 : Math.max(0.35, Math.pow(0.68, stallCount));
  const rawForward = speedMps * stallDecay * runSec;

  const maxForwardM =
    typeof stopGapM === "number" && Number.isFinite(stopGapM) && stopGapM >= 35
      ? Math.max(25, Math.min(340, stopGapM * 0.82))
      : 200;

  // 초반에는 실속도 그대로(v * t) 선형 전진하고, 다음 정류소 직전(maxForwardM)에서 매끈하게 감속 수렴
  return maxForwardM * (1 - Math.exp(-rawForward / maxForwardM));
}

/**
 * 확인된 정류소 도로 앵커(`stopPos`, `anchor`)에서 현재 시각 기준 보정된 실제 도로 좌표를 구한다.
 */
export function computeCalibratedBusPos(params: {
  segs: RoutePathInput;
  stopPos: LatLng;
  anchor: PathAnchor;
  preferredHeading?: number | null;
  observedAtMs: number;
  nowWallMs: number;
  speedMps: number;
  stateCd?: number | null;
  stopGapM?: number | null;
  stallCount?: number;
}): { pos: LatLng; heading: number; forwardM: number; saturated: boolean } {
  const forwardM = estimateForwardDistanceM({
    observedAtMs: params.observedAtMs,
    nowWallMs: params.nowWallMs,
    speedMps: params.speedMps,
    stateCd: params.stateCd,
    stopGapM: params.stopGapM,
    stallCount: params.stallCount,
  });

  const maxCap =
    typeof params.stopGapM === "number" && params.stopGapM >= 35
      ? Math.max(25, Math.min(340, params.stopGapM * 0.82))
      : 200;

  if (forwardM < 0.8) {
    return {
      pos: params.stopPos,
      heading: params.anchor.heading,
      forwardM: 0,
      saturated: false,
    };
  }

  const adv = advanceAlongPath(params.segs, params.stopPos, forwardM, {
    preferredHeading: params.preferredHeading,
    anchor: params.anchor,
  });
  if (!adv) {
    return {
      pos: params.stopPos,
      heading: params.anchor.heading,
      forwardM: 0,
      saturated: true,
    };
  }
  const actualMoved = distM(params.stopPos, adv.pos);
  const saturated = forwardM >= maxCap * 0.96 || actualMoved < forwardM * 0.35;
  return {
    pos: adv.pos,
    heading: adv.heading,
    forwardM,
    saturated,
  };
}

/**
 * 새 정류소 확인 후 지연 보정 목표 위치까지 도로를 따라 부드럽게 합류하는 추격 시간(ms).
 * 기존 14~60초 뒤처짐 대신 1.8~5.2초 내 신속·부드럽게 실제 위치에 안착한다.
 */
export function catchupDurationMs(runLengthM: number): number {
  const sec = runLengthM / 22; // 시각적 부드러운 추격 (~80km/h 상한, 순간이동 방지)
  return Math.round(Math.max(1_800, Math.min(5_200, sec * 1_000)));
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
