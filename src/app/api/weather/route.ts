import {
  timedFetch,
  ok,
  fail,
  nowISO,
  normalizeServiceKey,
  kstDateParts,
  parseDataGoKr,
  asArray,
} from "@/lib/fetcher";
import { fetchWithSharedCache } from "@/lib/sharedCache";
import { UIWANG } from "@/lib/uiwang";
import { fetchAlerts } from "@/lib/alerts";
import type { WeatherPayload, WeatherForecastItem } from "@/lib/types";

export const dynamic = "force-dynamic";

const CACHE_SEC = 600;

const KMA_BASE = "https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0";

const SKY: Record<string, string> = { "1": "맑음", "3": "구름많음", "4": "흐림" };
const PTY: Record<string, string> = {
  "0": "없음",
  "1": "비",
  "2": "비/눈",
  "3": "눈",
  "4": "소나기",
  "5": "빗방울",
  "6": "빗방울/눈날림",
  "7": "눈날림",
};

interface KmaItem {
  category: string;
  obsrValue?: string;
  fcstValue?: string;
  fcstDate?: string;
  fcstTime?: string;
}

/** 초단기실황: 매시 40분 이후 제공 → 45분 여유를 두고 기준 시각 산출 */
function ncstBaseTime() {
  const { minute } = kstDateParts();
  const offsetMin = minute < 45 ? 60 + minute : minute;
  const base = kstDateParts(-offsetMin * 60_000);
  return { date: base.ymd, hour: base.hh };
}

/** 단기예보 발표 시각: 02,05,08,11,14,17,20,23시 (+15분 여유) */
function vilageBase() {
  const slots = [2, 5, 8, 11, 14, 17, 20, 23];
  const { ymd, hour, minute } = kstDateParts();
  const usable = slots.filter((s) => hour > s || (hour === s && minute >= 15));
  if (usable.length === 0) {
    const yesterday = kstDateParts(-86_400_000);
    return { date: yesterday.ymd, time: "2300" };
  }
  return { date: ymd, time: `${String(usable[usable.length - 1]).padStart(2, "0")}00` };
}

async function callKma(path: string, params: Record<string, string>, key: string) {
  const qs = new URLSearchParams({
    dataType: "JSON",
    numOfRows: "1000",
    pageNo: "1",
    nx: String(UIWANG.grid.nx),
    ny: String(UIWANG.grid.ny),
    ...params,
  });
  const res = await timedFetch(
    `${KMA_BASE}/${path}?serviceKey=${normalizeServiceKey(key)}&${qs}`,
  );
  const json = parseDataGoKr(await res.text()) as {
    response?: { body?: { items?: { item?: KmaItem | KmaItem[] } } };
  };
  return asArray<KmaItem>(json?.response?.body?.items?.item);
}

