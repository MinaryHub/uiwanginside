import type { SubwayArrival, SubwayLiveTrain, SubwayPayload } from "./types";
import {
  formatKstClock,
  SUBWAY_APPROACH_SEC,
  SUBWAY_MAX_STALE_SEC,
  SUBWAY_PLATFORM_DWELL_SEC,
} from "./subway";

/**
 * 수도권 1호선(경부선) 의왕 구간 실측 역간 물리·시간표 기반 실시간 열차 동기화 엔진.
 *
 * 핵심 설계:
 * 1) 연속 다중 역 시간표 전파(`propagateCorridorFromStation`):
 *    코레일 1호선 피드는 역 진입/도착 이벤트 간격이 92~170초 이상이므로, 기존 130초
 *    시간 클램프와 82% 지수 감속 캡(선로 중간 정지 원인)을 완전히 제거했다.
 *    열차는 승강장(군포·당정·의왕·성균관대)에서만 정확히 22초 정차하고,
 *    역간 선로에서는 가속→순항→감속 S-커브로 다음 역 승강장까지 끊김 없이 주행한다.
 * 2) 3D 위치 ↔ 의왕역 도착시간 단일 진실원(`estimateUiwangEtaFromTrackDist`):
 *    열차의 실제 표시 선로 거리(`shownDistM`)에서 의왕역까지 남은 소요시간과
 *    예정 시각(`HH:MM`)을 동일 시간표 모델로 역산해, 3D 열차 위치·라벨·역 배지가
 *    항상 1초 단위로 일치한다.
 * 3) 유령 열차 자동 제거 & 무정지 탄성 추종(`SubwayTrackSync`):
 *    7분 이상 갱신 없는 만료 레코드는 즉시 정리하고, 신호 지연으로 시뮬레이션이
 *    살짝 앞선 경우에도 선로 중간에 멈추지 않고 서행하며 실차와 부드럽게 합류한다.
 */

export interface CorridorAnchors {
  /** 선로 누적 거리 (m, 군포=0 기준 남행 증가) */
  stationM: Record<string, number>;
  trackTotalM: number;
  uiwangM: number;
}

/** 경부선 북→남 순서 (금정~화서 6개역) */
const STATION_ORDER = ["금정", "군포", "당정", "의왕", "성균관대", "화서"] as const;

/** 역간 실측 소요시간 (초, 코레일 경부선 1호선 기준 — subway.ts 와 100% 동일) */
const LEG_TIME_LOCAL: Record<string, number> = {
  "금정:군포": 150,
  "군포:당정": 92,
  "당정:의왕": 148,
  "의왕:성균관대": 168,
  "성균관대:화서": 150,
};

const LEG_TIME_EXPRESS: Record<string, number> = {
  "금정:군포": 108,
  "군포:당정": 46,
  "당정:의왕": 104,
  "의왕:성균관대": 140,
  "성균관대:화서": 122,
};

/** 급행 열차가 정차하지 않고 통과하는 역 */
const EXPRESS_PASS_STATIONS = new Set(["군포", "당정"]);

/** 역 진입 감속 구간 거리 (m) */
const APPROACH_DIST_M = 240;
/** TOPIS → OpenAPI 릴레이 기본 전송 지연 보정치 (초) */
const BASE_FEED_LAG_SEC = 3.0;
/** 1호선 최대 순항·추격 속도 상한 (m/s, ≈108 km/h) */
const MAX_RAIL_SPEED_MPS = 30;
/** 1호선 물리 가감속 한계 (m/s²) */
const MAX_RAIL_ACCEL_MPS2 = 1.6;
const MAX_RAIL_DECEL_MPS2 = 2.0;

function legKey(a: string, b: string): string {
  const ia = STATION_ORDER.indexOf(a as (typeof STATION_ORDER)[number]);
  const ib = STATION_ORDER.indexOf(b as (typeof STATION_ORDER)[number]);
  return ia <= ib ? `${a}:${b}` : `${b}:${a}`;
}

function legDurationSec(a: string, b: string, isExpress: boolean): number {
  const k = legKey(a, b);
  return (isExpress ? LEG_TIME_EXPRESS[k] : LEG_TIME_LOCAL[k]) ?? 145;
}

