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
  return c3;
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
    const msg2 = String(r.arvlMsg2 ?? "").trim();
    const msg3 = String(r.arvlMsg3 ?? "").trim();
    const recptnDt = String(r.recptnDt ?? "").trim();
    const observedAt = parseSeoulKstMs(recptnDt, nowMs);
    const trainNo = String(r.btrainNo ?? "").trim();
    const currentStation = extractStationFromMsg(msg2, msg3);

    const item: SubwayArrival = {
      id: `${direction}:${trainNo || i}:${r.ordkey ?? i}`,
      trainNo: trainNo || undefined,
      direction,
      trainLineNm: String(r.trainLineNm ?? "").trim() || (direction === "up" ? "상행" : "하행"),
      arvlMsg: msg2 || msg3,
      etaSec: Number.isFinite(sec) && sec >= 0 ? sec : null,
      statusCode: Number.isFinite(arvlCd) ? arvlCd : null,
      currentStation: currentStation || undefined,
      trainType: String(r.btrainSttus ?? "일반").trim() || "일반",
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
    const destination =
      String(p.statnTnm ?? "").trim() ||
      (arr?.trainLineNm ? arr.trainLineNm.split("-")[0]?.replace(/행$/, "").trim() : "") ||
      (direction === "up" ? "서울" : "수원");

    const observedAt = arr?.observedAt ? Math.max(posObsMs, arr.observedAt) : posObsMs;

    trainsMap.set(keyNo, {
      id: keyNo,
      trainNo: rawNo || normNo || stationName,
      direction,
      destination,
      trainType,
      stationName,
      statusCode,
      etaSec: arr?.etaSec ?? null,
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
    const statusCode = arr.statusCode ?? 99;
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
