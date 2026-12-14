/**
 * 버스를 실제 도로 노선 폴리라인 위로 정확히 주행시킨다.
 *
 * 핵심 보강 사항:
 * 1) 연속 도로 구간(LatLng[][]) 분리: 의왕시 경계 밖 우회 구간을 잘라낼 때
 *    앞뒤 구간이 직선으로 이어지지 않도록 연속 구간 배열로 다룬다.
 * 2) 방향 인지 다중 후보 스냅: 상·하행이 같은 도로를 양방향으로 지나가는
 *    구간(10~20m 간격)에서 반대 차선에 붙어 역주행하거나 직선 이탈하지 않도록
 *    정류소 순번 기반 방위각(preferredHeading)과 직전 앵커 연속성을 함께 평가한다.
 * 3) 안전한 전진 보간(coasting): 직전 도착 앵커(chunk/seg/t)에 고정된 상태로만
 *    실제 도로를 따라 전진하고, 연속 구간 끝에서 멈춘다.
 */

export type LatLng = [number, number];
export type RouteSegments = LatLng[][];
export type RoutePathInput = LatLng[] | LatLng[][];

/** 단일 선분이 이 거리를 넘으면 도로가 끊긴 비연속 점프로 간주한다 (m) */
export const MAX_SEGMENT_GAP_M = 450;

/** 노선 도로에서 허용하는 기본 수직 이탈 거리 (m) */
const MAX_OFF_M = 75;
/** GPS 튐·터널·고가도로 구간에서도 도로 스냅이 풀리지 않도록 허용하는 2차 확장 거리 (m) */
const FALLBACK_MAX_OFF_M = 160;
/** 직선 거리 대비 허용하는 최대 도로 우회 배수 */
const MAX_DETOUR = 3.2;
/** 한 번의 갱신에서 도로 경로를 따라 보간할 최대 주행 거리 (m) */
const MAX_RUN_LENGTH_M = 3_500;

/** 위도 37도 기준 평면 거리(m). 위·경도 왜곡에 흔들리지 않는다. */
export function distM(a: LatLng, b: LatLng): number {
  return Math.hypot((a[0] - b[0]) * 111_000, (a[1] - b[1]) * 88_000);
}

/** 두 좌표 사이의 진행 방위각 (도, 북=0° 시계방향 0~360) */
export function bearingDeg(a: LatLng, b: LatLng): number {
  const dx = (b[1] - a[1]) * 88_650;
  const dy = (b[0] - a[0]) * 111_132;
  if (Math.hypot(dx, dy) < 0.01) return 0;
  return ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
}

/** 두 방위각 사이의 최소 각도 차 (0~180°) */
export function angleDiffDeg(a: number, b: number): number {
  const diff = Math.abs((((a - b) % 360) + 540) % 360 - 180);
  return Math.min(180, diff);
}

/** 현재 방위각에서 목표 방위각으로 최단 회전 방향 기준 최대 maxTurnDeg 만큼 부드럽게 회전한다 */
export function stepAngleDeg(fromDeg: number, toDeg: number, maxTurnDeg: number): number {
  const delta = ((((toDeg - fromDeg) % 360) + 540) % 360) - 180;
  if (Math.abs(delta) <= maxTurnDeg) return ((toDeg % 360) + 360) % 360;
  return ((fromDeg + Math.sign(delta) * maxTurnDeg) % 360 + 360) % 360;
}

/**
 * 교차로 미세 꼭짓점(1~3m)에서 차체가 순간 사선으로 꺾이지 않도록
 * 최소 5m 이상의 국소 도로 현(chord) 기준 접선 방위각을 계산한다.
 */
