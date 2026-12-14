import type { SubwayArrival, SubwayLiveTrain, SubwayPayload } from "./types";
import { formatKstClock } from "./subway";

/**
 * 수도권 1호선(경부선) 의왕 구간 실측 역간 물리·시간표 기반 실시간 열차 동기화 엔진.
 *
 * 핵심 보정 원리:
 * 1) 실제 관측 시각(`recptnDt` → `observedAt`) 기반 경과 시간 보정:
 *    서울 열린데이터광장 TOPIS 피드의 수집 지연(15~45초)을 그대로 보상한다.
 * 2) 역·상태코드(`trainSttus` / `arvlCd`: 0 진입 · 1 도착 · 2 출발 · 3 전역출발) 정밀 앵커링:
 *    - 도착(1) 시 실제 승강장 좌표에 24초간 정차한다.
 *    - 진입(0) 시 역 240m 앞에서 부드럽게 감속해 승강장에 정차한다.
 *    - 출발(2)·전역출발(3) 시 실측 역간 거리·소요시간 S-커브(가속→순항→감속)로 주행하되,
 *      다음 역 진입/도착 확인 전에는 다음 역 160m 앞에서 자연 대기해 과도한 선행을 차단한다.
 *    - 급행/특급 열차는 무정차 통과역(군포·당정)에서 정차하지 않고 순항 통과한다.
 * 3) 상태 유지 탄성 추적(`SubwayTrackSync`):
 *    열차번호(`trainNo`)별로 선로 누적 거리를 유지해 새 폴링 수신 시 순간이동(텔레포트)이나
 *    뒤로 후진하는 현상 없이 실제 열차처럼 연속적으로 가감속한다.
 */

export interface CorridorAnchors {
  /** 선로 누적 거리 (m, 군포=0 기준 남행 증가) */
  stationM: Record<string, number>;
  trackTotalM: number;
  uiwangM: number;
}

/** 경부선 북→남 순서 (금정~화서 6개역) */
const STATION_ORDER = ["금정", "군포", "당정", "의왕", "성균관대", "화서"] as const;

/** 역간 실측 소요시간 (초, 코레일 경부선 1호선 기준) */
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

/** 표준 승강장 정차 시간 (초) */
const PLATFORM_DWELL_SEC = 24;
/** 역 진입 감속 구간 거리 (m) 및 소요시간 (초) */
const APPROACH_DIST_M = 240;
const APPROACH_SEC = 17;
/** TOPIS → OpenAPI 릴레이 기본 전송 지연 보정치 (초) */
const BASE_FEED_LAG_SEC = 3.0;

function legKey(a: string, b: string): string {
  const ia = STATION_ORDER.indexOf(a as (typeof STATION_ORDER)[number]);
  const ib = STATION_ORDER.indexOf(b as (typeof STATION_ORDER)[number]);
  return ia <= ib ? `${a}:${b}` : `${b}:${a}`;
}

function legDurationSec(a: string, b: string, isExpress: boolean): number {
  const k = legKey(a, b);
  return (isExpress ? LEG_TIME_EXPRESS[k] : LEG_TIME_LOCAL[k]) ?? 145;
}

/**
 * 실제 열차 가감속(가속 → 순항 → 감속)을 근사하는 부드러운 진행률 곡선 (0~1).
 * 급행 무정차 통과역 측에서는 감속 없이 순항 통과한다.
 */
