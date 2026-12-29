import { XMLParser } from "fast-xml-parser";
import {
  asArray,
  kstDateParts,
  normalizeServiceKey,
  nowISO,
  timedFetch,
} from "./fetcher";
import { fetchWithSharedCache } from "./sharedCache";
import type { AptTradePayload, AptTradeRecord } from "./types";

/**
 * 국토교통부 아파트 매매 실거래가 공개자료 (의왕시 LAWD_CD = 41430).
 *
 * data.go.kr '국토교통부_아파트 매매 실거래가 상세 자료' (`RTMSDataSvcAptTradeDev`) 또는
 * '국토교통부_아파트매매 실거래 상세 자료' (`RTMSDataSvcAptTrade`) 를 조회한다.
 * 의왕시 월별 거래 건수는 수십~수백 건 규모이므로 최근 2개월 전체를 24시간 공용 캐시한 뒤
 * 선택한 3D 건물의 단지명·법정동·지번으로 즉시 매칭한다.
 */
const LAWD_CD = "41430";
const ENDPOINTS = [
  "https://apis.data.go.kr/1613000/RTMSDataSvcAptTradeDev/getRTMSDataSvcAptTradeDev",
  "https://apis.data.go.kr/1613000/RTMSDataSvcAptTrade/getRTMSDataSvcAptTrade",
];

const parser = new XMLParser({ ignoreAttributes: true, parseTagValue: false });

export function aptTradeKey(): string | undefined {
  return (
    process.env.APT_TRADE_SERVICE_KEY ||
    process.env.BUILDING_SERVICE_KEY ||
    process.env.KMA_SERVICE_KEY
  );
}

export function formatKoreanManwon(manwon: number): string {
  if (!Number.isFinite(manwon) || manwon <= 0) return "";
  const eok = Math.floor(manwon / 10_000);
  const rem = manwon % 10_000;
  if (eok > 0 && rem > 0) return `${eok}억 ${rem.toLocaleString("ko-KR")}만`;
  if (eok > 0) return `${eok}억`;
  return `${manwon.toLocaleString("ko-KR")}만`;
}

function recentDealMonths(count = 2): string[] {
  const { ymd } = kstDateParts();
  let y = Number(ymd.slice(0, 4));
  let m = Number(ymd.slice(4, 6));
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    out.push(`${y}${String(m).padStart(2, "0")}`);
    m -= 1;
    if (m <= 0) {
      m = 12;
      y -= 1;
    }
  }
  return out;
}

function cleanAptKey(raw: string): string {
  return raw
    .replace(/^경기도\s*의왕시\s*/g, "")
    .replace(/\([^)]*\)/g, "")
    .replace(/\b\d{1,4}\s*동\b/g, "")
    .replace(/아파트|단지|공동주택|\s+/g, "")
    .toLowerCase();
}

async function fetchMonthTrades(rawKey: string, dealYmd: string): Promise<AptTradeRecord[]> {
  const key = normalizeServiceKey(rawKey);
  let lastErr: Error | null = null;

  for (const endpoint of ENDPOINTS) {
    const url = `${endpoint}?serviceKey=${key}&LAWD_CD=${LAWD_CD}&DEAL_YMD=${dealYmd}&pageNo=1&numOfRows=500`;
    const res = await timedFetch(url, {}, 8_000);
    const text = await res.text();

    if (
      res.status === 403 ||
      text.includes("SERVICE_KEY_IS_NOT_REGISTERED") ||
      text.includes("returnReasonCode>30<") ||
      text.includes('"returnReasonCode":"30"')
    ) {
      lastErr = new Error("UNSUBSCRIBED_APT_TRADE_KEY");
      continue;
    }
    if (!res.ok) {
      lastErr = new Error(`HTTP ${res.status}`);
      continue;
    }

    const json = parser.parse(text);
    const code = String(json?.response?.header?.resultCode ?? "");
    if (code && code !== "00" && code !== "000") {
      lastErr = new Error(`${code}: ${json?.response?.header?.resultMsg ?? "오류"}`);
      continue;
    }

    const items = asArray<Record<string, string | undefined>>(json?.response?.body?.items?.item);
    const out: AptTradeRecord[] = [];
    for (const it of items) {
      // 해제된 거래(cdealType = 'O')는 제외
      if (String(it.cdealType ?? it["해제여부"] ?? "").trim().toUpperCase() === "O") continue;
      const aptName = String(it.aptNm ?? it["아파트"] ?? "").trim();
      const rawAmt = String(it.dealAmount ?? it["거래금액"] ?? "").replace(/[^0-9]/g, "");
      const priceManwon = Number(rawAmt);
      if (!aptName || !Number.isFinite(priceManwon) || priceManwon <= 0) continue;

      const areaM2 = Number(String(it.excluUseAr ?? it["전용면적"] ?? "0").trim());
      const floor = Number(String(it.floor ?? it["층"] ?? "0").trim());
      const y = String(it.dealYear ?? it["년"] ?? dealYmd.slice(0, 4)).trim();
      const m = String(it.dealMonth ?? it["월"] ?? dealYmd.slice(4, 6)).trim().padStart(2, "0");
      const d = String(it.dealDay ?? it["일"] ?? "1").trim().padStart(2, "0");
      const dong = String(it.umdNm ?? it["법정동"] ?? "").trim();
      const jibun = String(it.jibun ?? it["지번"] ?? "").trim();
      const buildYearNum = Number(String(it.buildYear ?? it["건축년도"] ?? "").trim());

      out.push({
        aptName,
        dong,
        jibun,
        areaM2: Number.isFinite(areaM2) ? Math.round(areaM2 * 10) / 10 : 0,
        floor: Number.isFinite(floor) ? floor : 0,
        priceManwon,
        priceLabel: formatKoreanManwon(priceManwon),
        dealDate: `${y}.${m}.${d}`,
        buildYear: Number.isFinite(buildYearNum) && buildYearNum > 1950 ? buildYearNum : null,
      });
    }
    return out;
  }

  throw lastErr ?? new Error("아파트 실거래가 API 응답 오류");
}