function localRoadHeading(path: LatLng[], seg: number, t: number): number {
  const a = path[seg];
  const b = path[seg + 1];
  if (!a || !b) return 0;
  const segLen = distM(a, b);
  if (segLen >= 5) return bearingDeg(a, b);

  // 미세 선분이면 앞뒤로 각 ~4m 확장한 안정적 도로 접선을 구한다
  let backIdx = seg;
  let backAcc = segLen * Math.max(0, Math.min(1, t));
  while (backIdx > 0 && backAcc < 4) {
    backAcc += distM(path[backIdx - 1], path[backIdx]);
    backIdx--;
  }
  let fwdIdx = seg + 1;
  let fwdAcc = segLen * Math.max(0, Math.min(1, 1 - t));
  while (fwdIdx < path.length - 1 && fwdAcc < 4) {
    fwdAcc += distM(path[fwdIdx], path[fwdIdx + 1]);
    fwdIdx++;
  }
  if (distM(path[backIdx], path[fwdIdx]) >= 0.5) {
    return bearingDeg(path[backIdx], path[fwdIdx]);
  }
  return segLen > 0.05 ? bearingDeg(a, b) : 0;
}

function splitDiscontinuous(line: LatLng[]): LatLng[][] {
  if (line.length < 2) return [];
  const chunks: LatLng[][] = [];
  let cur: LatLng[] = [line[0]];
  for (let i = 1; i < line.length; i++) {
    const prev = cur[cur.length - 1];
    const next = line[i];
    if (distM(prev, next) > MAX_SEGMENT_GAP_M) {
      if (cur.length >= 2) chunks.push(cur);
      cur = [next];
    } else {
      cur.push(next);
    }
  }
  if (cur.length >= 2) chunks.push(cur);
  return chunks;
}

/** 단일 폴리라인 또는 다중 구간 배열을 안전한 연속 도로 구간 배열로 정규화한다 */
export function toSegments(input: RoutePathInput | null | undefined): RouteSegments {
  if (!input || input.length === 0) return [];
  const first = input[0];
  if (Array.isArray(first) && typeof first[0] === "number") {
    return splitDiscontinuous(input as LatLng[]);
  }
  const out: RouteSegments = [];
  for (const part of input as LatLng[][]) {
    if (Array.isArray(part) && part.length >= 2) {
      out.push(...splitDiscontinuous(part));
    }
  }
  return out;
}

/** 점을 선분 위로 내린 발(t: 0~1)과 수직 거리(m) */
function project(p: LatLng, a: LatLng, b: LatLng): { t: number; d: number } {
  const ax = (b[1] - a[1]) * 88_000;
  const ay = (b[0] - a[0]) * 111_000;
  const px = (p[1] - a[1]) * 88_000;
  const py = (p[0] - a[0]) * 111_000;
  const len2 = ax * ax + ay * ay;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, (px * ax + py * ay) / len2));
  const d = Math.hypot(px - ax * t, py - ay * t);
  return { t, d };
}

export interface Anchor {
  /** 선분 번호 */
  seg: number;
  /** 선분 안에서의 위치 (0~1) */
  t: number;
  /** 경로에서 떨어진 거리 (m) */
  off: number;
}

export interface PathAnchor extends Anchor {
  /** 연속 도로 구간(chunk) 인덱스 */
  chunk: number;
  /** 해당 선분의 진행 방위각 */
  heading: number;
}

function at(path: LatLng[], a: Anchor): LatLng {
  const p = path[a.seg];
  const q = path[a.seg + 1];
  return [p[0] + (q[0] - p[0]) * a.t, p[1] + (q[1] - p[1]) * a.t];
}

/**
 * 하나의 연속 구간에서 점 p 에 가까운 모든 국소 최소(local minimum) 투영 후보를 찾는다.
 * 왕복 노선의 상·하행이 같은 도로를 지나갈 때 양쪽 후보를 모두 확보하기 위함이다.
 */
