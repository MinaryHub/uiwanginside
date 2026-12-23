/**
 * 건축물대장 ↔ 3D 건물 짝짓기 (외부 호출 없는 순수 계산).
 *
 * 3D 건물(Overture)에는 주소가 없고 건축물대장에는 좌표가 없다. 건물 자리의 지번을 카카오로 알아낸 뒤
 * 같은 지번의 대장끼리 동 이름 → 건축면적 순으로 짝을 짓는다. 확실하지 않으면 짓지 않는다 —
 * 틀린 층수를 "건축물대장"이라고 적는 것보다 추정으로 남기는 편이 낫다.
 */

/** 건물이 놓인 땅의 주소. 공백을 뺀 값끼리 비교한다 */
export interface BuildingLot {
  /** 시·구와 법정동 — 예: "안양시동안구 호계동" */
  dong: string;
  /** 산(1) 여부|본번|부번 — 예: "0|146|33" */
  lot: string;
  /** 시·구|도로명|건물번호 — 예: "의왕시|솔밭길|13-10". 도로명주소가 없으면 빈 문자열 */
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
  /** 건물마다 한 글자 — 이은 방법이나 못 이은 이유 (MatchCode) */
  how?: string;
  /** 층수가 기록된 건물을 기록을 모른 채 이어 본 결과 — [이은 수, 층수가 같은 수] */
  check?: [linked: number, same: number];
  complete: boolean;
  updatedAt: string;
}

/** 짝지을 3D 건물 */
export interface FootprintInfo {
  area: number;
  name: string;
  floors: number;
  /** floors 가 추정이 아니라 원본의 기록이다 */
  recorded: boolean;
}

/**
 * 이은 방법: n 동 이름 · s 필지에 하나뿐 · a 건축면적 · p 건물 가장자리의 지번
 * 못 이은 이유: x 주소 없음 · c 대장을 받지 않는 지역 · 0 그 주소에 대장 없음 ·
 *   g 면적이 맞는 대장 없음 · m 어느 대장인지 모호함 · r 기록된 층수와 어긋남
 */
export type MatchCode = "n" | "s" | "a" | "p" | "x" | "c" | "0" | "g" | "m" | "r";

export const squash = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, "");

/** "제101동" · "101" · "1103동" → "101" · "101" · "1103". 숫자가 없으면 이름 그대로("가" · "본관") */
function dongToken(name: string): string {
  const s = squash(name).replace(/^제(?=\d)/, "");
  // "주1" · "주건축물제1동" · "부속2" 는 대장 안에서 매긴 순서일 뿐 건물에 붙은 이름이 아니다
  if (/^(주|부)(건축물|속건축물|속)?제?\d+(호)?동?$/.test(s)) return "";
  const digits = /(\d{1,4})동?$/.exec(s)?.[1];
  if (digits) return String(Number(digits));
  return s.length > 1 ? s.replace(/동$/, "") : s;
}

/** 면적이 이만큼(약 1.6배)까지 다르면 같은 건물로 본다. 건물 윤곽은 처마·필로티만큼 대장과 다르다 */
const PAIR_GAP = Math.log(1.6);
/** 가장자리에서 얻은 지번은 옆집일 수 있어 더 엄격하게 본다 */
const EDGE_GAP = Math.log(1.35);
/** 층수가 다른 다른 후보보다 이만큼은 더 가까워야 짝으로 믿는다 */
const CLEAR_GAP = 0.2;
/** 한 필지에 건물도 대장도 하나뿐이면 더 너그럽게 본다 */
const SINGLE_GAP = Math.log(2.5);
/** 단지 안의 상가·관리동처럼 "101동" 일 수 없는 대장 */
const ANNEX = /상가|근린|관리|경비|유치원|어린이집|경로당|노인정|주민|커뮤니티|주차|기계|전기|창고/;
/** 원본에 기록된 층수와 이보다 더 어긋나면 다른 건물의 대장이다 */
const RECORD_TOLERANCE = 2;

/** 건물 순번 → 가장자리 점들의 주소 */
export type EdgeLots = Readonly<Record<string, readonly BuildingLot[]>>;
type Lots = readonly (BuildingLot | null | undefined)[];

interface Pair {
  id: number;
  row: RegisterRow;
  gap: number;
}

export interface MatchResult {
  rows: Map<number, RegisterRow>;
  how: MatchCode[];
}

class Matcher {
  readonly rows = new Map<number, RegisterRow>();
  readonly how: MatchCode[];
  private readonly used = new Set<RegisterRow>();
  /** 건물 윤곽이 대장 건축면적보다 평균적으로 얼마나 넓은가 (로그) */
  private bias = 0;

  private readonly info: readonly FootprintInfo[];

  constructor(info: readonly FootprintInfo[]) {
    this.info = info;
    this.how = info.map(() => "x");
  }

  private gap(id: number, row: RegisterRow): number {
    const a = this.info[id].area;
    return a > 0 && row.area > 0 ? Math.abs(Math.log(a / row.area) - this.bias) : Infinity;
  }