async function loadRecentUiwangTrades(): Promise<{
  trades: AptTradeRecord[];
  subscribed: boolean;
}> {
  const key = aptTradeKey();
  if (!key) return { trades: [], subscribed: false };

  try {
    const months = recentDealMonths(2);
    const cached = await fetchWithSharedCache<AptTradeRecord[]>({
      key: `molit:apt-trade:${months[0]}`,
      ttlMs: 24 * 3600_000,
      staleMaxMs: 14 * 24 * 3600_000,
      failCooldownMs: 10 * 60_000,
      fetcher: async () => {
        const results = await Promise.all(months.map((ym) => fetchMonthTrades(key, ym)));
        const all = results
          .flat()
          .sort((a, b) => b.dealDate.localeCompare(a.dealDate));
        return { value: all };
      },
    });
    return { trades: cached.value, subscribed: true };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    if (message.includes("UNSUBSCRIBED")) {
      return { trades: [], subscribed: false };
    }
    throw e;
  }
}

export async function queryBuildingAptTrades(params: {
  name?: string;
  lotAddress?: string;
  dong?: string;
}): Promise<AptTradePayload> {
  const key = aptTradeKey();
  if (!key) {
    return {
      matchedAptName: null,
      trades: [],
      configured: false,
      subscribed: false,
      updatedAt: nowISO(),
    };
  }

  const { trades, subscribed } = await loadRecentUiwangTrades();
  if (!subscribed || trades.length === 0) {
    return {
      matchedAptName: null,
      trades: [],
      configured: true,
      subscribed,
      updatedAt: nowISO(),
    };
  }

  const targetKey = cleanAptKey(params.name ?? "");
  const lotMatch = /(\S+동)\s+(\d+(?:-\d+)?)/.exec(params.lotAddress ?? "");
  const lotDong = lotMatch?.[1] ?? "";
  const lotJibun = lotMatch?.[2] ?? "";

  const matched = trades.filter((t) => {
    if (lotDong && lotJibun && t.dong === lotDong && t.jibun === lotJibun) return true;
    if (!targetKey || targetKey.length < 2) return false;
    const tk = cleanAptKey(t.aptName);
    return tk.length >= 2 && (tk.includes(targetKey) || targetKey.includes(tk));
  });

  return {
    matchedAptName: matched[0]?.aptName ?? null,
    trades: matched.slice(0, 5),
    configured: true,
    subscribed: true,
    updatedAt: nowISO(),
  };
}

export async function probeAptTrade(): Promise<{ subscribed: boolean; count: number; ym: string }> {
  const key = aptTradeKey();
  const ym = recentDealMonths(1)[0];
  if (!key) return { subscribed: false, count: 0, ym };
  try {
    const rows = await fetchMonthTrades(key, ym);
    return { subscribed: true, count: rows.length, ym };
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    if (m.includes("UNSUBSCRIBED")) return { subscribed: false, count: 0, ym };
    throw e;
  }
}