function snapCandidatesInChunk(
  path: LatLng[],
  chunkIdx: number,
  p: LatLng,
  maxOff = MAX_OFF_M,
): PathAnchor[] {
  if (path.length < 2) return [];
  const raw: PathAnchor[] = [];
  for (let i = 0; i < path.length - 1; i++) {
    const { t, d } = project(p, path[i], path[i + 1]);
    if (d <= maxOff) {
      raw.push({
        chunk: chunkIdx,
        seg: i,
        t,
        off: d,
        heading: localRoadHeading(path, i, t),
      });
    }
  }
  if (raw.length <= 1) return raw;

  // 연속된 선분 묶음(run)마다 가장 가까운 대표 앵커 1개씩 추출한다
  const winners: PathAnchor[] = [];
  let best = raw[0];
  let prevSeg = raw[0].seg;
  for (let k = 1; k < raw.length; k++) {
    const cur = raw[k];
    if (cur.seg <= prevSeg + 2) {
      if (cur.off < best.off) best = cur;
    } else {
      winners.push(best);
      best = cur;
    }
    prevSeg = cur.seg;
  }
  winners.push(best);
  return winners;
}

/** 경로에서 가장 가까운 단일 자리를 찾는다 (레거시 호환) */
export function snap(path: LatLng[], p: LatLng): Anchor | null {
  if (path.length < 2) return null;
  let best: Anchor | null = null;
  for (let i = 0; i < path.length - 1; i++) {
    const { t, d } = project(p, path[i], path[i + 1]);
    if (!best || d < best.off) best = { seg: i, t, off: d };
  }
  return best;
}

/** 두 자리 사이의 도로 경로 길이 (m). 역방향이면 -1 */
function along(path: LatLng[], from: Anchor, to: Anchor): number {
  if (to.seg < from.seg || (to.seg === from.seg && to.t < from.t)) return -1;
  if (to.seg === from.seg) return distM(path[from.seg], path[from.seg + 1]) * (to.t - from.t);
  let sum = distM(at(path, from), path[from.seg + 1]);
  for (let i = from.seg + 1; i < to.seg; i++) sum += distM(path[i], path[i + 1]);
  return sum + distM(path[to.seg], at(path, to));
}

export interface PathRun {
  path: LatLng[];
  chunk: number;
  from: Anchor;
  to: Anchor;
  toAnchor: PathAnchor;
  /** 경로 길이 (m) */
  length: number;
}

export interface PlanRunOptions {
  preferredHeading?: number | null;
  prevAnchor?: PathAnchor | null;
}

/**
 * 출발점 a 에서 도착점 b 까지 실제 도로 노선 위를 걷는 최적 구간을 계획한다.
 *
 * 양방향 중첩 구간에서도 (from, to) 다중 후보를 모두 검토해:
 *  - 같은 연속 구간 안에서 정방향(from → to)으로 이어지고
 *  - 우회 배수·최대 길이 제한을 만족하며
 *  - 주행 방위각(preferredHeading)과 직전 앵커 연속성에 가장 잘 맞는 구간을 선택한다.
 */
