import { timedFetch } from "./fetcher";
import { isInsideUiwang } from "./geo";
import { fetchWithSharedCache } from "./sharedCache";
import {
  UIWANG_AED_BASELINE,
  UIWANG_CHILDCARE_BASELINE,
  type AedItem,
  type ChildcareItem,
} from "./uiwang-civic-plus";

const GG_BASE = "https://openapi.gg.go.kr";
const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0 Safari/537.36";

interface GgBlock {
  head?: Array<{ list_total_count?: number }>;
  row?: Record<string, unknown>[];
}

async function fetchGgRows(
  service: string,
  ggKey: string,
  query: string,
  pSize = 300,
): Promise<Record<string, unknown>[]> {
  const url = `${GG_BASE}/${service}?KEY=${encodeURIComponent(ggKey)}&Type=json&pIndex=1&pSize=${pSize}&${query}`;
  const res = await timedFetch(url, { headers: { "User-Agent": UA } }, 10_000);
  const text = await res.text();
  if (!res.ok || text.trimStart().startsWith("<") || text.includes("ERROR-")) {
    throw new Error(`경기데이터드림 ${service} 조회 오류 (HTTP ${res.status})`);
  }
  const parsed = JSON.parse(text) as Record<string, GgBlock[]>;
  const blocks = parsed[service] ?? [];
  const rowBlock = blocks.find((b) => Array.isArray(b.row));
  return rowBlock?.row ?? [];
}

function normName(s: string): string {
  return s.replace(/\s+/g, "").toLowerCase();
}

function fmtHhmmRange(startRaw: unknown, endRaw: unknown): string {
  const s = String(startRaw ?? "").trim();
  const e = String(endRaw ?? "").trim();
  if (s.length !== 4 || e.length !== 4) return "";
  if (s === "0000" && (e === "2400" || e === "2359")) return "24시간";
  return `${s.slice(0, 2)}:${s.slice(2, 4)}~${e.slice(0, 2)}:${e.slice(2, 4)}`;
}

/**
 * 의왕시 육아·보육·돌봄 통합 목록.
 * GG_DATA_KEY 가 설정된 운영 환경에서는 경기데이터드림 현행 어린이집(ChildHouse) 및
 * 유치원(Kndrgrschoolstus) 전체를 12시간 공용 캐시로 병합하고, 미설정 시 검증 베이스라인을 반환한다.
 */
export async function loadUiwangChildcare(): Promise<ChildcareItem[]> {
  const ggKey = process.env.GG_DATA_KEY;
  if (!ggKey) return UIWANG_CHILDCARE_BASELINE;

  try {
    const cached = await fetchWithSharedCache<ChildcareItem[]>({
      key: "gg:childcare:v1",
      ttlMs: 12 * 3600_000,
      staleMaxMs: 7 * 24 * 3600_000,
      failCooldownMs: 5 * 60_000,
      fetcher: async () => {
        const [chRes, kdRes] = await Promise.allSettled([
          fetchGgRows("ChildHouse", ggKey, `SIGNGU_NM=${encodeURIComponent("의왕시")}`, 350),
          fetchGgRows("Kndrgrschoolstus", ggKey, `REFINE_ROADNM_ADDR=${encodeURIComponent("의왕시")}`, 300),
        ]);

        // 시립 장난감도서관 5곳 및 다함께돌봄 거점을 최우선 유지
        const merged: ChildcareItem[] = UIWANG_CHILDCARE_BASELINE.filter(
          (item) => item.kind === "toy-library" || item.kind === "care-center",
        );
        const seen = new Set(merged.map((m) => normName(m.name)));

        if (kdRes.status === "fulfilled") {
          for (const [idx, r] of kdRes.value.entries()) {
            const name = String(r.KDGT_NM ?? "").trim();
            const addr = String(r.REFINE_ROADNM_ADDR ?? r.REFINE_LOTNO_ADDR ?? "").trim();
            const lat = Number(r.REFINE_WGS84_LAT);
            const lng = Number(r.REFINE_WGS84_LOGT);
            if (!name || !Number.isFinite(lat) || !Number.isFinite(lng)) continue;
            if (!addr.includes("의왕시") && !isInsideUiwang(lat, lng)) continue;
            if (!isInsideUiwang(lat, lng)) continue;
            const key = normName(name);
            if (seen.has(key)) continue;
            seen.add(key);

            const fndn = String(r.FNDN_TYPE ?? "유치원").trim();
            const cap = Number(r.CONFMTN_TOT_FNOP_CNT);
            merged.push({
              id: `gg:kd:${idx}:${name}`,
              name,
              kind: "kindergarten",
              subType: fndn.includes("유치원") ? fndn : `${fndn} 유치원`,
              capacity: Number.isFinite(cap) && cap > 0 ? cap : null,
              schoolBus: false,
              phone: String(r.TELNO ?? "").trim(),
              address: addr,
              lat,
              lng,
            });
          }
        }

        if (chRes.status === "fulfilled") {
          for (const [idx, r] of chRes.value.entries()) {
            // TEMP_CONT04 에 폐지일자가 들어 있는 폐원 어린이집은 제외한다
            if (String(r.TEMP_CONT04 ?? "").trim()) continue;
            const name = String(r.KIDGARTN_NM ?? "").trim();
            const lat = Number(r.WGS84_LAT);
            const lng = Number(r.WGS84_LOGT);
            if (!name || !Number.isFinite(lat) || !Number.isFinite(lng)) continue;
            if (!isInsideUiwang(lat, lng)) continue;
            const key = normName(name);
            if (seen.has(key)) continue;
            seen.add(key);

            const div = String(r.KIDGARTN_DIV_NM ?? "").trim();
            const cap = Number(r.PSN_CAPA_CNT);
            const bus = String(r.ATNDSKL_VEHCLE_OPERT_YN ?? "").trim().toUpperCase() === "Y";
            const addr = String(r.REFINE_ROADNM_ADDR ?? r.LOCPLC_ROADNM_ADDR ?? "").trim();
            const hmpg = String(r.HMPG_ADDR ?? "").trim();
            merged.push({
              id: `gg:ch:${idx}:${name}`,
              name,
              kind: "daycare",
              subType: div ? `${div} 어린이집` : "어린이집",
              capacity: Number.isFinite(cap) && cap > 0 ? cap : null,
              schoolBus: bus,
              phone: String(r.KIDGARTN_TELNO ?? "").trim(),
              address: addr,
              homepage: /^https?:\/\//i.test(hmpg) ? hmpg : undefined,
              lat,
              lng,
            });
          }
        }

        // 상류 일부 누락 시 베이스라인 유치원·어린이집도 보강
        for (const base of UIWANG_CHILDCARE_BASELINE) {
          const key = normName(base.name);
          if (!seen.has(key)) {
            seen.add(key);
            merged.push(base);
          }
        }

        if (merged.length === 0) throw new Error("의왕시 보육 시설 조회 결과가 비어 있습니다.");
        return { value: merged };
      },
    });
    return cached.value;
  } catch (e) {
    console.warn("[ggCivic:childcare]", e instanceof Error ? e.message : e);
    return UIWANG_CHILDCARE_BASELINE;
  }
}