function parseNum(v: string | null | undefined): number | null {
  if (v == null || v.trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function parseHumidity(v: string | null | undefined): number | null {
  const n = parseNum(v);
  if (n == null || n < 0 || n > 100) return null;
  return Math.round(n);
}

/** 기상청 SNO("적설없음" · "1.0cm 미만" · "2.5cm" · "5.0cm 이상") → cm 숫자 */
function parseSnowCm(v: string | null | undefined): number | null {
  if (!v) return null;
  const s = v.trim();
  if (!s || s === "적설없음" || s === "0" || s === "-") return 0;
  if (/미만/.test(s)) {
    const m = /([\d.]+)/.exec(s);
    return m ? Math.max(0.2, Number(m[1]) * 0.5) : 0.5;
  }
  const m = /([\d.]+)/.exec(s);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

const EMPTY: WeatherPayload = {
  now: null,
  forecast: [],
  alerts: [],
  source: "kma",
  updatedAt: "",
};

export async function GET() {
  const key = process.env.KMA_SERVICE_KEY;
  if (!key) {
    return fail(EMPTY, "기상청 인증키가 설정되지 않았습니다.");
  }

  try {
    const cached = await fetchWithSharedCache<WeatherPayload>({
      key: "weather:v4",
      ttlMs: 5 * 60_000,
      staleMaxMs: 2 * 3600_000,
      failCooldownMs: 60_000,
      fetcher: async () => {
        const nb = ncstBaseTime();
        const vb = vilageBase();

        const [ncstRes, fcstRes, alerts] = await Promise.all([
          callKma("getUltraSrtNcst", { base_date: nb.date, base_time: `${nb.hour}00` }, key).then(
            (v) => ({ ok: true as const, value: v }),
            (e) => ({ ok: false as const, error: e }),
          ),
          callKma("getVilageFcst", { base_date: vb.date, base_time: vb.time }, key).then(
            (v) => ({ ok: true as const, value: v }),
            (e) => ({ ok: false as const, error: e }),
          ),
          fetchAlerts().catch((e) => {
            console.error("[weather:alerts]", e);
            return [];
          }),
        ]);

        if (!ncstRes.ok && !fcstRes.ok) {
          throw ncstRes.error;
        }

        const ncst = ncstRes.ok ? ncstRes.value : [];
        const fcst = fcstRes.ok ? fcstRes.value : [];

        const pick = (cat: string) =>
          ncst.find((i) => i.category === cat)?.obsrValue ?? null;

        const buckets = new Map<string, Record<string, string>>();
        for (const it of fcst) {
          if (!it.fcstDate || !it.fcstTime) continue;
          const k = `${it.fcstDate}${it.fcstTime}`;
          const b = buckets.get(k) ?? {};
          b[it.category] = it.fcstValue ?? "";
          buckets.set(k, b);
        }
        const cutoff = Date.now() - 30 * 60_000;
        const forecast: WeatherForecastItem[] = [...buckets.entries()]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([k, v]) => {
            const iso = `${k.slice(0, 4)}-${k.slice(4, 6)}-${k.slice(6, 8)}T${k.slice(8, 10)}:00:00+09:00`;
            const ts = Date.parse(iso);
            return {
              time: Number.isFinite(ts) ? new Date(ts).toISOString() : nowISO(),
              temp: parseNum(v.TMP),
              humidity: parseHumidity(v.REH),
              sky: SKY[v.SKY] ?? "-",
              precipitation: PTY[v.PTY] ?? "없음",
              snow1h: parseSnowCm(v.SNO),
              pop: parseNum(v.POP),
            };
          })
          .filter((f) => new Date(f.time).getTime() >= cutoff)
          .slice(0, 8);

        const obsIso = `${nb.date.slice(0, 4)}-${nb.date.slice(4, 6)}-${nb.date.slice(6, 8)}T${nb.hour}:00:00+09:00`;
        const obsTs = Date.parse(obsIso);
        const curSlot = forecast[0];
        const ncstPrecip = PTY[pick("PTY") ?? "0"] ?? "없음";
        // 초단기실황은 매시 40분경 발표되어 최대 50분 시차가 생긴다.
        // 실황 기준 시각이 35분 이상 지났고 실황은 '없음'인데 현재 시간대 예보에 눈·비가 잡혀 있으면 즉시 보완한다.
        const ncstStaleForOnset = Number.isFinite(obsTs) && Date.now() - obsTs > 35 * 60_000;
        const slotHasPrecip =
          curSlot != null && curSlot.precipitation !== "없음" && curSlot.precipitation !== "-";
        const resolvedPrecip =
          ncstPrecip !== "없음"
            ? ncstPrecip
            : ncstStaleForOnset && slotHasPrecip
              ? curSlot.precipitation
              : "없음";
        const resolvedSnow1h =
          /눈|진눈깨비/.test(resolvedPrecip)
            ? (curSlot?.snow1h && curSlot.snow1h > 0 ? curSlot.snow1h : parseNum(pick("RN1")) ?? 0.5)
            : curSlot?.snow1h ?? 0;

        const payload: WeatherPayload = {
          now: ncstRes.ok
            ? {
                temp: parseNum(pick("T1H")),
                humidity: parseHumidity(pick("REH")) ?? curSlot?.humidity ?? null,
                rain1h: parseNum(pick("RN1")),
                snow1h: resolvedSnow1h,
                windSpeed: parseNum(pick("WSD")),
                windDir: parseNum(pick("VEC")),
                precipitation: resolvedPrecip,
                sky: curSlot?.sky ?? "-",
                observedAt: Number.isFinite(obsTs) ? new Date(obsTs).toISOString() : nowISO(),
              }
            : curSlot
              ? {
                  temp: curSlot.temp,
                  humidity: curSlot.humidity ?? null,
                  rain1h: null,
                  snow1h: curSlot.snow1h ?? null,
                  windSpeed: null,
                  windDir: null,
                  precipitation: curSlot.precipitation,
                  sky: curSlot.sky,
                  observedAt: curSlot.time,
                }
              : null,
          forecast,
          alerts,
          source: "kma",
          updatedAt: nowISO(),
        };
        const partial = !ncstRes.ok || !fcstRes.ok;
        return {
          value: payload,
          notice: !fcstRes.ok
            ? "단기예보를 일시적으로 불러오지 못해 현재 날씨만 표시합니다."
            : undefined,
          customTtlMs: partial ? 60_000 : undefined,
        };
      },
    });
    return ok(cached.value, cached.notice, cached.stale || cached.notice ? 60 : CACHE_SEC);
  } catch (e) {
    console.error("[weather]", e);
    return fail(EMPTY, `기상청 API 호출 실패: ${e instanceof Error ? e.message : e}`);
  }
}