function stopsAtStation(station: string, isExpress: boolean): boolean {
  return !(isExpress && EXPRESS_PASS_STATIONS.has(station));
}

/**
 * 실제 열차 가감속(가속 → 순항 → 감속)을 근사하는 부드러운 진행률 곡선 (0~1).
 * 급행 무정차 통과역 측에서는 감속 없이 순항 통과한다.
 */
function railEase(u: number, stopStart: boolean, stopEnd: boolean): number {
  const t = Math.max(0, Math.min(1, u));
  if (stopStart && stopEnd) {
    const smooth = t * t * (3 - 2 * t);
    return 0.45 * t + 0.55 * smooth;
  }
  if (stopStart && !stopEnd) {
    return 0.55 * t + 0.45 * (t * t);
  }
  if (!stopStart && stopEnd) {
    return 0.55 * t + 0.45 * (1 - (1 - t) * (1 - t));
  }
  return t;
}

/** `railEase` 의 단조 역함수 (이분탐색 10회, 오차 <0.001) — 선로 거리에서 남은 시간 정밀 역산 */
function invertRailEase(posRatio: number, stopStart: boolean, stopEnd: boolean): number {
  const y = Math.max(0, Math.min(1, posRatio));
  if (!stopStart && !stopEnd) return y;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 10; i++) {
    const mid = (lo + hi) * 0.5;
    if (railEase(mid, stopStart, stopEnd) < y) lo = mid;
    else hi = mid;
  }
  return (lo + hi) * 0.5;
}

function neighborStation(station: string, direction: "up" | "down", step: 1 | -1): string | null {
  const idx = STATION_ORDER.indexOf(station as (typeof STATION_ORDER)[number]);
  if (idx < 0) return null;
  // 상행(남→북)은 인덱스 감소(-1), 하행(북→남)은 인덱스 증가(+1)
  const delta = direction === "up" ? -step : step;
  const nextIdx = idx + delta;
  return nextIdx >= 0 && nextIdx < STATION_ORDER.length ? STATION_ORDER[nextIdx] : null;
}

function moveToward(fromM: number, toM: number, ratio: number): number {
  return fromM + (toM - fromM) * Math.max(0, Math.min(1, ratio));
}

function isExpressTrain(trainType: string): boolean {
  return /급행|특급|ITX/i.test(trainType);
}

interface PropagatedRailState {
  distM: number;
  dwelling: boolean;
  dwellingStation: string | null;
  speedMps: number;
  fallbackLabel: string;
}

/**
 * 기준역과 초기 상태(진입/정차/출발)에서 경과 시간(`elapsedSec`)만큼
 * 실제 1호선 다중 역 시간표(진입감속 → 22초 정차 → 다음 역 주행 → 정차 → ...)를
 * 끊김 없이 전진시킨다. 선로 중간에서 절대 멈추지 않는다.
 */