export function planRun(
  input: RoutePathInput,
  a: LatLng,
  b: LatLng,
  opts?: PlanRunOptions,
): PathRun | null {
  const segments = toSegments(input);
  if (segments.length === 0) return null;

  const direct = distM(a, b);
  const maxAllowedLen = Math.min(MAX_RUN_LENGTH_M, Math.max(direct * MAX_DETOUR, direct + 220));
  const preferredHeading = opts?.preferredHeading ?? null;
  const prevAnchor = opts?.prevAnchor ?? null;

  let bestRun: PathRun | null = null;
  let bestScore = Infinity;

  for (let chunkIdx = 0; chunkIdx < segments.length; chunkIdx++) {
    const chunk = segments[chunkIdx];
    const fromCands = snapCandidatesInChunk(chunk, chunkIdx, a, MAX_OFF_M);
    if (fromCands.length === 0) continue;
    const toCands = snapCandidatesInChunk(chunk, chunkIdx, b, MAX_OFF_M);
    if (toCands.length === 0) continue;

    for (const from of fromCands) {
      for (const to of toCands) {
        const length = along(chunk, from, to);
        if (length < 0 || length > maxAllowedLen) continue;

        let score = from.off + to.off + (direct > 20 ? Math.max(0, length - direct) * 0.08 : 0);

        if (preferredHeading != null) {
          const endDiff = angleDiffDeg(to.heading, preferredHeading);
          const startDiff = angleDiffDeg(from.heading, preferredHeading);
          // 도착 지점의 도로 방향이 알려진 주행 방향과 정반대(>105°)면 강하게 배제
          score += endDiff > 105 ? 240 : endDiff * 0.5;
          score += startDiff > 115 ? 110 : startDiff * 0.2;
        }

        if (prevAnchor && prevAnchor.chunk === chunkIdx && prevAnchor.seg < chunk.length - 1) {
          const fwdM = along(chunk, prevAnchor, from);
          const revM = fwdM < 0 ? along(chunk, from, prevAnchor) : -1;
          if (fwdM >= 0 && fwdM <= 2_400) {
            score -= 55;
          } else if (revM >= 0 && revM <= 40) {
            score -= 25;
          }
        }

        if (score < bestScore) {
          bestScore = score;
          bestRun = {
            path: chunk,
            chunk: chunkIdx,
            from,
            to,
            toAnchor: to,
            length,
          };
        }
      }
    }
  }

  return bestRun;
}

/** 구간의 진행률(0~1) 에 해당하는 좌표 */
export function walk(run: PathRun, ratio: number): LatLng {
  const r = Math.max(0, Math.min(1, ratio));
  const start = at(run.path, run.from);
  const end = at(run.path, run.to);
  if (r <= 0 || run.length <= 0) return start;
  if (r >= 1) return end;

  if (run.from.seg === run.to.seg) {
    return [start[0] + (end[0] - start[0]) * r, start[1] + (end[1] - start[1]) * r];
  }

  const want = run.length * r;
  let acc = 0;
  let cur = start;

  const step = (next: LatLng): LatLng | null => {
    const d = distM(cur, next);
    if (acc + d >= want) {
      const t = d === 0 ? 0 : (want - acc) / d;
      return [cur[0] + (next[0] - cur[0]) * t, cur[1] + (next[1] - cur[1]) * t];
    }
    acc += d;
    cur = next;
    return null;
  };

  for (let i = run.from.seg + 1; i <= run.to.seg; i++) {
    const hit = step(run.path[i]);
    if (hit) return hit;
  }
  return step(end) ?? end;
}

/** 구간의 진행률(0~1)에 해당하는 좌표와 현재 도로 선분의 정확한 접선 방위각 */
export function walkWithHeading(run: PathRun, ratio: number): { pos: LatLng; heading: number } {
  const r = Math.max(0, Math.min(1, ratio));
  const start = at(run.path, run.from);
  const end = at(run.path, run.to);

  if (run.from.seg === run.to.seg || run.length <= 0) {
    const pos: LatLng = [start[0] + (end[0] - start[0]) * r, start[1] + (end[1] - start[1]) * r];
    const h = localRoadHeading(run.path, run.from.seg, run.from.t + (run.to.t - run.from.t) * r);
    return { pos, heading: h };
  }

  const want = run.length * r;
  let acc = 0;
  let cur = start;

  for (let i = run.from.seg + 1; i <= run.to.seg; i++) {
    const next = run.path[i];
    const d = distM(cur, next);
    if (acc + d >= want) {
      const t = d === 0 ? 0 : (want - acc) / d;
      const pos: LatLng = [cur[0] + (next[0] - cur[0]) * t, cur[1] + (next[1] - cur[1]) * t];
      return { pos, heading: localRoadHeading(run.path, i - 1, t) };
    }
    acc += d;
    cur = next;
  }

  const d = distM(cur, end);
  const t = d === 0 ? 1 : Math.min(1, (want - acc) / d);
  const pos: LatLng = [cur[0] + (end[0] - cur[0]) * t, cur[1] + (end[1] - cur[1]) * t];
  return {
    pos,
    heading: localRoadHeading(run.path, run.to.seg, run.to.t * t),
  };
}

