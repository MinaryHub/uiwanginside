/**
 * 건축물대장 ↔ 3D 건물 짝짓기 (외부 호출 없는 순수 계산).
 *
 * 3D 건물(Overture)에는 주소가 없고 건축물대장에는 좌표가 없다. 건물 자리의 지번을 카카오로 알아낸 뒤
 * 같은 지번의 대장끼리 동 이름 → 건축면적 순으로 짝을 짓는다. 확실하지 않으면 짓지 않는다 —
 * 틀린 층수를 "건축물대장"이라고 적는 것보다 추정으로 남기는 편이 낫다.
 */

/** 건물이 놓인 땅의 주소. 공백을 뺀 값끼리 비교한다 */
export interface BuildingLot {
  /** 법정동 이름 */
  dong: string;
  /** 산(1) 여부|본번|부번 — 예: "0|146|33" */
  lot: string;
  /** 도로명|건물번호 — 예: "솔밭길|13-10". 도로명주소가 없으면 빈 문자열 */
  road: string;
}

/** 건축물대장 표제부 한 줄에서 쓰는 값만 */
export interface RegisterRow {
  lot: string;
  road: string;
  /** 동 이름 (101동, 가동, 본관 …) */
  dongName: string;
  bldName: string;
  /** 건축면적 ㎡ (0 = 기재 없음) */
  area: number;
  floors: number;
  underground: number;
  /** 높이 m (0 = 기재 없음) */
  height: number;
  /** 사용승인 연도 (0 = 기재 없음) */
  year: number;
  /** 주건축물 여부 (아니면 부속건축물) */
  main: boolean;
}

/** [지상층수, 높이 m(0 = 기재 없음), 지하층수, 사용승인 연도(0 = 기재 없음)] */
export type RegisteredFloors = [floors: number, height: number, underground: number, year: number];

/** /api/building-floors 응답 */
export interface BuildingFloorsPayload {
  /** 짝지은 건물 자료의 판 — 지도의 건물 자료와 다르면 번호가 어긋나므로 쓰지 않는다 */
  release: string;
  count: number;
  /** 건물 순번(0부터) → 대장 값 */
  floors: Record<string, RegisteredFloors>;
  complete: boolean;
  updatedAt: string;
}

/** 짝지을 3D 건물 */
export interface FootprintInfo {
  area: number;
  name: string;
  /** 지금 쓰는 층수 — 같은 평면의 아파트 동을 가릴 때만 참고한다 */
  floors: number;
  apartment: boolean;
}

export const squash = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, "");

/** "제101동" · "101" · "1103동" → "101" · "101" · "1103". 숫자가 없으면 이름 그대로("가" · "본관") */
function dongToken(name: string): string {
  const s = squash(name).replace(/^제(?=\d)/, "");
  const digits = /(\d{1,4})동?$/.exec(s)?.[1];
  if (digits) return String(Number(digits));
  return s.length > 1 ? s.replace(/동$/, "") : s;
}

const areaGap = (a: number, b: number) => (a > 0 && b > 0 ? Math.abs(Math.log(a / b)) : Infinity);

/** 면적이 이만큼(약 1.6배)까지 다르면 같은 건물로 본다. 건물 윤곽은 처마·필로티만큼 대장과 다르다 */
const PAIR_GAP = Math.log(1.6);
/** 층수가 다른 다른 후보보다 이만큼은 더 가까워야 짝으로 믿는다 */
const CLEAR_GAP = 0.2;
/** 한 필지에 건물도 대장도 하나뿐이면 더 너그럽게 본다 */
const SINGLE_GAP = Math.log(2);

function assign(ids: number[], rows: RegisterRow[], info: readonly FootprintInfo[], out: Map<number, RegisterRow>) {
  let left = [...ids];
  let pool = [...rows];
  const take = (id: number, row: RegisterRow) => {
    out.set(id, row);
    left = left.filter((x) => x !== id);
    pool = pool.filter((x) => x !== row);
  };

  // 1) 동 이름이 같은 짝. 같은 이름이 둘 이상이면 넘어간다
  for (const id of ids) {
    const token = info[id].name ? dongToken(info[id].name) : "";
    if (!token || ids.filter((x) => info[x].name && dongToken(info[x].name) === token).length > 1) continue;
    const same = pool.filter((r) => (r.dongName ? dongToken(r.dongName) : dongToken(r.bldName)) === token);
    if (same.length === 1) take(id, same[0]);
  }
  if (left.length === 0 || pool.length === 0) return;

  // 2) 건물도 주건축물 대장도 하나씩
  const mains = pool.filter((r) => r.main);
  if (left.length === 1 && mains.length === 1) {
    const [id] = left;
    if (!mains[0].area || areaGap(info[id].area, mains[0].area) <= SINGLE_GAP) take(id, mains[0]);
    return;
  }

  // 3) 남은 대장의 층수가 모두 같으면 어느 짝이든 층수는 맞다. 넓이로 순서만 정한다
  // 4) 층수가 갈리면 넓이가 뚜렷하게 가장 가까운 짝만 잇는다
  const pairs = left
    .flatMap((id) => pool.map((row) => ({ id, row, gap: areaGap(info[id].area, row.area) })))
    .filter((p) => p.gap <= PAIR_GAP)
    .sort((a, b) => a.gap - b.gap);
  // 이미 지어진 짝도 경쟁 상대로 남겨 두고 따진다 — 앞선 짝이 틀렸을 수 있어, 남은 하나를 무턱대고 잇지 않는다
  for (const p of pairs) {
    if (!left.includes(p.id) || !pool.includes(p.row)) continue;
    const near = (q: (typeof pairs)[number]) => q.gap - p.gap < CLEAR_GAP && q.row.floors !== p.row.floors;
    const rivals = pairs.filter((q) => q.id === p.id && near(q));
    if (rivals.length === 0) {
      take(p.id, p.row);
      continue;
    }
    // 같은 평면의 아파트 동들 — 아파트 층수는 대부분 실제 기록이라, 그와 맞는 대장이 있으면 잇는다
    const known = info[p.id].apartment
      ? [p, ...rivals].find((q) => q.row.floors === info[p.id].floors && pool.includes(q.row))
      : undefined;
    if (known) take(p.id, known.row);
    else left = left.filter((x) => x !== p.id);
  }
}

