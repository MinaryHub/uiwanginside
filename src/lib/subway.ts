import { kstDateParts, timedFetch } from "./fetcher";
import type { SubwayArrival, SubwayLiveTrain, SubwayPayload } from "./types";

/**
 * 의왕역 · 경부선(수도권 전철 1호선) 실시간 열차 도착 및 위치 통합 조회.
 *
 * 서울 열린데이터광장 두 가지 실시간 API 를 병렬 조회·융합한다:
 * 1) `realtimeStationArrival/0/16/의왕`: 의왕역 상·하행 도착 예정 초(`barvlDt`),
 *    도착 상태 코드(`arvlCd`), 현재역(`arvlMsg3`), 열차번호(`btrainNo`), 생성시각(`recptnDt`)
 * 2) `realtimePosition/0/100/1호선`: 의왕 인접 6개역(금정·군포·당정·의왕·성균관대·화서)의
 *    실시간 열차 위치(`statnNm`, `trainSttus`: 0 진입 / 1 도착 / 2 출발 / 3 전역출발)와
 *    관측시각(`recptnDt`) — 의왕역을 막 출발한 열차까지 끊김 없이 3D 선로에 추적한다.
 */
export const UIWANG_STATION = {
  name: "의왕역",
  query: "의왕",
  lineName: "1호선",
  lat: 37.32083,
  lng: 126.94825,
} as const;

/** 의왕 구간 및 전후 인접역 (경부선 북→남 순) */
const CORRIDOR_STATIONS = new Set(["금정", "군포", "당정", "의왕", "성균관대", "화서"]);

/**
 * 수도권 1호선(경부선) 북→남 역 순서 및 인접 역간 실측 소요시간(초).
 * 코레일 관할역(의왕 등)은 서울 열린데이터광장 `barvlDt`가 0으로 내려오는 경우가 많아
 * 현재역(`arvlMsg3`)·상태코드(`arvlCd`)·급행 여부로 의왕역 도착 예정 초를 정밀 산출한다.
 */
const GYEONGBU_ORDER = [
  "청량리",
  "서울",
  "남영",
  "용산",
  "노량진",
  "대방",
  "신길",
  "영등포",
  "신도림",
  "구로",
  "가산디지털단지",
  "독산",
  "금천구청",
  "석수",
  "관악",
  "안양",
  "명학",
  "금정",
  "군포",
  "당정",
  "의왕",
  "성균관대",
  "화서",
  "수원",
  "세류",
  "병점",
  "세마",
  "오산대",
  "오산",
  "진위",
  "송탄",
  "서정리",
  "평택지제",
  "평택",
  "성환",
  "직산",
  "두정",
  "천안",
] as const;

const UIWANG_IDX = GYEONGBU_ORDER.indexOf("의왕");

/** 각 구간(i → i+1)의 완행/급행 소요시간(초) */
const GYEONGBU_LEG_LOCAL: number[] = [
  540, 135, 110, 160, 125, 95, 100, 125, 110, 160, 135, 110, 145, 145, 150, 135, 115, 150, 92, 148,
  168, 150, 160, 160, 220, 165, 145, 170, 185, 190, 160, 190, 200, 340, 230, 190, 180,
];
const GYEONGBU_LEG_EXPRESS: number[] = [
  420, 105, 85, 125, 95, 70, 75, 95, 85, 120, 95, 75, 100, 100, 105, 95, 80, 108, 46, 104,
  140, 122, 130, 115, 165, 120, 105, 125, 135, 140, 120, 145, 155, 260, 180, 145, 145,
];

/** 급행이 주로 정차하는 주요 역 (정차 시간 24초 가산 기준) */
const EXPRESS_STOP_STATIONS = new Set([
  "서울",
  "용산",
  "노량진",
  "영등포",
  "신도림",
  "구로",
  "가산디지털단지",
  "금천구청",
  "안양",
  "금정",
  "의왕",
  "성균관대",
  "수원",
  "병점",
  "오산",
  "서정리",
  "평택",
  "성환",
  "두정",
  "천안",
]);