  /** 이 대장이 이 건물일 수 있는가 — 기록된 층수나 동 번호가 어긋나면 다른 건물이다 */
  private agrees(id: number, row: RegisterRow): boolean {
    const { recorded, floors, name } = this.info[id];
    if (recorded && Math.abs(floors - row.floors) > RECORD_TOLERANCE) return false;
    const mine = name ? dongToken(name) : "";
    if (!/^\d+$/.test(mine)) return true;
    const theirs = row.dongName ? dongToken(row.dongName) : "";
    return /^\d+$/.test(theirs) ? theirs === mine : !ANNEX.test(row.dongName + row.bldName);
  }

  /** 넓이가 limit 안에서 맞고 어긋나는 점이 없는 짝들 */
  private candidates(ids: number[], rows: RegisterRow[], limit: number): Pair[] {
    return ids.flatMap((id) =>
      rows
        .map((row) => ({ id, row, gap: this.gap(id, row) }))
        .filter((p) => p.gap <= limit && this.agrees(id, p.row)),
    );
  }

  private take(id: number, row: RegisterRow, how: MatchCode) {
    this.rows.set(id, row);
    this.used.add(row);
    this.how[id] = how;
  }

  /** 같은 주소의 건물과 대장을 묶는다. 이미 이은 것은 뺀다 */
  groups(lots: Lots, rows: readonly RegisterRow[], ofLot: (l: BuildingLot) => string, ofRow: (r: RegisterRow) => string) {
    const byKey = new Map<string, { ids: number[]; rows: RegisterRow[] }>();
    for (const r of rows) {
      const k = this.used.has(r) ? "" : ofRow(r);
      if (!k) continue;
      const g = byKey.get(k);
      if (g) g.rows.push(r);
      else byKey.set(k, { ids: [], rows: [r] });
    }
    lots.forEach((lot, i) => {
      if (lot && !this.rows.has(i)) byKey.get(ofLot(lot))?.ids.push(i);
    });
    return [...byKey.values()].filter((g) => g.ids.length > 0);
  }

  /** 건물도 대장도 하나뿐인 필지에서 윤곽과 건축면적의 평균 차이를 배운다 */
  learnBias(groups: { ids: number[]; rows: RegisterRow[] }[]) {
    const logs = groups
      .filter((g) => g.ids.length === 1 && g.rows.length === 1 && g.rows[0].area > 0 && this.info[g.ids[0]].area > 0)
      .map((g) => Math.log(this.info[g.ids[0]].area / g.rows[0].area))
      .filter((v) => Math.abs(v) < SINGLE_GAP)
      .sort((a, b) => a - b);
    if (logs.length >= 30) this.bias = Math.max(-0.35, Math.min(0.35, logs[logs.length >> 1]));
  }

  /** @param sameLot 같은 필지로 묶었다. 도로명으로 묶은 것은 남은 것끼리라 하나뿐이어도 엄격하게 본다 */
  assign({ ids, rows }: { ids: number[]; rows: RegisterRow[] }, sameLot: boolean) {
    const { info } = this;
    const open = (id: number) => !this.rows.has(id);
    const free = (r: RegisterRow) => !this.used.has(r);

    // 1) 동 이름이 같은 짝. 같은 이름이 둘 이상이면 넘어간다
    for (const id of ids) {
      const token = info[id].name ? dongToken(info[id].name) : "";
      if (!token || ids.filter((x) => info[x].name && dongToken(info[x].name) === token).length > 1) continue;
      const same = rows.filter(
        (r) => free(r) && (r.dongName ? dongToken(r.dongName) : dongToken(r.bldName)) === token,
      );
      if (same.length === 1 && this.agrees(id, same[0])) this.take(id, same[0], "n");
    }

    // 2) 처음부터 건물도 주건축물 대장도 하나뿐. 여럿 중에 하나씩 남은 것은 짝이라는 근거가 못 된다
    const mains = rows.filter((r) => r.main);
    if (ids.length === 1 && mains.length === 1 && open(ids[0]) && free(mains[0])) {
      const [id] = ids;
      if (!this.agrees(id, mains[0])) this.how[id] = "r";
      else if (!mains[0].area || this.gap(id, mains[0]) <= (sameLot ? SINGLE_GAP : PAIR_GAP)) this.take(id, mains[0], "s");
      else this.how[id] = "g";
      return;
    }

    // 3) 건축면적이 가까운 짝
    const rest = ids.filter(open);
    const pool = rows.filter(free);
    for (const id of rest) {
      if (!pool.some((r) => this.gap(id, r) <= PAIR_GAP)) this.how[id] = "g";
      else this.how[id] = pool.some((r) => this.agrees(id, r)) ? "m" : "r";
    }
    this.pair(this.candidates(rest, pool, PAIR_GAP), "a");
  }