function propagateCorridorFromStation(opts: {
  startStation: string;
  phase: "approach" | "dwell" | "cruise";
  initialCruiseU?: number;
  elapsedSec: number;
  direction: "up" | "down";
  isExpress: boolean;
  anchors: CorridorAnchors;
}): PropagatedRailState {
  const { startStation, direction, isExpress, anchors } = opts;
  const dirSign = direction === "up" ? -1 : 1;
  const cruiseSpeed = isExpress ? 23.0 : 17.5;
  let curSt = startStation;
  let phase: "approach" | "dwell" | "cruise" = opts.phase;
  let rem = Math.max(0, opts.elapsedSec);
  let initialU = Math.max(0, Math.min(0.95, opts.initialCruiseU ?? 0));

  for (let hop = 0; hop < 8; hop++) {
    const curM = anchors.stationM[curSt];
    if (curM == null) break;
    const stopsHere = stopsAtStation(curSt, isExpress);

    if (phase === "approach") {
      if (!stopsHere) {
        // 급행 무정차 통과역: 감속 없이 통과 후 바로 다음 역으로 순항
        const passTime = APPROACH_DIST_M / 23.5;
        if (rem <= passTime) {
          return {
            distM: moveToward(curM - dirSign * APPROACH_DIST_M, curM, rem / passTime),
            dwelling: false,
            dwellingStation: null,
            speedMps: 23.5,
            fallbackLabel: `${curSt} 통과`,
          };
        }
        rem -= passTime;
        phase = "cruise";
        initialU = 0;
        continue;
      }
      if (rem < SUBWAY_APPROACH_SEC) {
        const u = railEase(rem / SUBWAY_APPROACH_SEC, false, true);
        return {
          distM: moveToward(curM - dirSign * APPROACH_DIST_M, curM, u),
          dwelling: false,
          dwellingStation: null,
          speedMps: Math.max(3, (APPROACH_DIST_M / SUBWAY_APPROACH_SEC) * (1 - rem / SUBWAY_APPROACH_SEC)),
          fallbackLabel: `${curSt} 진입`,
        };
      }
      rem -= SUBWAY_APPROACH_SEC;
      phase = "dwell";
    }

    if (phase === "dwell") {
      const dwellSec = stopsHere ? SUBWAY_PLATFORM_DWELL_SEC : 0;
      if (rem < dwellSec) {
        return {
          distM: curM,
          dwelling: true,
          dwellingStation: curSt,
          speedMps: 0,
          fallbackLabel: `${curSt} 정차`,
        };
      }
      rem -= dwellSec;
      phase = "cruise";
      initialU = 0;
    }

    // phase === "cruise": curSt → nextSt 전 구간 S-커브 주행 (100% 완주 후 다음 역 정차)
    const nextSt = neighborStation(curSt, direction, 1);
    if (!nextSt || anchors.stationM[nextSt] == null) {
      // 코리더 끝(군포 북쪽 / 성균관대 남쪽)을 벗어나면 일정 순항 속도로 자연스럽게 화면 밖 퇴장
      return {
        distM: curM + dirSign * rem * cruiseSpeed,
        dwelling: false,
        dwellingStation: null,
        speedMps: cruiseSpeed,
        fallbackLabel: direction === "up" ? "서울 방면" : "수원 방면",
      };
    }

    const nextM = anchors.stationM[nextSt];
    const legSec = legDurationSec(curSt, nextSt, isExpress);
    const stopNext = stopsAtStation(nextSt, isExpress);
    const startSec = initialU * legSec;
    const totalSec = startSec + rem;

    if (totalSec < legSec) {
      const u = totalSec / legSec;
      const eased = railEase(u, stopsHere, stopNext);
      const legDistM = Math.abs(nextM - curM);
      const avgV = legDistM / legSec;
      // S-커브 미분 근사 순시 속도
      const du = 0.01;
      const slope =
        (railEase(Math.min(1, u + du), stopsHere, stopNext) -
          railEase(Math.max(0, u - du), stopsHere, stopNext)) /
        (Math.min(1, u + du) - Math.max(0, u - du) || 1);
      const instSpeed = Math.max(3.5, Math.min(MAX_RAIL_SPEED_MPS, avgV * slope));
      return {
        distM: moveToward(curM, nextM, eased),
        dwelling: false,
        dwellingStation: null,
        speedMps: instSpeed,
        fallbackLabel: curSt === "의왕" ? "의왕 출발" : `${nextSt} 방면`,
      };
    }

    // 다음 역 승강장에 정확히 도착 → 다음 루프에서 정차(또는 급행 통과) 처리
    rem = totalSec - legSec;
    curSt = nextSt;
    phase = "dwell";
    initialU = 0;
  }

  const endM = anchors.stationM[curSt] ?? anchors.uiwangM;
  return {
    distM: endM + dirSign * rem * cruiseSpeed,
    dwelling: false,
    dwellingStation: null,
    speedMps: cruiseSpeed,
    fallbackLabel: direction === "up" ? "서울 방면" : "수원 방면",
  };
}

/**
 * `etaSec`(의왕역 도착 예정 초)만으로 실제 역간 구간·정차 시간을 역산해 선로 누적 거리를 구한다.
 * (`realtimePosition` 이 없거나 코리더 밖 역에서 접근 중일 때 사용)
 */
