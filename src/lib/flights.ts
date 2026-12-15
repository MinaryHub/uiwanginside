import { timedFetch } from "./fetcher";
import { isInsideUiwang, haversine } from "./geo";
import { fetchWithSharedCache } from "./sharedCache";
import { UIWANG } from "./uiwang";
import { UIWANG_BBOX } from "./uiwang-boundary";
import type { Aircraft, FlightsPayload } from "./types";

const ADSB_LOL_URL = `https://api.adsb.lol/v2/point/${UIWANG.center.lat}/${UIWANG.center.lng}/14`;
const ADSB_FI_URL = `https://opendata.adsb.fi/api/v2/lat/${UIWANG.center.lat}/lon/${UIWANG.center.lng}/dist/14`;

const AIRLINE_KO: Record<string, string> = {
  KAL: "대한항공",
  AAR: "아시아나항공",
  JJA: "제주항공",
  JNA: "진에어",
  TWB: "티웨이항공",
  ABL: "에어부산",
  ASV: "에어서울",
  ESR: "이스타항공",
  EOK: "이스타항공",
  APZ: "에어프레미아",
  EOK2: "이스타항공",
  ARK: "에어로케이",
  AIH: "에어인천",
  ANA: "전일본공수",
  JAL: "일본항공",
  APJ: "피치항공",
  CES: "중국동방항공",
  CSN: "중국남방항공",
  CCA: "중국국제항공",
  CSH: "상하이항공",
  CQH: "춘추항공",
  DKH: "준야오항공",
  CPA: "캐세이퍼시픽",
  HKE: "홍콩익스프레스",
  EVA: "에바항공",
  CAL: "중화항공",
  SJX: "스타룩스항공",
  SIA: "싱가포르항공",
  TGW: "스쿠트항공",
  THA: "타이항공",
  VNM: "베트남항공",
  VJC: "비엣젯항공",
  PAL: "필리핀항공",
  CEB: "세부퍼시픽",
  MAS: "말레이시아항공",
  GIA: "가루다인도네시아",
  THY: "터키항공",
  UAE: "에미레이트항공",
  QTR: "카타르항공",
  ETD: "에티하드항공",
  DLH: "루프트한자",
  AFR: "에어프랑스",
  KLM: "KLM 네덜란드",
  FIN: "핀에어",
  LOT: "LOT 폴란드",
  UAL: "유나이티드항공",
  DAL: "델타항공",
  AAL: "아메리칸항공",
  ACA: "에어캐나다",
  FDX: "페덱스 화물",
  UPS: "UPS 화물",
  GTI: "아틀라스항공",
  CLX: "카고룩스",
  KAF: "공군",
  ROK: "군용기",
};

const AIRCRAFT_TYPE_LABEL: Record<string, string> = {
  B737: "B737-700",
  B738: "B737-800",
  B739: "B737-900",
  B38M: "B737 MAX 8",
  B39M: "B737 MAX 9",
  B744: "B747-400",
  B748: "B747-8",
  B763: "B767-300",
  B772: "B777-200",
  B77L: "B777F/LR",
  B77W: "B777-300ER",
  B788: "B787-8 드림라이너",
  B789: "B787-9 드림라이너",
  B78X: "B787-10 드림라이너",
  A20N: "A320neo",
  A21N: "A321neo",
  A319: "A319",
  A320: "A320",
  A321: "A321",
  A332: "A330-200",
  A333: "A330-300",
  A339: "A330-900neo",
  A359: "A350-900",
  A35K: "A350-1000",
  A388: "A380-800",
  BCS3: "A220-300",
  BE9L: "비치크래프트 킹에어",
  C172: "세스나 172",
  B412: "벨 412 헬기",
  S76: "시코르스키 헬기",
};

interface RawAdsbAircraft {
  hex?: string;
  flight?: string;
  r?: string;
  t?: string;
  lat?: number;
  lon?: number;
  alt_baro?: number | string;
  alt_geom?: number | string;
  gs?: number;
  track?: number;
  baro_rate?: number;
  geom_rate?: number;
  seen_pos?: number;
}

function decodeAirline(callsign: string, reg: string): string {
  if (callsign.length >= 3) {
    const prefix = callsign.slice(0, 3).toUpperCase();
    if (AIRLINE_KO[prefix]) return AIRLINE_KO[prefix];
  }
  if (reg.startsWith("HL")) return "국내 등록 항공기";
  return callsign ? "민간/국제 항공편" : "미식별 항공기";
}

