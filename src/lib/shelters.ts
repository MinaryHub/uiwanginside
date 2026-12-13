import {
  asArray,
  createInFlight,
  createTtlCache,
  normalizeServiceKey,
  timedFetch,
} from "./fetcher";
import { dongFor, isInsideUiwang as inUiwang } from "./geo";
import type { ShelterItem, ShelterKind, SheltersPayload } from "./types";

/**
 * 무더위·한파 쉼터 조회.
 *
 * 행정안전부 재난안전데이터공유플랫폼 통합 쉼터 API (DSSP-IF-10941, SAFETY_DATA_KEY)
 * — 한파쉼터(1), 무더위쉼터(2), 지진옥외대피장소(3) 를 한 번에 지원한다.
 *
 * 과거에는 공공데이터포털 `1741000/HeatWaveShelter2` 를 2순위 폴백으로 썼으나,
 * 해당 오픈API 는 폐기되어(NO_OPENAPI_SERVICE_ERROR / returnReasonCode 12,
 * type=json 으로 호출하면 HTTP 400) 더 이상 동작하지 않는다. data.go.kr 의
 * '행정안전부_무더위쉼터'도 LINK 유형이라 safetydata.go.kr 로 연결된다.
 * 폴백이 남아 있으면 실제 원인(safetydata 키 문제)이 "HTTP 400" 으로 가려지므로 제거했다.
 */
const SAFETY_ENDPOINT = "https://www.safetydata.go.kr/V2/api/DSSP-IF-10941";

const cache = createTtlCache<SheltersPayload>(6 * 3600_000, 2);
const inFlight = createInFlight<SheltersPayload>();

function mapSafetyKind(code: string | number | undefined): ShelterKind {
  const s = String(code ?? "").trim();
  if (s === "1") return "cold";
  if (s === "3") return "quake";
  return "heat";
}

async function fetchFromSafetyData(rawKey: string): Promise<SheltersPayload> {
  const key = normalizeServiceKey(rawKey);
  const url =
    `${SAFETY_ENDPOINT}?serviceKey=${key}&returnType=json&pageNo=1&numOfRows=300` +
    `&startLot=126.919&endLot=127.057&startLat=37.29&endLat=37.426`;
  const res = await timedFetch(url, {}, 12_000);
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status} — ${text.slice(0, 160)}`);
  if (text.trimStart().startsWith("<")) {
    const m = /<(?:errorMsg|resultMsg)>([^<]+)<\/(?:errorMsg|resultMsg)>/.exec(text);
    throw new Error(m?.[1] ?? "재난안전데이터공유플랫폼 API 인증 오류");
  }

  const json = JSON.parse(text) as {
    header?: { resultCode?: string; resultMsg?: string; errorMsg?: string };
    body?: Record<string, unknown>[];
  };
  const code = json.header?.resultCode;
  if (code && code !== "00") {
    // 30 = 등록되지 않은 서비스키 (키 오타 또는 해당 데이터 활용신청 미승인)
    const hint =
      code === "30"
        ? " — SAFETY_DATA_KEY 를 확인하고 safetydata.go.kr 에서 쉼터 데이터 활용신청이 승인됐는지 보세요"
        : "";
    throw new Error(`${code}: ${json.header?.errorMsg ?? json.header?.resultMsg ?? "오류"}${hint}`);
  }

  const rows = asArray<Record<string, unknown>>(json.body);
  const shelters: ShelterItem[] = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const name = String(r.REARE_NM ?? r.RSTR_NM ?? r.SHLT_NM ?? "").trim();
    const addr = String(r.RONA_DADDR ?? r.DTL_ADRES ?? r.ADDR ?? "").trim();
    const lat = Number(r.LAT ?? r.LA);
    const lng = Number(r.LOT ?? r.LO);
    if (!name || !Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    if (!inUiwang(lat, lng)) continue;

    const kind = mapSafetyKind(r.SHLT_SE_CD as string | number | undefined);
    const cap = Number(r.USE_PSBL_NMPR ?? r.ACT_PSBL_NMPR);
    shelters.push({
      id: `sd:${kind}:${r.MNG_SN ?? r.RSTR_FCLTY_NO ?? i}`,
      kind,
      name,
      facilityType: String(r.FCLTY_TY_NM ?? r.SHLT_SE_NM ?? "").trim(),
      address: addr,
      lat,
      lng,
      dong: dongFor(lat, lng) ?? "",
      capacity: Number.isFinite(cap) && cap > 0 ? cap : null,
      useHours: String(r.WKDAY_OPER_BEGIN_TIME ?? "").trim(),
      coolingInfo: "",
    });
  }

  return {
    shelters,
    source: "safetydata",
    updatedAt: new Date().toISOString(),
  };
}

export async function fetchUiwangShelters(opts: {
  safetyKey?: string;
}): Promise<SheltersPayload> {
  const hit = cache.get("uiwang");
  if (hit) return hit;

  return inFlight("uiwang", async () => {
    if (!opts.safetyKey) throw new Error("SAFETY_DATA_KEY 가 설정되지 않았습니다");
    const data = await fetchFromSafetyData(opts.safetyKey);
    cache.set("uiwang", data);
    return data;
  });
}