/**
 * 의왕시 자동심장충격기(AED) 통합 목록.
 * GG_DATA_KEY 설정 시 경기데이터드림 Aedstus (~196곳) 실시간 데이터를 12시간 캐시로 조회한다.
 */
export async function loadUiwangAeds(): Promise<AedItem[]> {
  const ggKey = process.env.GG_DATA_KEY;
  if (!ggKey) return UIWANG_AED_BASELINE;

  try {
    const cached = await fetchWithSharedCache<AedItem[]>({
      key: "gg:aed:v1",
      ttlMs: 12 * 3600_000,
      staleMaxMs: 7 * 24 * 3600_000,
      failCooldownMs: 5 * 60_000,
      fetcher: async () => {
        const rows = await fetchGgRows(
          "Aedstus",
          ggKey,
          `REFINE_ROADNM_ADDR=${encodeURIComponent("의왕시")}`,
          300,
        );
        const list: AedItem[] = [];
        const seen = new Set<string>();

        for (const [idx, r] of rows.entries()) {
          const orgName = String(r.INSTL_INST_NM ?? "").trim();
          const loc = String(r.INSTL_LOC ?? "").trim();
          const lat = Number(r.REFINE_WGS84_LAT);
          const lng = Number(r.REFINE_WGS84_LOGT);
          if (!orgName || !Number.isFinite(lat) || !Number.isFinite(lng)) continue;
          if (!isInsideUiwang(lat, lng)) continue;

          const dedup = `${normName(orgName)}|${normName(loc)}`;
          if (seen.has(dedup)) continue;
          seen.add(dedup);

          const mon = fmtHhmmRange(r.MON_AVB_BGNG_TM, r.MON_AVB_END_TM);
          const hldy = fmtHhmmRange(r.HLDY_AVB_BGNG_TM, r.HLDY_AVB_END_TM);
          const sun = fmtHhmmRange(r.SUN_AVB_BGNG_TM, r.SUN_AVB_END_TM);
          const open24h = mon === "24시간" && (hldy === "24시간" || sun === "24시간");
          const openHoliday = Boolean(hldy || sun);
          const hours = open24h
            ? "24시간 · 연중무휴"
            : [mon ? `평일 ${mon}` : "", hldy ? `휴일 ${hldy}` : sun ? `일요일 ${sun}` : ""]
                .filter(Boolean)
                .join(" · ") || "운영시간 문의";

          list.push({
            id: `gg:aed:${idx}`,
            orgName,
            locationDetail: loc || "설치 위치 안내데스크 문의",
            address: String(r.REFINE_ROADNM_ADDR ?? r.INSTL_INST_ADDR ?? r.REFINE_LOTNO_ADDR ?? "").trim(),
            phone: String(r.INSTL_INST_TELNO ?? "").trim(),
            hours,
            open24h,
            openHoliday,
            lat,
            lng,
          });
        }

        if (list.length === 0) throw new Error("의왕시 AED 조회 결과가 비어 있습니다.");
        return { value: list };
      },
    });
    return cached.value;
  } catch (e) {
    console.warn("[ggCivic:aed]", e instanceof Error ? e.message : e);
    return UIWANG_AED_BASELINE;
  }
}

export async function probeGgCivic(ggKey: string): Promise<{ daycares: number; aeds: number }> {
  const [ch, aed] = await Promise.all([
    fetchGgRows("ChildHouse", ggKey, `SIGNGU_NM=${encodeURIComponent("의왕시")}`, 5),
    fetchGgRows("Aedstus", ggKey, `REFINE_ROADNM_ADDR=${encodeURIComponent("의왕시")}`, 5),
  ]);
  return { daycares: ch.length, aeds: aed.length };
}