  /** 넓이가 뚜렷하게 가장 가까운 짝만 잇는다. 경쟁하는 대장의 층수가 모두 같으면 어느 쪽이든 층수는 맞다 */
  private pair(pairs: Pair[], how: MatchCode) {
    pairs.sort((a, b) => a.gap - b.gap);
    const closed = new Set<number>();
    for (const p of pairs) {
      if (closed.has(p.id) || this.rows.has(p.id) || this.used.has(p.row)) continue;
      // 이미 다른 건물과 이은 대장도 경쟁 상대로 친다 — 앞선 짝이 틀렸을 수 있다
      const rivals = pairs.filter(
        (q) => q.id === p.id && q.gap - p.gap < CLEAR_GAP && q.row.floors !== p.row.floors,
      );
      if (rivals.length === 0) {
        this.take(p.id, p.row, how);
        continue;
      }
      // 같은 평면의 아파트 동들 — 기록된 층수와 꼭 맞는 대장이 있으면 잇는다
      const { recorded, floors } = this.info[p.id];
      const known = recorded && [p, ...rivals].find((q) => q.row.floors === floors && !this.used.has(q.row));
      if (known) this.take(p.id, known.row, how);
      else closed.add(p.id);
    }
  }

  /**
   * 가장자리 지번으로 한 번 더. 옆집 대장을 가져오지 않도록 주인 없는 대장만 쓰고,
   * 그 필지에 넓이가 맞는 건물이 따로 있거나 두 건물이 비슷하게 다투면 잇지 않는다.
   */
  assignEdges(edges: EdgeLots, lots: Lots, rows: readonly RegisterRow[]) {
    const at = new Map<string, RegisterRow[]>();
    for (const r of rows) {
      if (this.used.has(r)) continue;
      for (const k of [r.lot, r.road]) if (k) at.set(k, [...(at.get(k) ?? []), r]);
    }
    const rowsOf = (l: BuildingLot) => [...(at.get(`${l.dong}|${l.lot}`) ?? []), ...(at.get(l.road) ?? [])];
    const residents = new Map<RegisterRow, number[]>();
    lots.forEach((l, i) => {
      if (!l || this.rows.has(i)) return;
      for (const r of new Set(rowsOf(l))) residents.set(r, [...(residents.get(r) ?? []), i]);
    });
    const pairs = Object.entries(edges).flatMap(([key, spots]) => {
      const id = Number(key);
      if (this.rows.has(id)) return [];
      return this.candidates([id], [...new Set(spots.flatMap(rowsOf))], EDGE_GAP).filter(
        (p) => !residents.get(p.row)?.some((x) => x !== id && this.gap(x, p.row) <= PAIR_GAP),
      );
    });
    const claims = new Map<RegisterRow, Pair[]>();
    for (const p of pairs) claims.set(p.row, [...(claims.get(p.row) ?? []), p]);
    this.pair(
      pairs.filter((p) => claims.get(p.row)!.every((q) => q.id === p.id || q.gap - p.gap >= CLEAR_GAP)),
      "p",
    );
  }
}

/**
 * 건물 순번 → 대장.
 * @param lots 건물 안쪽 점의 주소. null 이면 주소를 못 찾은 건물이다
 * @param edges 건물 가장자리 점들의 주소 — 윤곽이 옆 필지로 밀린 건물을 구제한다
 * @param known 대장을 받은 "시·구 법정동"
 */
export function matchRegister(
  info: readonly FootprintInfo[],
  lots: Lots,
  rows: readonly RegisterRow[],
  edges: EdgeLots = {},
  known?: ReadonlySet<string>,
): MatchResult {
  const m = new Matcher(info);
  const usable = rows.filter((r) => r.floors >= 1 && r.floors <= 80);
  lots.forEach((l, i) => {
    if (l) m.how[i] = known && !known.has(l.dong) ? "c" : "0";
  });

  const byLot = m.groups(lots, usable, (l) => `${l.dong}|${l.lot}`, (r) => r.lot);
  m.learnBias(byLot);
  for (const g of byLot) m.assign(g, true);
  // 여러 필지에 걸친 단지는 대표 지번에만 대장이 있다 — 도로명주소로 한 번 더
  for (const g of m.groups(lots, usable, (l) => l.road, (r) => r.road)) m.assign(g, false);

  m.assignEdges(edges, lots, usable);
  return { rows: m.rows, how: m.how };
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
export function parseRegisterItem(city: string, dong: string, it: Record<string, unknown>): RegisterRow {
  const text = (k: string) => String(it[k] ?? "").trim();
  const num = (k: string) => {
    const n = Number(text(k));
    return Number.isFinite(n) && n > 0 ? n : 0;
  };
  const m = /(?:시|구)\s+(\S+?(?:로|길)(?:\s*\d+번?길)?)\s*(?:지하\s*)?(\d+(?:-\d+)?)(?=\s|\(|,|$)/.exec(text("newPlatPlc"));
  const year = Number(text("useAprDay").slice(0, 4));
  return {
    // 블록·가지번(platGbCd 2)은 지번이 아니라 짝지을 수 없다
    lot: text("platGbCd") === "2" || !num("bun") ? "" : `${city} ${dong}|${text("platGbCd") === "1" ? 1 : 0}|${num("bun")}|${num("ji")}`,
    road: m ? `${city}|${squash(m[1])}|${m[2].replace(/-0$/, "")}` : "",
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