function decodeType(code: string): string {
  const c = code.trim().toUpperCase();
  if (!c) return "항공기";
  return AIRCRAFT_TYPE_LABEL[c] ?? c;
}

/**
 * 항공기의 현재 위치와 비행 방위(heading)·속도(speedMps)가 의왕시 상공(경계 + ~800m 완충)을
 * 지나가고 있거나 160초 이내 진입할 예정인지 판별한다.
 *
 * - 이미 의왕시 내부면 `etaSec = 0`
 * - 전방 직진 항로가 의왕시 상공을 관통하면 예상 진입 초(`etaSec`) 반환
 * - 의왕시와 무관한 김포·인천 이착륙 항공기는 제외
 */
function estimateUiwangCrossingSec(
  lat: number,
  lng: number,
  headingDeg: number,
  speedMps: number,
): { inUiwang: boolean; etaSec: number | null; nearBorder: boolean } {
  const inside = isInsideUiwang(lat, lng);
  if (inside) return { inUiwang: true, etaSec: 0, nearBorder: true };

  // 의왕시 중심으로부터 16km 초과면 제외
  const distToCenter = haversine(lat, lng, UIWANG.center.lat, UIWANG.center.lng);
  if (distToCenter > 16_000) return { inUiwang: false, etaSec: null, nearBorder: false };

  // 경계 바로 인접(약 1.4km 완충 바운딩 박스) — 의왕 상공을 막 빠져나가거나 스쳐 지나가는 항공기
  const padLat = 0.012;
  const padLng = 0.015;
  const minLat = UIWANG_BBOX.minLat - padLat;
  const maxLat = UIWANG_BBOX.maxLat + padLat;
  const minLng = UIWANG_BBOX.minLng - padLng;
  const maxLng = UIWANG_BBOX.maxLng + padLng;

  const inNearPad = lat >= minLat && lat <= maxLat && lng >= minLng && lng <= maxLng;
  if (inNearPad) {
    return { inUiwang: false, etaSec: 5, nearBorder: true };
  }

  // 전방 160초 동안 10초 간격으로 항로 레이가 의왕시 바운딩 박스를 통과하는지 확인
  const effSpeed = Math.max(45, speedMps);
  const rad = (headingDeg * Math.PI) / 180;
  const cosLat = Math.cos((lat * Math.PI) / 180);
  const dLatPerSec = (Math.cos(rad) * effSpeed) / 111_132;
  const dLngPerSec = (Math.sin(rad) * effSpeed) / (111_320 * Math.max(0.2, cosLat));

  for (let t = 10; t <= 160; t += 10) {
    const pLat = lat + dLatPerSec * t;
    const pLng = lng + dLngPerSec * t;
    if (
      pLat >= UIWANG_BBOX.minLat - 0.005 &&
      pLat <= UIWANG_BBOX.maxLat + 0.005 &&
      pLng >= UIWANG_BBOX.minLng - 0.006 &&
      pLng <= UIWANG_BBOX.maxLng + 0.006
    ) {
      return { inUiwang: false, etaSec: t, nearBorder: false };
    }
  }

  return { inUiwang: false, etaSec: null, nearBorder: false };
}