function railEase(u: number, stopStart: boolean, stopEnd: boolean): number {
  const t = Math.max(0, Math.min(1, u));
  if (stopStart && stopEnd) {
    // 양쪽 역 정차: 완만한 S-커브 (출발 가속 + 도착 감속)
    const smooth = t * t * (3 - 2 * t);
    return 0.45 * t + 0.55 * smooth;
  }
  if (stopStart && !stopEnd) {
    // 출발 가속 후 고속 통과
    return 0.55 * t + 0.45 * (t * t);
  }
  if (!stopStart && stopEnd) {
    // 고속 진입 후 역 정차 감속
    return 0.55 * t + 0.45 * (1 - (1 - t) * (1 - t));
  }
  return t;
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

/**
 * `etaSec`(의왕역 도착 예정 초)만으로 실제 역간 구간·정차 시간을 역산해 선로 누적 거리를 구한다.
 * (`realtimePosition` 이 없거나 먼 역에서 접근 중일 때 정확한 폴백)
 */
function distFromUiwangEta(
  remEtaSec: number,
  direction: "up" | "down",
  isExpress: boolean,
  anchors: CorridorAnchors,
): number {
  const uiwangM = anchors.uiwangM;
  if (Math.abs(remEtaSec) < 0.5) return uiwangM;

  // 이미 의왕역을 지나간 경우 (음수 ETA)
  if (remEtaSec < 0) {
    const afterSec = -remEtaSec;
    const nextSt = neighborStation("의왕", direction, 1);
    if (!nextSt) return uiwangM;
    const nextM = anchors.stationM[nextSt];
    const legSec = legDurationSec("의왕", nextSt, isExpress);
    const stopEnd = !(isExpress && EXPRESS_PASS_STATIONS.has(nextSt));
    if (afterSec <= legSec) {
      return moveToward(uiwangM, nextM, railEase(afterSec / legSec, true, stopEnd));
    }
    const next2 = neighborStation(nextSt, direction, 1);
    if (!next2) return nextM;
    const dwell = stopEnd ? PLATFORM_DWELL_SEC : 0;
    const rem2 = Math.max(0, afterSec - legSec - dwell);
    const leg2Sec = legDurationSec(nextSt, next2, isExpress);
    return moveToward(nextM, anchors.stationM[next2], railEase(rem2 / leg2Sec, stopEnd, true));
  }

  // 의왕역으로 접근 중 (양수 ETA): 의왕역에서 반대 방향(접근 쪽)으로 역순 적분
  let rem = remEtaSec;
  let curSt = "의왕";
  while (rem > 0) {
    const prevSt = neighborStation(curSt, direction, -1);
    if (!prevSt) {
      const dirSign = direction === "up" ? 1 : -1;
      return anchors.stationM[curSt] + dirSign * rem * (isExpress ? 21 : 16.5);
    }
    const curM = anchors.stationM[curSt];
    const prevM = anchors.stationM[prevSt];
    const legSec = legDurationSec(prevSt, curSt, isExpress);
    const stopPrev = !(isExpress && EXPRESS_PASS_STATIONS.has(prevSt));
    const stopCur = !(isExpress && EXPRESS_PASS_STATIONS.has(curSt));

    if (rem <= legSec) {
      const progressFromPrev = 1 - rem / legSec;
      return moveToward(prevM, curM, railEase(progressFromPrev, stopPrev, stopCur));
    }
    rem -= legSec;
    const dwell = stopPrev ? PLATFORM_DWELL_SEC : 0;
    if (rem <= dwell) {
      return prevM; // 이전 역 승강장 정차 중
    }
    rem -= dwell;
    curSt = prevSt;
  }
  return uiwangM;
}

export interface TruthTrackState {
  distM: number;
  /** 현재 정차(승강장 대기) 중인지 */
  dwelling: boolean;
  /** 추정 순시 속도 (m/s) */
  speedMps: number;
  /** 라벨용 상태 문구 (예: "의왕 정차", "2분", "당정 통과") */
  statusLabel: string;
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
  const rawAgeSec = Math.max(0, Math.min(130, (nowMs - train.observedAt) / 1000));
  const elapsedSec = rawAgeSec + BASE_FEED_LAG_SEC;

  const st = train.stationName;
  const stM = st ? anchors.stationM[st] : undefined;
  const dirSign = train.direction === "up" ? -1 : 1; // 상행은 선로 누적거리 감소, 하행은 증가

  const remEta = train.etaSec != null ? train.etaSec - elapsedSec : null;

  const formatEtaLabel = (fallback: string): string => {
    if (remEta != null) {
      if (remEta <= 15 && remEta >= -PLATFORM_DWELL_SEC) return "의왕 정차";
      if (remEta < -PLATFORM_DWELL_SEC) return "의왕 출발";
      const clock = formatKstClock(nowMs + remEta * 1000);
      if (remEta < 55) return `곧 도착 (${clock})`;
      return `의왕 ${Math.max(1, Math.round(remEta / 60))}분 (${clock})`;
    }
    return fallback;
  };

  // 기준 역이 의왕 코리더(금정~화서) 내에 있을 때: 상태코드(0/1/2/3/4/5) 기반 정밀 앵커링
  if (stM != null && st) {
    const nextSt = neighborStation(st, train.direction, 1);
    const prevSt = neighborStation(st, train.direction, -1);
    const nextM = nextSt ? anchors.stationM[nextSt] : null;
    const prevM = prevSt ? anchors.stationM[prevSt] : null;
    const stopsHere = !(isExpress && EXPRESS_PASS_STATIONS.has(st));

    // 0: 해당 역 진입 중 (240m 앞 → 승강장 감속 → 정차 → 출발)
    if (train.statusCode === 0) {
      if (!stopsHere && nextM != null && nextSt) {
        // 급행 무정차 통과역 진입: 감속 없이 통과
        const speed = 23.5;
        const d = stM - dirSign * APPROACH_DIST_M + dirSign * speed * elapsedSec;
        const capM = nextM - dirSign * 180;
        const clamped = dirSign > 0 ? Math.min(d, capM) : Math.max(d, capM);
        return {
          distM: clamped,
          dwelling: false,
          speedMps: speed,
          statusLabel: formatEtaLabel(`${st} 통과`),
        };
      }
      if (elapsedSec <= APPROACH_SEC) {
        const u = railEase(elapsedSec / APPROACH_SEC, false, true);
        const startM = stM - dirSign * APPROACH_DIST_M;
        return {
          distM: moveToward(startM, stM, u),
          dwelling: false,
          speedMps: Math.max(2, (APPROACH_DIST_M / APPROACH_SEC) * (1 - elapsedSec / APPROACH_SEC)),
          statusLabel: st === "의왕" ? "의왕 진입" : formatEtaLabel(`${st} 진입`),
        };
      }
      const afterArrive = elapsedSec - APPROACH_SEC;
      if (afterArrive <= PLATFORM_DWELL_SEC) {
        return {
          distM: stM,
          dwelling: true,
          speedMps: 0,
          statusLabel: st === "의왕" ? "의왕 정차" : formatEtaLabel(`${st} 정차`),
        };
      }
      if (nextM != null && nextSt) {
        const runSec = afterArrive - PLATFORM_DWELL_SEC;
        const legSec = legDurationSec(st, nextSt, isExpress);
        const stopNext = !(isExpress && EXPRESS_PASS_STATIONS.has(nextSt));
        const maxU = 0.82;
        const u = maxU * (1 - Math.exp(-(runSec / legSec) / maxU));
        return {
          distM: moveToward(stM, nextM, railEase(u, true, stopNext)),
          dwelling: false,
          speedMps: isExpress ? 22 : 17,
          statusLabel: st === "의왕" ? "의왕 출발" : formatEtaLabel(`${st} 출발`),
        };
      }
      return { distM: stM, dwelling: true, speedMps: 0, statusLabel: `${st} 정차` };
    }

    // 1: 해당 역 승강장 도착(정차 중)
    if (train.statusCode === 1) {
      if (elapsedSec <= PLATFORM_DWELL_SEC) {
        return {
          distM: stM,
          dwelling: true,
          speedMps: 0,
          statusLabel: st === "의왕" ? "의왕 정차" : formatEtaLabel(`${st} 정차`),
        };
      }
      if (nextM != null && nextSt) {
        const runSec = elapsedSec - PLATFORM_DWELL_SEC;
        const legSec = legDurationSec(st, nextSt, isExpress);
        const stopNext = !(isExpress && EXPRESS_PASS_STATIONS.has(nextSt));
        // 다음 역 진입 보고 전에는 다음 역 직전(82%)에서 자연 대기
        const maxU = 0.82;
        const u = maxU * (1 - Math.exp(-(runSec / legSec) / maxU));
        return {
          distM: moveToward(stM, nextM, railEase(u, true, stopNext)),
          dwelling: false,
          speedMps: isExpress ? 22 : 16.5,
          statusLabel: st === "의왕" ? "의왕 출발" : formatEtaLabel(`${st} 출발`),
        };
      }
      return { distM: stM, dwelling: true, speedMps: 0, statusLabel: `${st} 정차` };
    }

    // 2: 해당 역 출발 → 다음 역을 향해 주행 중
    if (train.statusCode === 2 && nextM != null && nextSt) {
      const legSec = legDurationSec(st, nextSt, isExpress);
      const stopNext = !(isExpress && EXPRESS_PASS_STATIONS.has(nextSt));
      let rawU = elapsedSec / legSec;
      // 의왕역 직전 역에서 출발했고 ETA 도 있다면 남은 ETA 와 블렌딩해 도착 시각 정합성 극대화
      if (nextSt === "의왕" && remEta != null && remEta >= 0 && remEta <= legSec + 25) {
        const etaU = Math.max(0, Math.min(0.92, 1 - remEta / legSec));
        rawU = rawU * 0.45 + etaU * 0.55;
      }
      const maxU = 0.88;
      const u = maxU * (1 - Math.exp(-Math.max(0, rawU) / maxU));
      return {
        distM: moveToward(stM, nextM, railEase(u, stopsHere, stopNext)),
        dwelling: false,
        speedMps: isExpress ? 23 : 18,
        statusLabel: st === "의왕" ? "의왕 출발" : formatEtaLabel(`${nextSt} 방면`),
      };
    }

    // 3: 전역 출발 (prevSt → st 구간 주행 중)
    if (train.statusCode === 3 && prevM != null && prevSt) {
      const legSec = legDurationSec(prevSt, st, isExpress);
      const stopPrev = !(isExpress && EXPRESS_PASS_STATIONS.has(prevSt));
      let rawU = elapsedSec / legSec;
      if (st === "의왕" && remEta != null && remEta >= 0 && remEta <= legSec + 30) {
        rawU = Math.max(0.05, Math.min(0.9, 1 - remEta / legSec));
      } else {
        rawU = Math.min(0.86, 0.18 + elapsedSec / legSec);
      }
      const maxU = 0.88;
      const u = maxU * (1 - Math.exp(-Math.max(0, rawU) / maxU));
      return {
        distM: moveToward(prevM, stM, railEase(u, stopPrev, stopsHere)),
        dwelling: false,
        speedMps: isExpress ? 23 : 18,
        statusLabel: formatEtaLabel(`${st} 방면`),
      };
    }

    // 4: 전역 진입 / 5: 전역 도착
    if ((train.statusCode === 4 || train.statusCode === 5) && prevM != null && prevSt) {
      const dwellLeft = train.statusCode === 4 ? APPROACH_SEC + PLATFORM_DWELL_SEC : PLATFORM_DWELL_SEC;
      if (elapsedSec <= dwellLeft) {
        const distM =
          train.statusCode === 4 && elapsedSec <= APPROACH_SEC
            ? moveToward(prevM - dirSign * APPROACH_DIST_M, prevM, railEase(elapsedSec / APPROACH_SEC, false, true))
            : prevM;
        return {
          distM,
          dwelling: train.statusCode === 5 || elapsedSec > APPROACH_SEC,
          speedMps: train.statusCode === 4 && elapsedSec <= APPROACH_SEC ? 12 : 0,
          statusLabel: formatEtaLabel(`${prevSt} 정차`),
        };
      }
      const runSec = elapsedSec - dwellLeft;
      const legSec = legDurationSec(prevSt, st, isExpress);
      const maxU = 0.8;
      const u = maxU * (1 - Math.exp(-(runSec / legSec) / maxU));
      return {
        distM: moveToward(prevM, stM, railEase(u, true, stopsHere)),
        dwelling: false,
        speedMps: isExpress ? 22 : 17,
        statusLabel: formatEtaLabel(`${prevSt} 출발`),
      };
    }
  }

  // 폴백: 의왕역 ETA 기반 역간 구간 역산
  if (remEta != null) {
    const distM = distFromUiwangEta(remEta, train.direction, isExpress, anchors);
    const dwelling = remEta <= 0 && remEta >= -PLATFORM_DWELL_SEC;
    return {
      distM,
      dwelling,
      speedMps: dwelling ? 0 : isExpress ? 22 : 17,
      statusLabel: formatEtaLabel(train.destination ? `${train.destination}행` : "운행 중"),
    };
  }

  // 마지막 안전 폴백: 기준 역 위치 유지
  return {
    distM: stM ?? anchors.uiwangM,
    dwelling: true,
    speedMps: 0,
    statusLabel: st ? `${st} 부근` : "운행 중",
  };
}

/** `SubwayPayload` 에서 통합 실시간 열차 목록을 꺼낸다 (구형 캐시 호환 포함) */
export function extractLiveTrains(subway: SubwayPayload | null): SubwayLiveTrain[] {
  if (!subway) return [];
  if (subway.trains && subway.trains.length > 0) return subway.trains;

  // 구형 페이로드 호환: up/down 배열을 SubwayLiveTrain 으로 변환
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
  statusLabel: string;
  dwelling: boolean;
}

interface TrackedTrainState {
  train: SubwayLiveTrain;
  shownDistM: number;
  lastFrameMs: number;
  lastSeenMs: number;
  speedMps: number;
  statusLabel: string;
  dwelling: boolean;
}

/**
 * 프레임 간 연속성을 유지하는 1호선 실시간 열차 탄성 동기화기.
 *
 * - 새 폴링에서 ETA/위치가 미세하게 흔들려도 순간이동이나 후진 없이 실제 열차처럼 부드럽게 수렴한다.
 * - 의왕역 도착정보에서 막 사라진 출발 직후 열차도 최대 75초간 자연 주행 후 선로 밖으로 빠져나간다.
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
      seen.add(train.id);
      const truth = computeTruthTrackState(train, anchors, nowMs);
      const prev = this.states.get(train.id);

      if (!prev) {
        this.states.set(train.id, {
          train,
          shownDistM: truth.distM,
          lastFrameMs: nowMs,
          lastSeenMs: nowMs,
          speedMps: truth.speedMps,
          statusLabel: truth.statusLabel,
          dwelling: truth.dwelling,
        });
        continue;
      }

      const dtSec = Math.max(0.016, Math.min(2.5, (nowMs - prev.lastFrameMs) / 1000));
      const dirSign = train.direction === "up" ? -1 : 1;
      // 양수 = 실제 보정 위치가 현재 화면보다 앞섬, 음수 = 노이즈로 살짝 뒤처짐
      const forwardErrM = (truth.distM - prev.shownDistM) * dirSign;

      let nextDistM = prev.shownDistM;
      if (forwardErrM > 950 || forwardErrM < -1600) {
        // 비정상 대도약(회차·열차 번호 재사용 등)만 즉시 안착
        nextDistM = truth.distM;
      } else if (forwardErrM >= 0) {
        // 실제 위치가 앞서면 2.4초 시정수로 부드럽게 가속 추격 (최대 34 m/s ≈ 122 km/h)
        const catchupSpeed = Math.min(34, Math.max(truth.speedMps, forwardErrM / 2.4));
        const stepM = Math.min(forwardErrM, catchupSpeed * dtSec);
        nextDistM = prev.shownDistM + dirSign * stepM;
      } else {
        // 코레일 ETA 일시 증가·신호 지연으로 추정치가 살짝 뒤처져도 절대 후진하지 않고 서행 대기
        const creepSpeed = truth.dwelling || forwardErrM < -250 ? 0 : Math.max(0, Math.min(1.5, truth.speedMps * 0.08));
        nextDistM = prev.shownDistM + dirSign * creepSpeed * dtSec;
      }

      prev.train = train;
      prev.shownDistM = nextDistM;
      prev.lastFrameMs = nowMs;
      prev.lastSeenMs = nowMs;
      prev.speedMps = truth.speedMps;
      prev.statusLabel = truth.statusLabel;
      prev.dwelling = truth.dwelling && Math.abs(forwardErrM) < 8;
    }

    // 출발 직후 arrival 목록에서 빠진 열차는 선로 끝까지 자연스럽게 이어서 주행 후 제거
    for (const [id, st] of this.states.entries()) {
      if (seen.has(id)) continue;
      const missingSec = (nowMs - st.lastSeenMs) / 1000;
      const inCorridor =
        st.shownDistM >= -150 && st.shownDistM <= anchors.trackTotalM + 150;
      if (!inCorridor || missingSec > 75 || !subway) {
        this.states.delete(id);
        continue;
      }
      const dtSec = Math.max(0.016, Math.min(2.5, (nowMs - st.lastFrameMs) / 1000));
      const dirSign = st.train.direction === "up" ? -1 : 1;
      const coastSpeed = isExpressTrain(st.train.trainType) ? 21 : 16.5;
      st.shownDistM += dirSign * coastSpeed * dtSec;
      st.lastFrameMs = nowMs;
      st.dwelling = false;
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
        statusLabel: st.statusLabel,
        dwelling: st.dwelling,
      });
    }
    return out;
  }

  hasActive(): boolean {
    return this.states.size > 0;
  }

  clear(): void {
    this.states.clear();
  }
}
