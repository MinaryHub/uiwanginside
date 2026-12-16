/**
 * 의왕시 연도별 인구 이력을 소스로 굳힌다.
 *   npm run history:fetch                 (2008년 ~ 지난해 연말 기준)
 *   npm run history:fetch -- --to 2025    (마지막 연도를 정해 받기)
 *
 * 원본: 행정안전부 주민등록 인구통계 (https://jumin.mois.go.kr)
 *   - 주민등록 인구 및 세대현황 (statMonth.do)  — 총인구·세대수·남녀
 *   - 연령별 인구현황 (ageStatMonth.do)         — 5세 단위 인구
 * 둘 다 인증키 없이 열리는 공개 통계다. 연간(12월말) 기준으로 받는다.
 * 사이트가 2008년부터 제공하므로 그 앞은 받을 수 없다.
 *
 * 등록구분은 "전체"(거주자 + 거주불명자 + 재외국민, 외국인 제외)다.
 * 거주불명자는 2010년 10월, 재외국민은 2015년 1월부터 통계에 들어갔다.
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const BASE = "https://jumin.mois.go.kr";
const SIDO = "4100000000"; // 경기도
const SIGUNGU = "4143000000"; // 의왕시
const FROM = 2008;

const args = process.argv.slice(2);
const toIdx = args.indexOf("--to");
const TO = toIdx >= 0 ? Number(args[toIdx + 1]) : new Date().getFullYear() - 1;
if (!Number.isInteger(TO) || TO < FROM) {
  console.error(`--to 는 ${FROM} 이상의 연도여야 합니다`);
  process.exit(1);
}

// 사이트는 세션 쿠키가 있어야 조회 결과를 돌려준다
async function session() {
  const res = await fetch(`${BASE}/statMonth.do`);
  const cookies = res.headers.getSetCookie?.() ?? [];
  return cookies.map((c) => c.split(";")[0]).join("; ");
}

async function query(path, cookie, extra) {
  const body = new URLSearchParams({
    sltOrgType: "2",
    sltOrgLvl1: SIDO,
    sltOrgLvl2: SIGUNGU,
    sltUndefType: "",
    nowYear: String(new Date().getFullYear()),
    searchYearMonth: "year",
    searchYearStart: String(FROM),
    searchMonthStart: "12",
    searchYearEnd: String(TO),
    searchMonthEnd: "12",
    sltOrderType: "1",
    sltOrderValue: "ASC",
    category: "month",
    ...extra,
  });
  const res = await fetch(`${BASE}/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8", Cookie: cookie },
    body,
  });
  if (!res.ok) throw new Error(`${path} 응답 ${res.status}`);
  return res.text();
}

/** 표의 행을 셀 배열로. 주석 안의 옛 셀(<!-- <td>..</td> -->)은 먼저 걷어낸다 */
function rows(html) {
  const clean = html.replace(/<!--[\s\S]*?-->/g, "");
  return [...clean.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)]
    .map((m) =>
      [...m[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((x) =>
        x[1].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim(),
      ),
    )
    .filter((r) => r.length > 10);
}

const num = (s) => {
  const n = Number(String(s).replace(/,/g, ""));
  if (!Number.isFinite(n)) throw new Error(`숫자가 아닌 값: ${s}`);
  return n;
};
/** "경기도 의왕시" → "의왕시", 동 이름은 그대로 */
const regionName = (s) => s.replace(/^경기도\s+/, "");

const years = Array.from({ length: TO - FROM + 1 }, (_, i) => FROM + i);
const cookie = await session();

// ── 1) 총인구 · 세대수 · 남녀 ─────────────────────────────
// 한 해에 5칸: 총인구 · 세대수 · 세대당 인구 · 남자 · 여자
const popHtml = await query("statMonth.do", cookie, { gender: "gender", generation: "generation" });
const regions = new Map();
for (const r of rows(popHtml)) {
  const name = regionName(r[1]);
  const cells = r.slice(2);
  if (cells.length !== years.length * 5) {
    throw new Error(`${name}: 인구 칸 수 ${cells.length} ≠ ${years.length * 5}`);
  }
  const at = (y, k) => num(cells[y * 5 + k]);
  regions.set(name, {
    population: years.map((_, y) => at(y, 0)),
    households: years.map((_, y) => at(y, 1)),
    male: years.map((_, y) => at(y, 3)),
    female: years.map((_, y) => at(y, 4)),
  });
}

// ── 2) 연령 구조 ──────────────────────────────────────────
// 한 해에 23칸: 총인구 · 구간 합계 · 0-4세 … 95-99세 · 100세 이상 (21구간)
const ageHtml = await query("ageStatMonth.do", cookie, {
  sltArgTypes: "5",
  sltArgTypeA: "0",
  sltArgTypeB: "100",
  sum: "sum",
});
const sum = (a, from, to) => a.slice(from, to).reduce((s, v) => s + v, 0);
for (const r of rows(ageHtml)) {
  const name = regionName(r[1]);
  const target = regions.get(name);
  if (!target) continue;
  const cells = r.slice(2).map(num);
  if (cells.length !== years.length * 23) {
    throw new Error(`${name}: 연령 칸 수 ${cells.length} ≠ ${years.length * 23}`);
  }
  const young = [];
  const working = [];
  const old = [];
  years.forEach((_, y) => {
    const bands = cells.slice(y * 23 + 2, y * 23 + 23); // 21구간
    young.push(sum(bands, 0, 3)); // 0-14세
    working.push(sum(bands, 3, 13)); // 15-64세
    old.push(sum(bands, 13, 21)); // 65세 이상
    // 두 표의 총인구가 다르면 기준이 어긋난 것이다
    if (cells[y * 23] !== target.population[y]) {
      throw new Error(`${name} ${years[y]}: 연령표 총인구 ${cells[y * 23]} ≠ ${target.population[y]}`);
    }
  });
  Object.assign(target, { young, working, old });
}

const city = regions.get("의왕시");
if (!city?.old) throw new Error("의왕시 행이 없습니다 — 사이트 응답 형식이 바뀌었는지 확인하세요");
const dongs = [...regions.keys()].filter((k) => k !== "의왕시");
if (dongs.length !== 6) throw new Error(`행정동이 6개가 아닙니다: ${dongs.join(", ")}`);

// ── 3) 소스로 쓰기 ────────────────────────────────────────
const fetchedAt = new Date().toISOString().slice(0, 10);
const series = (name) => {
  const r = regions.get(name);
  return `  ${JSON.stringify(name)}: {
    population: ${JSON.stringify(r.population)},
    households: ${JSON.stringify(r.households)},
    male: ${JSON.stringify(r.male)},
    female: ${JSON.stringify(r.female)},
    young: ${JSON.stringify(r.young)},
    working: ${JSON.stringify(r.working)},
    old: ${JSON.stringify(r.old)},
  },`;
};

const out = `/**
 * 의왕시 연도별 인구 이력 (자동 생성 — 직접 고치지 말 것)
 *
 * 생성: npm run history:fetch (scripts/fetch-history.mjs), ${fetchedAt}
 * 출처: 행정안전부 주민등록 인구통계 — 주민등록 인구 및 세대현황 · 연령별 인구현황
 * 기준: 매년 12월 말, 등록구분 전체(거주자·거주불명자·재외국민, 외국인 제외)
 */

export interface RegionHistory {
  population: number[];
  households: number[];
  male: number[];
  female: number[];
  /** 0-14세 */
  young: number[];
  /** 15-64세 */
  working: number[];
  /** 65세 이상 */
  old: number[];
}

export const HISTORY_YEARS: number[] = ${JSON.stringify(years)};

export const HISTORY_FETCHED_AT = ${JSON.stringify(fetchedAt)};

export const CITY_HISTORY_KEY = "의왕시";

export const POPULATION_HISTORY: Record<string, RegionHistory> = {
${["의왕시", ...dongs].map(series).join("\n")}
};
`;

const dest = join(root, "src/lib/uiwang-history-data.ts");
writeFileSync(dest, out);
console.log(`✓ ${FROM}~${TO}년 · 의왕시 + ${dongs.length}개 동 → ${dest}`);
console.log(`  ${FROM}년 ${city.population[0].toLocaleString()}명 → ${TO}년 ${city.population.at(-1).toLocaleString()}명`);