function normalizeAircraftList(
  rawList: RawAdsbAircraft[],
  observedAt: number,
): Aircraft[] {
  const out: Aircraft[] = [];
  const seenHex = new Set<string>();

  for (const a of rawList) {
    const hex = String(a.hex ?? "").trim().toLowerCase();
    if (!hex || seenHex.has(hex)) continue;
    if (typeof a.lat !== "number" || typeof a.lon !== "number") continue;
    if (!Number.isFinite(a.lat) || !Number.isFinite(a.lon)) continue;
    // 지상 주기/활주 항공기 제외
    if (a.alt_baro === "ground") continue;
    const altFtRaw =
      typeof a.alt_baro === "number"
        ? a.alt_baro
        : typeof a.alt_geom === "number"
          ? a.alt_geom
          : null;
    if (altFtRaw === null || altFtRaw < 300) continue;
    // 최근 45초 이내 위치가 수신된 항공기만 표시
    if (typeof a.seen_pos === "number" && a.seen_pos > 45) continue;

    const speedKt = typeof a.gs === "number" && Number.isFinite(a.gs) ? a.gs : 180;
    const speedMps = speedKt * 0.514444;
    const heading =
      typeof a.track === "number" && Number.isFinite(a.track)
        ? ((a.track % 360) + 360) % 360
        : 0;

    const crossing = estimateUiwangCrossingSec(a.lat, a.lon, heading, speedMps);
    if (!crossing.inUiwang && crossing.etaSec === null) continue;

    seenHex.add(hex);
    const callsign = String(a.flight ?? "").trim().toUpperCase();
    const registration = String(a.r ?? "").trim().toUpperCase();
    const aircraftType = String(a.t ?? "").trim().toUpperCase();
    const vRate =
      typeof a.baro_rate === "number" && Number.isFinite(a.baro_rate)
        ? Math.round(a.baro_rate)
        : typeof a.geom_rate === "number" && Number.isFinite(a.geom_rate)
          ? Math.round(a.geom_rate)
          : 0;

    const verticalStatus: Aircraft["verticalStatus"] =
      vRate >= 250 ? "climbing" : vRate <= -250 ? "descending" : "level";

    out.push({
      icao: hex,
      callsign: callsign || registration || hex.toUpperCase(),
      airline: decodeAirline(callsign, registration),
      registration,
      aircraftType,
      aircraftLabel: decodeType(aircraftType),
      lat: a.lat,
      lng: a.lon,
      altFt: Math.round(altFtRaw),
      altM: Math.round(altFtRaw * 0.3048),
      speedKt: Math.round(speedKt),
      speedKmh: Math.round(speedKt * 1.852),
      heading: Math.round(heading * 10) / 10,
      verticalRateFpm: vRate,
      verticalStatus,
      inUiwang: crossing.inUiwang,
      etaToUiwangSec: crossing.etaSec,
      observedAt:
        typeof a.seen_pos === "number" && a.seen_pos > 0
          ? observedAt - Math.round(a.seen_pos * 1000)
          : observedAt,
    });
  }

  // 의왕 상공 내부 → 진입 임박 순으로 정렬
  out.sort((a, b) => {
    if (a.inUiwang !== b.inUiwang) return a.inUiwang ? -1 : 1;
    return (a.etaToUiwangSec ?? 999) - (b.etaToUiwangSec ?? 999) || a.altFt - b.altFt;
  });
  return out.slice(0, 14);
}

async function fetchFromAdsbLol(): Promise<{ list: RawAdsbAircraft[]; now: number }> {
  const res = await timedFetch(
    ADSB_LOL_URL,
    { headers: { Accept: "application/json", "User-Agent": "uiwanginside/1.0" } },
    4_500,
  );
  if (!res.ok) throw new Error(`adsb.lol HTTP ${res.status}`);
  const json = (await res.json()) as { ac?: RawAdsbAircraft[]; now?: number };
  return {
    list: Array.isArray(json.ac) ? json.ac : [],
    now: typeof json.now === "number" && json.now > 1_600_000_000_000 ? json.now : Date.now(),
  };
}

async function fetchFromAdsbFi(): Promise<{ list: RawAdsbAircraft[]; now: number }> {
  const res = await timedFetch(
    ADSB_FI_URL,
    { headers: { Accept: "application/json", "User-Agent": "uiwanginside/1.0" } },
    4_500,
  );
  if (!res.ok) throw new Error(`adsb.fi HTTP ${res.status}`);
  const json = (await res.json()) as { aircraft?: RawAdsbAircraft[]; now?: number };
  return {
    list: Array.isArray(json.aircraft) ? json.aircraft : [],
    now: typeof json.now === "number" && json.now > 1_600_000_000_000 ? json.now : Date.now(),
  };
}

/** 의왕시 관내 상공 통과·진입 항공기를 ADS-B 공개 피드(adsb.lol → adsb.fi)에서 조회한다 */
export async function fetchUiwangFlights(): Promise<FlightsPayload> {
  const cached = await fetchWithSharedCache<FlightsPayload>({
    key: "flights:uiwang:v1",
    ttlMs: 8_000,
    staleMaxMs: 45_000,
    failCooldownMs: 12_000,
    useDb: false, // 8초 초단기 항공기 위치는 인스턴스 메모리 + CDN 공유만으로 충분
    fetcher: async () => {
      let source: FlightsPayload["source"] = "adsb.lol";
      let raw: { list: RawAdsbAircraft[]; now: number };
      try {
        raw = await fetchFromAdsbLol();
      } catch {
        source = "adsb.fi";
        raw = await fetchFromAdsbFi();
      }

      const observedAt = Date.now();
      const aircraft = normalizeAircraftList(raw.list, observedAt);
      const overheadCount = aircraft.filter((a) => a.inUiwang).length;
      return {
        value: {
          aircraft,
          overheadCount,
          source,
          observedAt,
          updatedAt: new Date(observedAt).toISOString(),
        },
      };
    },
  });

  return cached.value;
}