/** 건물 순번 → 대장. lots[i] 가 null 이면 주소를 못 찾은 건물이다 */
export function matchRegister(
  info: readonly FootprintInfo[],
  lots: readonly (BuildingLot | null | undefined)[],
  rows: readonly RegisterRow[],
): Map<number, RegisterRow> {
  const out = new Map<number, RegisterRow>();
  const usable = rows.filter((r) => r.floors >= 1 && r.floors <= 80);
  const pass = (keyOfLot: (l: BuildingLot) => string, keyOfRow: (r: RegisterRow) => string) => {
    const used = new Set(out.values());
    const byKey = new Map<string, RegisterRow[]>();
    for (const r of usable) {
      const k = keyOfRow(r);
      if (!k || used.has(r)) continue;
      const list = byKey.get(k);
      if (list) list.push(r);
      else byKey.set(k, [r]);
    }
    const groups = new Map<string, number[]>();
    lots.forEach((lot, i) => {
      const k = lot && !out.has(i) ? keyOfLot(lot) : "";
      if (!k || !byKey.has(k)) return;
      const list = groups.get(k);
      if (list) list.push(i);
      else groups.set(k, [i]);
    });
    for (const [k, ids] of groups) assign(ids, byKey.get(k)!, info, out);
  };
  pass((l) => l.lot && `${l.dong}|${l.lot}`, (r) => r.lot);
  // 여러 필지에 걸친 단지는 대표 지번에만 대장이 있다 — 도로명주소로 한 번 더
  pass((l) => l.road, (r) => r.road);
  return out;
}

/** 층수에 어울리는 건물 높이. 대장에 믿을 만한 높이가 있으면 그것을, 없으면 층수로 다시 잰다 */
export function registeredHeight(
  [floors, height]: RegisteredFloors,
  category: string,
  current: { h: number; f: number },
): number {
  const perFloor = height / floors;
  if (perFloor >= 2.3 && perFloor <= 7) return Math.round(height * 10) / 10;
  // 층수가 같으면 지금 높이(실측일 수 있다)를 그대로 둔다
  if (current.f === floors) return current.h;
  const typical = category === "a" ? 2.9 : category === "r" || category === "o" ? 3 : 3.6;
  return Math.round((floors * typical + 1) * 10) / 10;
}

/** 공공데이터 응답 한 줄 → RegisterRow */
export function parseRegisterItem(dong: string, it: Record<string, unknown>): RegisterRow {
  const text = (k: string) => String(it[k] ?? "").trim();
  const num = (k: string) => {
    const n = Number(text(k));
    return Number.isFinite(n) && n > 0 ? n : 0;
  };
  const m = /의왕시\s*(\S+?(?:로|길)(?:\s*\d+번?길)?)\s*(?:지하\s*)?(\d+(?:-\d+)?)(?=\s|\(|,|$)/.exec(text("newPlatPlc"));
  const year = Number(text("useAprDay").slice(0, 4));
  return {
    // 블록·가지번(platGbCd 2)은 지번이 아니라 짝지을 수 없다
    lot: text("platGbCd") === "2" || !num("bun") ? "" : `${dong}|${text("platGbCd") === "1" ? 1 : 0}|${num("bun")}|${num("ji")}`,
    road: m ? `${squash(m[1])}|${m[2].replace(/-0$/, "")}` : "",
    dongName: text("dongNm"),
    bldName: text("bldNm"),
    area: num("archArea"),
    floors: Math.round(num("grndFlrCnt")),
    underground: Math.round(num("ugrndFlrCnt")),
    height: num("heit"),
    year: year >= 1900 && year <= 2100 ? year : 0,
    main: text("mainAtchGbCd") !== "1",
  };
}