function distFromUiwangEta(
  remEtaSec: number,
  direction: "up" | "down",
  isExpress: boolean,
  anchors: CorridorAnchors,
): PropagatedRailState {
  const uiwangM = anchors.uiwangM;
  if (remEtaSec <= 0 && remEtaSec >= -SUBWAY_PLATFORM_DWELL_SEC) {
    return {
      distM: uiwangM,
      dwelling: true,
      dwellingStation: "의왕",
      speedMps: 0,
      fallbackLabel: "의왕 정차",
    };
  }
  if (remEtaSec < -SUBWAY_PLATFORM_DWELL_SEC) {
    return propagateCorridorFromStation({
      startStation: "의왕",
      phase: "cruise",
      elapsedSec: -remEtaSec - SUBWAY_PLATFORM_DWELL_SEC,
      direction,
      isExpress,
      anchors,
    });
  }

  // 의왕역 접근 중 (양수 ETA): 의왕역에서 접근 방향으로 역순 적분
  let rem = remEtaSec;
  let curSt = "의왕";
  while (rem > 0) {
    const prevSt = neighborStation(curSt, direction, -1);
    if (!prevSt) {
      const dirSign = direction === "up" ? 1 : -1;
      const v = isExpress ? 22 : 16.5;
      return {
        distM: anchors.stationM[curSt] + dirSign * rem * v,
        dwelling: false,
        dwellingStation: null,
        speedMps: v,
        fallbackLabel: `${curSt} 방면`,
      };
    }
    const curM = anchors.stationM[curSt];
    const prevM = anchors.stationM[prevSt];
    const legSec = legDurationSec(prevSt, curSt, isExpress);
    const stopPrev = stopsAtStation(prevSt, isExpress);
    const stopCur = stopsAtStation(curSt, isExpress);

    if (rem <= legSec) {
      const u = 1 - rem / legSec;
      return {
        distM: moveToward(prevM, curM, railEase(u, stopPrev, stopCur)),
        dwelling: false,
        dwellingStation: null,
        speedMps: isExpress ? 22 : 17,
        fallbackLabel: `${curSt} 방면`,
      };
    }
    rem -= legSec;
    const dwell = stopPrev ? SUBWAY_PLATFORM_DWELL_SEC : 0;
    if (rem <= dwell) {
      return {
        distM: prevM,
        dwelling: true,
        dwellingStation: prevSt,
        speedMps: 0,
        fallbackLabel: `${prevSt} 정차`,
      };
    }
    rem -= dwell;
    curSt = prevSt;
  }
  return {
    distM: uiwangM,
    dwelling: true,
    dwellingStation: "의왕",
    speedMps: 0,
    fallbackLabel: "의왕 정차",
  };
}

/**
 * 3D 선로 위의 실제 열차 위치(`distM`)에서 의왕역 승강장(`anchors.uiwangM`)까지의
 * 정확한 남은 도착 예정 시간(초)을 역산한다.
 * - 양수: 의왕역 접근 중 (초)
 * - 0: 의왕역 정차 중
 * - 음수: 의왕역을 이미 출발·통과함
 */
export function estimateUiwangEtaFromTrackDist(
  distM: number,
  direction: "up" | "down",
  isExpress: boolean,
  anchors: CorridorAnchors,
  dwellingStation?: string | null,
): number {
  const dirSign = direction === "up" ? -1 : 1;
  const toUiwangM = (anchors.uiwangM - distM) * dirSign;

  if (Math.abs(toUiwangM) <= 35) return 0;
  if (toUiwangM < -35) {
    const cruiseSpeed = isExpress ? 22 : 17;
    return -Math.round(SUBWAY_PLATFORM_DWELL_SEC + Math.abs(toUiwangM) / cruiseSpeed);
  }

  // 의왕역 접근 방향 구간(군포/당정 또는 성균관대/화서)을 순서대로 탐색해 남은 시간 합산
  let curSt = "의왕";
  let accSec = 0;
  for (let step = 0; step < 5; step++) {
    const prevSt = neighborStation(curSt, direction, -1);
    if (!prevSt || anchors.stationM[prevSt] == null) {
      const curM = anchors.stationM[curSt];
      const extraM = Math.max(0, (curM - distM) * dirSign);
      return Math.round(accSec + extraM / (isExpress ? 22 : 16.5));
    }
    const curM = anchors.stationM[curSt];
    const prevM = anchors.stationM[prevSt];
    const legSec = legDurationSec(prevSt, curSt, isExpress);
    const stopPrev = stopsAtStation(prevSt, isExpress);
    const stopCur = stopsAtStation(curSt, isExpress);

    const spanM = (curM - prevM) * dirSign;
    const fromPrevM = (distM - prevM) * dirSign;

    if (fromPrevM >= -25 && fromPrevM <= spanM + 25) {
      const ratio = Math.max(0, Math.min(1, fromPrevM / Math.max(1, spanM)));
      const u = invertRailEase(ratio, stopPrev, stopCur);
      const remLegSec = legSec * (1 - u);
      const dwellBonus =
        dwellingStation === prevSt && stopPrev ? Math.round(SUBWAY_PLATFORM_DWELL_SEC * 0.5) : 0;
      return Math.max(1, Math.round(accSec + remLegSec + dwellBonus));
    }

    accSec += legSec + (stopPrev ? SUBWAY_PLATFORM_DWELL_SEC : 0);
    curSt = prevSt;
  }

  return Math.max(1, Math.round(accSec));
}