/**
 * 버스를 실제 도로 노선 위에 붙이고, 주행 방향(preferredHeading)과 일치하는
 * 차선·연속 구간 앵커를 함께 반환한다.
 */
export function snapWithHeading(
  input: RoutePathInput,
  p: LatLng,
  preferredHeading?: number | null,
  prevAnchor?: PathAnchor | null,
): { pos: LatLng; heading: number; anchor: PathAnchor } | null {
  const segments = toSegments(input);
  if (segments.length === 0) return null;

  const findBest = (maxOff: number): PathAnchor | null => {
    let best: PathAnchor | null = null;
    let bestScore = Infinity;

    for (let chunkIdx = 0; chunkIdx < segments.length; chunkIdx++) {
      const chunk = segments[chunkIdx];
      const cands = snapCandidatesInChunk(chunk, chunkIdx, p, maxOff);
      for (const cand of cands) {
        let score = cand.off;
        if (preferredHeading != null) {
          const diff = angleDiffDeg(cand.heading, preferredHeading);
          score += diff > 95 ? 160 : diff * 0.45;
        }
        if (prevAnchor && prevAnchor.chunk === chunkIdx && prevAnchor.seg < chunk.length - 1) {
          const fwdM = along(chunk, prevAnchor, cand);
          const revM = fwdM < 0 ? along(chunk, cand, prevAnchor) : -1;
          if (fwdM >= 0 && fwdM <= 2_400) {
            score -= 55;
          } else if (revM >= 0 && revM <= 40) {
            score -= 25;
          }
        }
        if (score < bestScore) {
          bestScore = score;
          best = cand;
        }
      }
    }
    return best;
  };

  // 1차 75m 정밀 스냅 실패 시 GPS 오차·터널 구간 대응 160m 2차 스냅으로 도로 이탈 방지
  const best = findBest(MAX_OFF_M) ?? findBest(FALLBACK_MAX_OFF_M);
  if (!best) return null;
  const chunk = segments[best.chunk];
  return {
    pos: at(chunk, best),
    heading: best.heading,
    anchor: best,
  };
}

export interface AdvanceOptions {
  preferredHeading?: number | null;
  anchor?: PathAnchor | null;
}

/**
 * 마지막 확인 지점에서 실제 도로 노선 폴리라인을 따라 전방 distanceM(m) 만큼
 * 부드럽게 전진한 좌표와 도로 접선 방위각을 구한다.
 *
 * - 직전 도착 앵커(anchor)가 있으면 그 연속 구간·선분에 고정해 반대 차선으로 튀지 않는다.
 * - 연속 구간의 끝에 도달하면 더 이상 점프하지 않고 그 자리에서 멈춘다.
 */
export function advanceAlongPath(
  input: RoutePathInput,
  p: LatLng,
  distanceM: number,
  opts?: AdvanceOptions,
): { pos: LatLng; heading: number } | null {
  const segments = toSegments(input);
  if (segments.length === 0) return null;

  let anchor = opts?.anchor ?? null;
  if (
    !anchor ||
    anchor.chunk < 0 ||
    anchor.chunk >= segments.length ||
    anchor.seg < 0 ||
    anchor.seg >= segments[anchor.chunk].length - 1
  ) {
    const snapped = snapWithHeading(segments, p, opts?.preferredHeading);
    if (!snapped) return null;
    if (
      opts?.preferredHeading != null &&
      angleDiffDeg(snapped.heading, opts.preferredHeading) > 85
    ) {
      return null;
    }
    anchor = snapped.anchor;
  }

  const path = segments[anchor.chunk];
  let cur = at(path, anchor);
  let remaining = Math.max(0, distanceM);

  for (let i = anchor.seg + 1; i < path.length; i++) {
    const next = path[i];
    const segLen = distM(cur, next);
    if (segLen >= remaining) {
      const ratio = segLen === 0 ? 0 : remaining / segLen;
      const pos: LatLng = [
        cur[0] + (next[0] - cur[0]) * ratio,
        cur[1] + (next[1] - cur[1]) * ratio,
      ];
      return { pos, heading: localRoadHeading(path, i - 1, ratio) };
    }
    remaining -= segLen;
    cur = next;
  }

  const lastSeg = path.length - 2;
  return { pos: path[path.length - 1], heading: localRoadHeading(path, lastSeg, 1) };
}