/** Unix ms 시각을 KST "HH:MM" 시계 문자열로 포맷한다 */
export function formatKstClock(epochMs: number): string {
  const kst = new Date(epochMs + 9 * 3600_000);
  const hh = String(kst.getUTCHours()).padStart(2, "0");
  const mm = String(kst.getUTCMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

/**
 * 서울 열린데이터광장 `barvlDt`가 0으로 내려오는 코레일 1호선 열차의
 * 의왕역 도착 예정 시간(초)을 현재역·상태코드·급행 여부로 정밀 추정한다.
 */
export function estimateUiwangEtaSec(opts: {
  rawBarvlDt: number;
  statusCode: number | null;
  direction: "up" | "down";
  currentStation: string;
  arvlMsg: string;
  isExpress: boolean;
}): number | null {
  const { rawBarvlDt, statusCode, direction, currentStation, arvlMsg, isExpress } = opts;
  if (Number.isFinite(rawBarvlDt) && rawBarvlDt > 0) {
    return Math.round(rawBarvlDt);
  }

  // 의왕역 진입/도착/출발 직접 상태 코드
  if (statusCode === 0) return 24;
  if (statusCode === 1) return 0;
  if (statusCode === 2) return null;

  // 직전 역(하행=당정, 상행=성균관대) 기준 상태 코드
  const prevLeg =
    direction === "up"
      ? isExpress
        ? 140
        : 168
      : isExpress
        ? 104
        : 148;
  if (statusCode === 3) return Math.round(prevLeg * 0.65);
  if (statusCode === 4) return prevLeg + 38;
  if (statusCode === 5) return prevLeg + 20;

  // 현재역이 경부선 역 목록에 있고 의왕역 접근 방향이면 역간 소요시간 + 정차시간 합산
  const normSt = normalizeStationName(currentStation);
  const stIdx = GYEONGBU_ORDER.indexOf(normSt as (typeof GYEONGBU_ORDER)[number]);
  if (stIdx >= 0 && stIdx !== UIWANG_IDX) {
    // 상행(남→북)은 stIdx > UIWANG_IDX 에서 접근, 하행(북→남)은 stIdx < UIWANG_IDX 에서 접근
    const approaching = direction === "up" ? stIdx > UIWANG_IDX : stIdx < UIWANG_IDX;
    if (approaching) {
      const legs = isExpress ? GYEONGBU_LEG_EXPRESS : GYEONGBU_LEG_LOCAL;
      const from = Math.min(stIdx, UIWANG_IDX);
      const to = Math.max(stIdx, UIWANG_IDX);
      let total = 0;
      for (let i = from; i < to; i++) {
        total += legs[i] ?? (isExpress ? 115 : 150);
        // 중간 정차역(양 끝 제외) 승강장 정차 시간 가산
        if (i > from) {
          const midSt = GYEONGBU_ORDER[i];
          if (!isExpress || EXPRESS_STOP_STATIONS.has(midSt)) {
            total += 22;
          }
        }
      }
      return Math.round(total);
    }
  }

  // "[N]번째 전역" 패턴 폴백
  const m = /\[(\d+)\]\s*번째\s*전역/.exec(arvlMsg);
  if (m) {
    const hops = Number(m[1]);
    if (Number.isFinite(hops) && hops > 0 && hops <= 25) {
      return Math.round(hops * (isExpress ? 120 : 155));
    }
  }
  if (arvlMsg.includes("전역 출발")) return Math.round(prevLeg * 0.65);
  if (arvlMsg.includes("전역 진입")) return prevLeg + 38;
  if (arvlMsg.includes("전역 도착")) return prevLeg + 20;
  if (arvlMsg.includes("의왕 진입") || arvlMsg === "진입") return 24;
  if (arvlMsg.includes("의왕 도착") || arvlMsg === "도착") return 0;
  return null;
}

interface RawArrival {
  subwayId?: string;
  updnLine?: string;
  trainLineNm?: string;
  arvlMsg2?: string;
  arvlMsg3?: string;
  barvlDt?: string;
  arvlCd?: string | number;
  btrainSttus?: string;
  lstcarAt?: string;
  recptnDt?: string;
  ordkey?: string;
  btrainNo?: string;
  bstatnNm?: string;
}

interface RawPosition {
  subwayId?: string;
  statnNm?: string;
  trainNo?: string;
  recptnDt?: string;
  updnLine?: string | number;
  statnTnm?: string;
  trainSttus?: string | number;
  directAt?: string | number;
  lstcarAt?: string | number;
}

interface SeoulSubwayResponse {
  errorMessage?: {
    status?: number;
    code?: string;
    message?: string;
  };
  status?: number;
  code?: string;
  message?: string;
  realtimeArrivalList?: RawArrival[];
  realtimePositionList?: RawPosition[];
}

/** SEOUL_SUBWAY_KEY 가 없을 때 던지는 고정 메시지 (호출부에서 "키 없음" 판별용) */
export const SUBWAY_MISSING_KEY = "SEOUL_SUBWAY_KEY 미설정";

export function hasSubwayKey(rawKey?: string): boolean {
  return !!rawKey?.trim();
}

/** 서울 열린데이터광장 KST 시각 문자열("YYYY-MM-DD HH:mm:ss" 또는 "YYYYMMDDHHmmss")을 Unix ms 로 변환 */
export function parseSeoulKstMs(raw: string | undefined, fallbackMs: number): number {
  if (!raw) return fallbackMs;
  const s = raw.trim();
  // "2026-12-13 23:45:08" 형태
  const m1 = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(s);
  if (m1) {
    const parsed = Date.parse(`${m1[1]}-${m1[2]}-${m1[3]}T${m1[4]}:${m1[5]}:${m1[6]}+09:00`);
    if (Number.isFinite(parsed) && Math.abs(fallbackMs - parsed) < 6 * 3600_000) {
      return Math.min(fallbackMs, parsed);
    }
  }
  // "20261213234508" 형태
  const m2 = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(s);
  if (m2) {
    const parsed = Date.parse(`${m2[1]}-${m2[2]}-${m2[3]}T${m2[4]}:${m2[5]}:${m2[6]}+09:00`);
    if (Number.isFinite(parsed) && Math.abs(fallbackMs - parsed) < 6 * 3600_000) {
      return Math.min(fallbackMs, parsed);
    }
  }
  return fallbackMs;
}

function normalizeStationName(raw?: string): string {
  if (!raw) return "";
  return raw.trim().replace(/역$/, "").replace(/\s+/g, "");
}

function normalizeTrainNo(raw?: string): string {
  if (!raw) return "";
  const cleaned = raw.trim().replace(/^K/i, "").replace(/^0+/, "");
  return cleaned || raw.trim();
}

function extractStationFromMsg(msg2: string, msg3: string): string {
  const c3 = normalizeStationName(msg3);
  if (c3 && CORRIDOR_STATIONS.has(c3)) return c3;
  // arvlMsg2 안의 "(당정)" 또는 "군포 출발" 형태에서 역명 추출
  for (const st of CORRIDOR_STATIONS) {
    if (msg2.includes(st) || msg3.includes(st)) return st;
  }
  if (c3) return c3;
  const paren = /\(([^)]+)\)/.exec(msg2);
  return paren ? normalizeStationName(paren[1]) : "";
}

function mapPositionStatusLabel(station: string, sttus: number): string {
  if (sttus === 0) return `${station} 진입`;
  if (sttus === 1) return `${station} 도착`;
  if (sttus === 2) return `${station} 출발`;
  if (sttus === 3) return `${station} 전역 출발`;
  return `${station} 운행 중`;
}

function mapDirectAt(directAt?: string | number): string {
  const code = String(directAt ?? "0").trim();
  if (code === "1") return "급행";
  if (code === "7") return "특급";
  return "일반";
}

/** 1호선 심야 비운행 시간대(01:15 ~ 04:45 KST) 여부 — 불필요한 API 할당량 소진 방지 */
function isSubwayClosedHour(): boolean {
  const { hhmm } = kstDateParts();
  return hhmm >= 115 && hhmm < 445;
}

async function fetchArrivals(key: string): Promise<RawArrival[]> {
  const url = `http://swopenAPI.seoul.go.kr/api/subway/${encodeURIComponent(key)}/json/realtimeStationArrival/0/16/${encodeURIComponent(UIWANG_STATION.query)}`;
  const res = await timedFetch(url, {}, 7_500);
  if (!res.ok) throw new Error(`지하철 도착 API HTTP ${res.status}`);

  const json = (await res.json()) as SeoulSubwayResponse;
  const code = json.errorMessage?.code ?? json.code;
  // INFO-200 = 막차 종료 등 현재 운행 열차 없음 (정상 빈 상태)
  if (code && code !== "INFO-000" && code !== "INFO-200") {
    throw new Error(`${code}: ${json.errorMessage?.message ?? json.message ?? "조회 오류"}`);
  }
  return (json.realtimeArrivalList ?? []).filter(
    (r) => !r.subwayId || r.subwayId === "1001",
  );
}

async function fetchLine1Positions(key: string): Promise<RawPosition[]> {
  const url = `http://swopenAPI.seoul.go.kr/api/subway/${encodeURIComponent(key)}/json/realtimePosition/0/100/${encodeURIComponent(UIWANG_STATION.lineName)}`;
  const res = await timedFetch(url, {}, 7_000);
  if (!res.ok) throw new Error(`지하철 위치 API HTTP ${res.status}`);

  const json = (await res.json()) as SeoulSubwayResponse;
  const code = json.errorMessage?.code ?? json.code;
  if (code && code !== "INFO-000" && code !== "INFO-200") {
    throw new Error(`${code}: ${json.errorMessage?.message ?? json.message ?? "조회 오류"}`);
  }
  return (json.realtimePositionList ?? []).filter(
    (r) => (!r.subwayId || r.subwayId === "1001") && CORRIDOR_STATIONS.has(normalizeStationName(r.statnNm)),
  );
}

export async function fetchUiwangSubway(rawKey?: string): Promise<SubwayPayload> {
  const key = rawKey?.trim();
  if (!key) throw new Error(SUBWAY_MISSING_KEY);

  const nowMs = Date.now();
  if (isSubwayClosedHour()) {
    return {
      stationName: UIWANG_STATION.name,
      lineName: UIWANG_STATION.lineName,
      lat: UIWANG_STATION.lat,
      lng: UIWANG_STATION.lng,
      up: [],
      down: [],
      trains: [],
      source: "seoul-live",
      observedAt: nowMs,
      updatedAt: new Date(nowMs).toISOString(),
    };
  }

  // 도착정보(의왕역 ETA)와 실시간 열차위치(경부선 의왕 구간 전편성)를 병렬 조회
  const [arrSettled, posSettled] = await Promise.allSettled([
    fetchArrivals(key),
    fetchLine1Positions(key),
  ]);

  if (arrSettled.status === "rejected" && posSettled.status === "rejected") {
    throw arrSettled.reason;
  }

  const arrRows = arrSettled.status === "fulfilled" ? arrSettled.value : [];
  const posRows = posSettled.status === "fulfilled" ? posSettled.value : [];

  const up: SubwayArrival[] = [];
  const down: SubwayArrival[] = [];
  const arrivalByTrain = new Map<string, SubwayArrival>();

  for (let i = 0; i < arrRows.length; i++) {
    const r = arrRows[i];
    const updn = String(r.updnLine ?? "");
    const direction: "up" | "down" = updn.includes("상행") || updn.includes("내선") ? "up" : "down";
    const sec = Number(r.barvlDt);
    const arvlCd = Number(r.arvlCd);
    const parsedStatus = Number.isFinite(arvlCd) ? arvlCd : null;
    const msg2 = String(r.arvlMsg2 ?? "").trim();
    const msg3 = String(r.arvlMsg3 ?? "").trim();
    const recptnDt = String(r.recptnDt ?? "").trim();
    const observedAt = parseSeoulKstMs(recptnDt, nowMs);
    const trainNo = String(r.btrainNo ?? "").trim();
    const currentStation = extractStationFromMsg(msg2, msg3);
    const trainType = String(r.btrainSttus ?? "일반").trim() || "일반";
    const isExpress = /급행|특급|ITX/i.test(trainType);
    const arvlMsg = msg2 || msg3;
    const etaSec = estimateUiwangEtaSec({
      rawBarvlDt: sec,
      statusCode: parsedStatus,
      direction,
      currentStation,
      arvlMsg,
      isExpress,
    });

    const item: SubwayArrival = {
      id: `${direction}:${trainNo || i}:${r.ordkey ?? i}`,
      trainNo: trainNo || undefined,
      direction,
      trainLineNm: String(r.trainLineNm ?? "").trim() || (direction === "up" ? "상행" : "하행"),
      arvlMsg,
      etaSec,
      statusCode: parsedStatus,
      currentStation: currentStation || undefined,
      trainType,
      isLast: String(r.lstcarAt ?? "") === "1",
      receivedAt: recptnDt,
      observedAt,
    };

    if (direction === "up") up.push(item);
    else down.push(item);

    const normNo = normalizeTrainNo(trainNo);
    if (normNo) {
      const keyNo = `${direction}:${normNo}`;
      const existing = arrivalByTrain.get(keyNo);
      if (!existing || (item.etaSec ?? 99999) < (existing.etaSec ?? 99999)) {
        arrivalByTrain.set(keyNo, item);
      }
    }
  }

  const sortByEta = (a: SubwayArrival, b: SubwayArrival) =>
    (a.etaSec ?? 99999) - (b.etaSec ?? 99999);
  up.sort(sortByEta);
  down.sort(sortByEta);

  // realtimePosition 과 realtimeStationArrival 을 trainNo 기준으로 융합해
  // 의왕역 진입 전·정차 중·출발 후 구간 열차까지 모두 실시간 추적 목록으로 구성한다.
  const trainsMap = new Map<string, SubwayLiveTrain>();
  const matchedArrivalKeys = new Set<string>();

  for (const p of posRows) {
    const direction: "up" | "down" = String(p.updnLine ?? "") === "0" ? "up" : "down";
    const rawNo = String(p.trainNo ?? "").trim();
    const normNo = normalizeTrainNo(rawNo);
    const stationName = normalizeStationName(p.statnNm);
    if (!stationName) continue;

    const keyNo = normNo ? `${direction}:${normNo}` : `${direction}:pos:${stationName}`;
    const arr = normNo ? arrivalByTrain.get(keyNo) : undefined;
    if (arr && normNo) matchedArrivalKeys.add(keyNo);

    const posObsMs = parseSeoulKstMs(p.recptnDt, nowMs);
    const posSttus = Number(p.trainSttus);
    const statusCode = Number.isFinite(posSttus) ? posSttus : (arr?.statusCode ?? 99);
    const trainType = arr?.trainType && arr.trainType !== "일반" ? arr.trainType : mapDirectAt(p.directAt);
    const isExpress = /급행|특급|ITX/i.test(trainType);
    const destination =
      String(p.statnTnm ?? "").trim() ||
      (arr?.trainLineNm ? arr.trainLineNm.split("-")[0]?.replace(/행$/, "").trim() : "") ||
      (direction === "up" ? "서울" : "수원");

    const observedAt = arr?.observedAt ? Math.max(posObsMs, arr.observedAt) : posObsMs;
    const posEtaSec =
      arr?.etaSec ??
      (stationName === "의왕"
        ? statusCode === 0
          ? 24
          : statusCode === 1
            ? 0
            : null
        : estimateUiwangEtaSec({
            rawBarvlDt: 0,
            statusCode: 99,
            direction,
            currentStation: stationName,
            arvlMsg: "",
            isExpress,
          }));

    trainsMap.set(keyNo, {
      id: keyNo,
      trainNo: rawNo || normNo || stationName,
      direction,
      destination,
      trainType,
      stationName,
      statusCode,
      etaSec: posEtaSec,
      arvlMsg: arr?.arvlMsg || mapPositionStatusLabel(stationName, statusCode),
      isLast: String(p.lstcarAt ?? "") === "1" || Boolean(arr?.isLast),
      observedAt,
      source: arr ? "position+arrival" : "position",
    });
  }

  // realtimePosition 에 없거나 API 제한 시에도 realtimeStationArrival 열차를 빠짐없이 포함
  for (const arr of [...up.slice(0, 6), ...down.slice(0, 6)]) {
    const normNo = normalizeTrainNo(arr.trainNo);
    const keyNo = normNo ? `${arr.direction}:${normNo}` : arr.id;
    if (matchedArrivalKeys.has(keyNo) || trainsMap.has(keyNo)) continue;

    const stationName = arr.currentStation || (arr.statusCode != null && arr.statusCode <= 2 ? "의왕" : "");
    // arvlCd 3(전역출발)·4(전역진입)·5(전역도착)에서 arvlMsg3가 이미 직전 역명(당정/성균관대)을 가리키면
    // 해당 역 기준 상태(2 출발 / 0 진입 / 1 도착)로 정규화해 1역 뒤로 밀리지 않게 보정한다.
    let statusCode = arr.statusCode ?? 99;
    if (stationName && stationName !== "의왕") {
      if (statusCode === 3) statusCode = 2;
      else if (statusCode === 4) statusCode = 0;
      else if (statusCode === 5) statusCode = 1;
    }
    const destination =
      arr.trainLineNm.split("-")[0]?.replace(/행$/, "").trim() ||
      (arr.direction === "up" ? "서울" : "수원");

    trainsMap.set(keyNo, {
      id: keyNo,
      trainNo: arr.trainNo || arr.id,
      direction: arr.direction,
      destination,
      trainType: arr.trainType,
      stationName,
      statusCode,
      etaSec: arr.etaSec,
      arvlMsg: arr.arvlMsg,
      isLast: arr.isLast,
      observedAt: arr.observedAt ?? nowMs,
      source: "arrival",
    });
  }

  const trains = [...trainsMap.values()];
  const obsValues = trains
    .map((t) => t.observedAt)
    .filter((v) => Number.isFinite(v) && v > 0);
  const latestObservedAt = obsValues.length > 0 ? Math.max(...obsValues) : nowMs;

  return {
    stationName: UIWANG_STATION.name,
    lineName: UIWANG_STATION.lineName,
    lat: UIWANG_STATION.lat,
    lng: UIWANG_STATION.lng,
    up: up.slice(0, 6),
    down: down.slice(0, 6),
    trains,
    source: "seoul-live",
    observedAt: latestObservedAt,
    updatedAt: new Date(latestObservedAt).toISOString(),
  };
}