function formatTrainStatusLabel(
  remEtaSec: number | null,
  nowMs: number,
  fallback: string,
  dwellingStation?: string | null,
): string {
  if (dwellingStation === "의왕") return "의왕 정차";
  if (remEtaSec != null) {
    if (remEtaSec <= 6 && remEtaSec >= -SUBWAY_PLATFORM_DWELL_SEC) return "의왕 정차";
    if (remEtaSec < -SUBWAY_PLATFORM_DWELL_SEC) return fallback || "의왕 출발";
    const clock = formatKstClock(nowMs + remEtaSec * 1000);
    if (remEtaSec <= SUBWAY_APPROACH_SEC + 5) return `의왕 진입 (${clock})`;
    if (remEtaSec < 55) return `곧 도착 (${clock})`;
    return `의왕 ${Math.max(1, Math.round(remEtaSec / 60))}분 (${clock})`;
  }
  return fallback;
}

export interface TruthTrackState {
  distM: number;
  /** 현재 정차(승강장 대기) 중인지 */
  dwelling: boolean;
  /** 정차 중인 역 이름 */
  dwellingStation: string | null;
  /** 추정 순시 속도 (m/s) */
  speedMps: number;
  /** 의왕역 기준 남은 도착 초 (양수 접근, 0 정차, 음수 출발) */
  remEtaSec: number | null;
  /** 라벨용 상태 문구 (예: "의왕 정차", "의왕 2분 (18:31)") */
  statusLabel: string;
  /** 7분 이상 갱신 없는 만료 유령 열차 여부 */
  expired: boolean;
}

/**
 * 단일 실시간 열차(`SubwayLiveTrain`)의 현재 시각(`nowMs`) 기준
 * 실측 선로 누적 거리(m)와 주행 상태를 계산한다.
 */