/**
 * 같은 연속 도로 구간(chunk) 위 두 앵커 사이의 부호 있는 도로 거리(m)를 반환한다.
 * - 양수: `to` 가 `from` 보다 전방에 있음
 * - 음수: `to` 가 `from` 보다 후방에 있음
 * - `null`: 서로 다른 구간이거나 유효하지 않은 앵커
 */
export function signedRoadDeltaM(
  input: RoutePathInput,
  from: PathAnchor,
  to: PathAnchor,
): number | null {
  if (from.chunk !== to.chunk) return null;
  const segments = toSegments(input);
  const path = segments[from.chunk];
  if (!path || path.length < 2) return null;
  if (
    from.seg < 0 ||
    from.seg >= path.length - 1 ||
    to.seg < 0 ||
    to.seg >= path.length - 1
  ) {
    return null;
  }
  const fwd = along(path, from, to);
  if (fwd >= 0) return fwd;
  const rev = along(path, to, from);
  return rev >= 0 ? -rev : null;
}

/**
 * 도로 앵커(`anchor`)에서 전방으로 정확히 `distanceM`(m) 전진한 좌표·방위각·새 앵커를 반환한다.
 * - 동일 연속 도로 구간 위에서만 전진하므로 반대 차선 점프나 도로 이탈이 불가능하다.
 * - 구간 끝에 도달하면 `reachedEnd: true` 와 함께 끝점 앵커를 반환한다.
 */
export function advanceFromAnchor(
  input: RoutePathInput,
  anchor: PathAnchor,
  distanceM: number,
): {
  pos: LatLng;
  heading: number;
  anchor: PathAnchor;
  movedM: number;
  reachedEnd: boolean;
} | null {
  const segments = toSegments(input);
  const path = segments[anchor.chunk];
  if (!path || path.length < 2 || anchor.seg < 0 || anchor.seg >= path.length - 1) {
    return null;
  }

  const startPos = at(path, anchor);
  const want = Math.max(0, distanceM);
  if (want <= 1e-4) {
    return {
      pos: startPos,
      heading: anchor.heading,
      anchor,
      movedM: 0,
      reachedEnd: false,
    };
  }

  let remaining = want;
  let moved = 0;

  // 1) 현재 선분(anchor.seg)의 남은 구간 먼저 진행
  const segA = path[anchor.seg];
  const segB = path[anchor.seg + 1];
  const fullFirstLen = distM(segA, segB);
  const remFirstLen = fullFirstLen * Math.max(0, 1 - anchor.t);
  if (remFirstLen >= remaining) {
    const nextT = fullFirstLen <= 1e-6 ? 1 : Math.min(1, anchor.t + remaining / fullFirstLen);
    const pos: LatLng = [
      segA[0] + (segB[0] - segA[0]) * nextT,
      segA[1] + (segB[1] - segA[1]) * nextT,
    ];
    const h = fullFirstLen > 0.2 ? localRoadHeading(path, anchor.seg, nextT) : anchor.heading;
    return {
      pos,
      heading: h,
      anchor: { chunk: anchor.chunk, seg: anchor.seg, t: nextT, off: anchor.off, heading: h },
      movedM: want,
      reachedEnd: false,
    };
  }
  remaining -= remFirstLen;
  moved += remFirstLen;

  // 2) 이후 선분 순차 전진
  for (let segIdx = anchor.seg + 1; segIdx < path.length - 1; segIdx++) {
    const a = path[segIdx];
    const b = path[segIdx + 1];
    const segLen = distM(a, b);
    if (segLen >= remaining) {
      const nextT = segLen <= 1e-6 ? 0 : Math.min(1, remaining / segLen);
      const pos: LatLng = [a[0] + (b[0] - a[0]) * nextT, a[1] + (b[1] - a[1]) * nextT];
      const h = segLen > 0.2 ? localRoadHeading(path, segIdx, nextT) : anchor.heading;
      return {
        pos,
        heading: h,
        anchor: { chunk: anchor.chunk, seg: segIdx, t: nextT, off: anchor.off, heading: h },
        movedM: moved + remaining,
        reachedEnd: false,
      };
    }
    remaining -= segLen;
    moved += segLen;
  }

  const lastSeg = path.length - 2;
  const lastA = path[lastSeg];
  const lastB = path[lastSeg + 1];
  const h = distM(lastA, lastB) > 0.2 ? localRoadHeading(path, lastSeg, 1) : anchor.heading;
  return {
    pos: lastB,
    heading: h,
    anchor: { chunk: anchor.chunk, seg: lastSeg, t: 1, off: anchor.off, heading: h },
    movedM: moved,
    reachedEnd: true,
  };
}