export function computeTruthTrackState(
  train: SubwayLiveTrain,
  anchors: CorridorAnchors,
  nowMs: number,
): TruthTrackState {
  const isExpress = isExpressTrain(train.trainType);
  const rawAgeSec = Math.max(0, (nowMs - train.observedAt) / 1000);
  if (rawAgeSec > SUBWAY_MAX_STALE_SEC) {
    return {
      distM: anchors.uiwangM,
      dwelling: false,
      dwellingStation: null,
      speedMps: 0,
      remEtaSec: null,
      statusLabel: "",
      expired: true,
    };
  }

  const elapsedSec = rawAgeSec + BASE_FEED_LAG_SEC;
  const st = train.stationName;
  const stM = st ? anchors.stationM[st] : undefined;
  const rawRemEta = train.etaSec != null ? train.etaSec - elapsedSec : null;

  let prop: PropagatedRailState | null = null;

  // 기준 역이 의왕 코리더(금정~화서) 내에 있을 때: 연속 다중 역 시간표 전파
  if (stM != null && st) {
    const prevSt = neighborStation(st, train.direction, -1);

    if (train.statusCode === 0) {
      prop = propagateCorridorFromStation({
        startStation: st,
        phase: "approach",
        elapsedSec,
        direction: train.direction,
        isExpress,
        anchors,
      });
    } else if (train.statusCode === 1) {
      prop = propagateCorridorFromStation({
        startStation: st,
        phase: "dwell",
        elapsedSec,
        direction: train.direction,
        isExpress,
        anchors,
      });
    } else if (train.statusCode === 2) {
      prop = propagateCorridorFromStation({
        startStation: st,
        phase: "cruise",
        elapsedSec,
        direction: train.direction,
        isExpress,
        anchors,
      });
    } else if (train.statusCode === 3 && prevSt) {
      const legSec = legDurationSec(prevSt, st, isExpress);
      // 전역 출발(3): 의왕역 ETA 가 있으면 정확히 일치하는 출발 진행률에서 시작
      const initU =
        st === "의왕" && train.etaSec != null && train.etaSec > 0 && train.etaSec <= legSec
          ? Math.max(0.05, Math.min(0.85, 1 - train.etaSec / legSec))
          : 0.35;
      prop = propagateCorridorFromStation({
        startStation: prevSt,
        phase: "cruise",
        initialCruiseU: initU,
        elapsedSec,
        direction: train.direction,
        isExpress,
        anchors,
      });
    } else if ((train.statusCode === 4 || train.statusCode === 5) && prevSt) {
      prop = propagateCorridorFromStation({
        startStation: prevSt,
        phase: train.statusCode === 4 ? "approach" : "dwell",
        elapsedSec,
        direction: train.direction,
        isExpress,
        anchors,
      });
    } else if (rawRemEta != null) {
      prop = distFromUiwangEta(rawRemEta, train.direction, isExpress, anchors);
    } else {
      prop = propagateCorridorFromStation({
        startStation: st,
        phase: "dwell",
        elapsedSec,
        direction: train.direction,
        isExpress,
        anchors,
      });
    }
  } else if (rawRemEta != null) {
    prop = distFromUiwangEta(rawRemEta, train.direction, isExpress, anchors);
  }

  if (!prop) {
    return {
      distM: stM ?? anchors.uiwangM,
      dwelling: true,
      dwellingStation: st || null,
      speedMps: 0,
      remEtaSec: rawRemEta,
      statusLabel: st ? `${st} 부근` : "운행 중",
      expired: false,
    };
  }

  // 표시 위치와 도착 시간의 100% 정합성을 위해 선로 거리 기준 ETA 를 직접 산출
  const remEtaSec = estimateUiwangEtaFromTrackDist(
    prop.distM,
    train.direction,
    isExpress,
    anchors,
    prop.dwellingStation,
  );

  return {
    distM: prop.distM,
    dwelling: prop.dwelling,
    dwellingStation: prop.dwellingStation,
    speedMps: prop.speedMps,
    remEtaSec,
    statusLabel: formatTrainStatusLabel(remEtaSec, nowMs, prop.fallbackLabel, prop.dwellingStation),
    expired: false,
  };
}

/** `SubwayPayload` 에서 통합 실시간 열차 목록을 꺼낸다 (구형 캐시 호환 포함) */
export function extractLiveTrains(subway: SubwayPayload | null): SubwayLiveTrain[] {
  if (!subway) return [];
  if (subway.trains && subway.trains.length > 0) return subway.trains;

  const fallbackObs = subway.observedAt ?? (Date.parse(subway.updatedAt) || Date.now());
  const toTrain = (a: SubwayArrival): SubwayLiveTrain => ({
    id: a.trainNo ? `${a.direction}:${a.trainNo}` : a.id,
    trainNo: a.trainNo ?? a.id,
    direction: a.direction,
    destination: a.trainLineNm.split("-")[0]?.replace(/행$/, "").trim() || (a.direction === "up" ? "서울" : "수원"),
    trainType: a.trainType,
    stationName: a.currentStation ?? "",
    statusCode: a.statusCode ?? 99,
    etaSec: a.etaSec,
    arvlMsg: a.arvlMsg,
    isLast: a.isLast,
    observedAt: a.observedAt ?? fallbackObs,
    source: "arrival",
  });
  return [...subway.up.map(toTrain), ...subway.down.map(toTrain)];
}

export interface SyncedSubwayTrain {
  id: string;
  trainNo: string;
  direction: "up" | "down";
  trainType: string;
  destination: string;
  headDistM: number;
  remEtaSec: number | null;
  statusLabel: string;
  dwelling: boolean;
}

interface TrackedTrainState {
  train: SubwayLiveTrain;
  shownDistM: number;
  lastFrameMs: number;
  lastSeenMs: number;
  curSpeedMps: number;
  remEtaSec: number | null;
  statusLabel: string;
  dwelling: boolean;
  dwellingStation: string | null;
}

/**
 * 프레임 간 연속성을 유지하는 1호선 실시간 열차 탄성 동기화기.
 *
 * - 새 폴링에서 ETA/위치가 미세하게 흔들려도 순간이동·후진·선로 중간 급정지 없이
 *   실제 전동차처럼 물리 가감속 한계 내에서 부드럽게 합류한다.
 * - 모든 열차의 표시 라벨과 의왕역 배지 ETA 가 실제 3D 선로 위치와 1초 단위로 일치한다.
 */
export class SubwayTrackSync {
  private readonly states = new Map<string, TrackedTrainState>();

  step(
    subway: SubwayPayload | null,
    anchors: CorridorAnchors,
    nowMs: number,
  ): SyncedSubwayTrain[] {
    const live = extractLiveTrains(subway);
    const seen = new Set<string>();

    for (const train of live) {
      const truth = computeTruthTrackState(train, anchors, nowMs);
      if (truth.expired) {
        this.states.delete(train.id);
        continue;
      }

      seen.add(train.id);
      const prev = this.states.get(train.id);
      const isExpress = isExpressTrain(train.trainType);

      if (!prev) {
        this.states.set(train.id, {
          train,
          shownDistM: truth.distM,
          lastFrameMs: nowMs,
          lastSeenMs: nowMs,
          curSpeedMps: truth.speedMps,
          remEtaSec: truth.remEtaSec,
          statusLabel: truth.statusLabel,
          dwelling: truth.dwelling,
          dwellingStation: truth.dwellingStation,
        });
        continue;
      }

      const dtSec = Math.max(0.016, Math.min(2.5, (nowMs - prev.lastFrameMs) / 1000));
      const dirSign = train.direction === "up" ? -1 : 1;
      // 양수 = 실제 보정 위치가 현재 화면보다 앞섬, 음수 = 시뮬레이션이 살짝 앞섬
      const forwardErrM = (truth.distM - prev.shownDistM) * dirSign;

      let nextDistM = prev.shownDistM;
      let nextSpeed = prev.curSpeedMps;

      if (forwardErrM > 1_100 || forwardErrM < -1_600) {
        // 비정상 대도약(회차·열차 번호 재사용 등)만 즉시 안착
        nextDistM = truth.distM;
        nextSpeed = truth.speedMps;
      } else if (forwardErrM >= 0) {
        const desiredSpeed =
          truth.dwelling && forwardErrM < 12
            ? Math.min(truth.speedMps, forwardErrM / 2.5)
            : Math.min(MAX_RAIL_SPEED_MPS, Math.max(truth.speedMps, truth.speedMps + forwardErrM / 6.0));
        nextSpeed = Math.max(
          prev.curSpeedMps - MAX_RAIL_DECEL_MPS2 * dtSec,
          Math.min(prev.curSpeedMps + MAX_RAIL_ACCEL_MPS2 * dtSec, desiredSpeed),
        );
        const stepM = Math.min(forwardErrM, Math.max(0, nextSpeed) * dtSec);
        nextDistM = prev.shownDistM + dirSign * stepM;
      } else {
        // 신호 지연 등으로 시뮬레이션이 약간 앞선 경우:
        // 승강장 정차 중이거나 크게 앞선(-360m 초과) 경우만 정차하고,
        // 역간 선로에서는 완전히 멈추지 않고 완만한 서행(3.5~6m/s)으로 실차 합류를 기다린다.
        const desiredSpeed =
          truth.dwelling || forwardErrM < -360
            ? 0
            : Math.max(3.5, Math.min(6.5, truth.speedMps * 0.35));
        nextSpeed = Math.max(
          prev.curSpeedMps - MAX_RAIL_DECEL_MPS2 * dtSec,
          Math.min(prev.curSpeedMps + MAX_RAIL_ACCEL_MPS2 * dtSec, desiredSpeed),
        );
        nextDistM = prev.shownDistM + dirSign * Math.max(0, nextSpeed) * dtSec;
      }

      const dwelling = truth.dwelling && Math.abs(forwardErrM) < 18 && nextSpeed < 1.2;
      const dwellingStation = dwelling ? truth.dwellingStation : null;
      const shownRemEta = estimateUiwangEtaFromTrackDist(
        nextDistM,
        train.direction,
        isExpress,
        anchors,
        dwellingStation,
      );
      const fallbackLabel =
        dwellingStation != null
          ? `${dwellingStation} 정차`
          : shownRemEta < -SUBWAY_PLATFORM_DWELL_SEC
            ? train.direction === "up"
              ? "당정 방면"
              : "성균관대 방면"
            : truth.statusLabel;

      prev.train = train;
      prev.shownDistM = nextDistM;
      prev.lastFrameMs = nowMs;
      prev.lastSeenMs = nowMs;
      prev.curSpeedMps = nextSpeed;
      prev.remEtaSec = shownRemEta;
      prev.dwelling = dwelling;
      prev.dwellingStation = dwellingStation;
      prev.statusLabel = formatTrainStatusLabel(shownRemEta, nowMs, fallbackLabel, dwellingStation);
    }

    // 출발 직후 arrival 목록에서 빠진 열차는 선로 끝까지 자연스럽게 이어서 주행 후 제거
    for (const [id, st] of this.states.entries()) {
      if (seen.has(id)) continue;
      const missingSec = (nowMs - st.lastSeenMs) / 1000;
      const inCorridor =
        st.shownDistM >= -150 && st.shownDistM <= anchors.trackTotalM + 150;
      if (!inCorridor || missingSec > 90 || !subway) {
        this.states.delete(id);
        continue;
      }
      const dtSec = Math.max(0.016, Math.min(2.5, (nowMs - st.lastFrameMs) / 1000));
      const dirSign = st.train.direction === "up" ? -1 : 1;
      const isExpress = isExpressTrain(st.train.trainType);
      const coastSpeed = isExpress ? 21 : 16.5;
      st.curSpeedMps = Math.min(coastSpeed, st.curSpeedMps + MAX_RAIL_ACCEL_MPS2 * dtSec);
      st.shownDistM += dirSign * st.curSpeedMps * dtSec;
      st.lastFrameMs = nowMs;
      st.dwelling = false;
      st.dwellingStation = null;
      st.remEtaSec = estimateUiwangEtaFromTrackDist(
        st.shownDistM,
        st.train.direction,
        isExpress,
        anchors,
        null,
      );
      st.statusLabel = st.train.direction === "up" ? "당정 방면" : "성균관대 방면";
    }

    const out: SyncedSubwayTrain[] = [];
    for (const st of this.states.values()) {
      // 가시 선로 범위(군포 ~ 성균관대 ± 350m) 안의 열차만 3D 편성으로 출력
      if (st.shownDistM < -350 || st.shownDistM > anchors.trackTotalM + 350) continue;
      out.push({
        id: st.train.id,
        trainNo: st.train.trainNo,
        direction: st.train.direction,
        trainType: st.train.trainType,
        destination: st.train.destination,
        headDistM: st.shownDistM,
        remEtaSec: st.remEtaSec,
        statusLabel: st.statusLabel,
        dwelling: st.dwelling,
      });
    }
    return out;
  }

  /** 의왕역으로 접근·정차 중인 열차 중 가장 빠른 방향별 남은 도착 초를 반환한다 */
  getNextArrivalEtaSec(direction: "up" | "down"): number | null {
    let best: number | null = null;
    for (const st of this.states.values()) {
      if (st.train.direction !== direction) continue;
      if (st.remEtaSec == null || st.remEtaSec < -SUBWAY_PLATFORM_DWELL_SEC) continue;
      if (best == null || st.remEtaSec < best) {
        best = st.remEtaSec;
      }
    }
    return best;
  }

  hasActive(): boolean {
    return this.states.size > 0;
  }

  clear(): void {
    this.states.clear();
  }
}