/**
 * 표준노드링크(GBIS) 양방향 노선선의 교차로 X자 꼬임(bowtie) 제거용 표시 보정.
 *
 * 표준노드링크는 왕복 상·하행 선을 도로 양쪽 차선(8~20m 간격)으로 분리했다가
 * 교차로마다 단일 중심 노드 하나로 모으기 때문에, 두 선을 그대로 그리면
 * 모든 교차로와 횡단보도에서 선이 X자로 엇갈려 보인다.
 *
 * 28m 이내에 역방향(135° 이상) 쌍둥이 선분이 있는 정점을 도로 중앙선 중점으로
 * 수렴시켜 1개의 매끈한 단일 노선선으로 정돈한다. (편도 순환 구간은 그대로 유지)
 * 실제 버스 주행 스냅에는 원본 방향별 좌표를 그대로 사용한다.
 */
export function collapseCenterlineForDisplay(
  input: RoutePathInput | null | undefined,
): RouteSegments {
  const chunks = toSegments(input);
  if (chunks.length === 0) return [];

  const segs: { ci: number; i: number; a: LatLng; b: LatLng; h: number }[] = [];
  chunks.forEach((ch, ci) => {
    for (let i = 0; i < ch.length - 1; i++) {
      if (distM(ch[i], ch[i + 1]) < 0.5) continue;
      segs.push({ ci, i, a: ch[i], b: ch[i + 1], h: bearingDeg(ch[i], ch[i + 1]) });
    }
  });

  const MAX_PAIR_M = 28;

  return chunks.map((ch, ci) =>
    ch.map((p, i) => {
      const h =
        i < ch.length - 1 && distM(ch[i], ch[i + 1]) >= 0.5
          ? bearingDeg(ch[i], ch[i + 1])
          : i > 0 && distM(ch[i - 1], ch[i]) >= 0.5
            ? bearingDeg(ch[i - 1], ch[i])
            : null;
      if (h == null) return p;

      let bestQ: LatLng | null = null;
      let bestD = MAX_PAIR_M;
      for (const s of segs) {
        if (s.ci === ci && Math.abs(s.i - i) <= 4) continue;
        if (angleDiffDeg(h, s.h) < 135) continue;
        const { t, d } = project(p, s.a, s.b);
        if (d < bestD) {
          bestD = d;
          bestQ = [s.a[0] + (s.b[0] - s.a[0]) * t, s.a[1] + (s.b[1] - s.a[1]) * t];
        }
      }
      return bestQ ? ([(p[0] + bestQ[0]) / 2, (p[1] + bestQ[1]) / 2] as LatLng) : p;
    }),
  );
}
