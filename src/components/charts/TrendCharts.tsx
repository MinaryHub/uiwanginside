"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

/**
 * 의왕 히스토리용 작은 SVG 차트들 — 선(추이)·세로 막대·스파크라인.
 *
 * 규칙: 축은 하나, 선 2px, 막대 24px 이하·윗모서리 4px 라운드, 격자는 옅은 1px 실선.
 * 선 차트는 세로 기준선이 가까운 연도에 붙고 그 해의 모든 계열 값을 보여 준다.
 * 막대는 막대 자체가 툴팁 대상이다. 키보드(←/→)로도 같은 값을 읽을 수 있다.
 * 툴팁은 거들 뿐이다 — 같은 값은 표 보기에도 있다.
 */

export interface Series {
  id: string;
  label: string;
  values: number[];
  /** CSS 색 (var(--…) 가능) */
  color: string;
  /** 끝 라벨용 짧은 이름 (없으면 label) */
  short?: string;
}

export interface RefLine {
  value: number;
  label: string;
}

/** 부모 폭을 잰다. 폭에 맞춰 실제 픽셀로 그려야 글자가 찌그러지지 않는다 */
function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(el);
    setW(Math.round(el.getBoundingClientRect().width));
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

/** 보기 좋은 눈금 간격 (1·2·2.5·5 × 10^n) */
function niceStep(range: number, count: number): number {
  const raw = Math.max(range, 1e-9) / count;
  const p = 10 ** Math.floor(Math.log10(raw));
  const n = raw / p;
  const s = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return s * p;
}

function domainFor(values: number[], zeroBased: boolean, extra: number[] = []) {
  const all = [...values, ...extra];
  const lo = zeroBased ? 0 : Math.min(...all);
  const hi = Math.max(...all);
  const step = niceStep(hi - lo || hi || 1, 4);
  const min = zeroBased ? 0 : Math.floor(lo / step) * step;
  const max = Math.ceil(hi / step) * step;
  const ticks: number[] = [];
  for (let v = min; v <= max + step / 2; v += step) ticks.push(Math.round(v * 1000) / 1000);
  return { min, max: max === min ? min + step : max, ticks };
}

/** x 축에 찍을 연도 — 4년 간격 + 마지막 해 (마지막과 너무 가까운 눈금은 뺀다) */
function xLabelIndexes(years: number[], every: number): number[] {
  const last = years.length - 1;
  const idx = years.map((_, i) => i).filter((i) => i % every === 0 && last - i >= Math.ceil(every / 2));
  idx.push(last);
  return idx;
}

/** 키보드로 연도 이동 */
function stepKeys(e: KeyboardEvent, i: number | null, n: number, set: (v: number | null) => void) {
  if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
    e.preventDefault();
    const d = e.key === "ArrowRight" ? 1 : -1;
    set(i == null ? (d > 0 ? 0 : n - 1) : Math.max(0, Math.min(n - 1, i + d)));
  } else if (e.key === "Escape") {
    set(null);
  }
}

function Tooltip({ x, width, children }: { x: number; width: number; children: ReactNode }) {
  // 기준선 오른쪽에 띄우되, 끝에 가까우면 왼쪽으로 넘긴다
  const flip = x > width * 0.58;
  return (
    <div
      role="status"
      className="pointer-events-none absolute top-0 z-10 min-w-[7.5rem] rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-[11px] shadow-[var(--shadow-sm)]"
      style={flip ? { right: width - x + 8 } : { left: x + 8 }}
    >
      {children}
    </div>
  );
}

/** 툴팁 한 줄 — 값이 먼저, 이름은 뒤. 색은 짧은 선으로만 */
function TipRow({ color, value, label }: { color?: string; value: string; label: string }) {
  return (
    <div className="flex items-center gap-1.5 leading-tight">
      {color && <span aria-hidden className="h-[2px] w-3 shrink-0 rounded-full" style={{ background: color }} />}
      <span className="font-extrabold tabular-nums text-[var(--text)]">{value}</span>
      <span className="text-[var(--text-muted)]">{label}</span>
    </div>
  );
}

const PAD = { top: 12, bottom: 22, left: 38 };

export function LineTrend({
  years,
  series,
  format,
  axisFormat,
  height = 168,
  area = false,
  zeroBased = false,
  refLines = [],
  endLabels = true,
  ariaLabel,
}: {
  years: number[];
  series: Series[];
  /** 툴팁·끝 라벨 값 */
  format: (v: number) => string;
  /** y 축 눈금 */
  axisFormat: (v: number) => string;
  height?: number;
  /** 계열이 하나일 때 아래를 옅게 칠한다 */
  area?: boolean;
  zeroBased?: boolean;
  refLines?: RefLine[];
  /** 선 끝에 값(여러 계열이면 이름+값)을 직접 붙인다 */
  endLabels?: boolean;
  ariaLabel: string;
}) {
  const [box, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const multi = series.length > 1;
  const endText = (s: Series) =>
    multi ? `${s.short ?? s.label} ${format(s.values[s.values.length - 1])}` : format(s.values[s.values.length - 1]);
  // 끝 라벨 폭만큼 오른쪽을 비운다 (한글 ≈ 10.5px, 그 밖 ≈ 6.2px)
  const textW = (t: string) => [...t].reduce((w, ch) => w + (/[가-힣]/.test(ch) ? 10.5 : 6.2), 0);
  const padRight = endLabels ? Math.min(110, Math.max(...series.map((s) => textW(endText(s)))) + 14) : 10;

  const all = series.flatMap((s) => s.values);
  const { min, max, ticks } = domainFor(all, zeroBased, refLines.map((r) => r.value));
  const innerW = Math.max(40, width - PAD.left - padRight);
  const innerH = height - PAD.top - PAD.bottom;
  const x = (i: number) => PAD.left + (years.length === 1 ? innerW / 2 : (i / (years.length - 1)) * innerW);
  const y = (v: number) => PAD.top + innerH - ((v - min) / (max - min)) * innerH;
  const last = years.length - 1;

  const pick = (clientX: number) => {
    const el = box.current;
    if (!el) return;
    const px = clientX - el.getBoundingClientRect().left;
    const t = (px - PAD.left) / innerW;
    setHover(Math.max(0, Math.min(last, Math.round(t * last))));
  };

  // 끝 라벨이 겹치면 위아래로 밀지 않는다 — 범례와 툴팁에 맡기고 라벨을 뺀다
  const endYs = series.map((s) => y(s.values[last]));
  const endClash = multi && endYs.some((a, i) => endYs.some((b, j) => i < j && Math.abs(a - b) < 13));

  return (
    <div
      ref={box}
      className="relative select-none outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
      style={{ height }}
      tabIndex={0}
      role="img"
      aria-label={ariaLabel}
      onPointerMove={(e) => pick(e.clientX)}
      onPointerDown={(e) => pick(e.clientX)}
      onPointerLeave={(e) => e.pointerType === "mouse" && setHover(null)}
      onKeyDown={(e) => stepKeys(e, hover, years.length, setHover)}
      onBlur={() => setHover(null)}
    >
      {width > 0 && (
        <svg width={width} height={height} className="block overflow-visible" aria-hidden>
          {/* 격자 + y 눈금 */}
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={PAD.left + innerW} y1={y(t)} y2={y(t)} stroke="var(--viz-grid)" strokeWidth={1} />
              <text x={PAD.left - 6} y={y(t)} dy="0.32em" textAnchor="end" className="fill-[var(--text-muted)] text-[10px] tabular-nums">
                {axisFormat(t)}
              </text>
            </g>
          ))}
          {/* x 눈금 */}
          {xLabelIndexes(years, 4).map((i) => (
            <text key={i} x={x(i)} y={height - 6} textAnchor="middle" className="fill-[var(--text-muted)] text-[10px] tabular-nums">
              {years[i]}
            </text>
          ))}
          {/* 기준선 (예: 고령사회 14%) — 데이터 선 아래 */}
          {refLines
            .filter((r) => r.value >= min && r.value <= max)
            .map((r) => {
              // 라벨을 선 위/아래 중 데이터 선이 지나지 않는 쪽에 둔다
              const lx0 = PAD.left + 4;
              const lx1 = lx0 + textW(r.label);
              const ry = y(r.value);
              const near = series.flatMap((s) =>
                s.values.map((v, i) => ({ px: x(i), py: y(v) })).filter((p) => p.px >= lx0 - 8 && p.px <= lx1 + 8),
              );
              const hitsAbove = near.some((p) => p.py < ry && p.py > ry - 16);
              const hitsBelow = near.some((p) => p.py > ry && p.py < ry + 16);
              const below = hitsAbove && !hitsBelow;
              return (
              <g key={r.label}>
                <line
                  x1={PAD.left}
                  x2={PAD.left + innerW}
                  y1={y(r.value)}
                  y2={y(r.value)}
                  stroke="var(--text-muted)"
                  strokeWidth={1.5}
                  strokeDasharray="6 4"
                  opacity={0.7}
                />
                <text
                  x={lx0}
                  y={below ? ry + 12 : ry - 4}
                  className="fill-[var(--text-muted)] text-[10px] font-semibold"
                  style={{ paintOrder: "stroke", stroke: "var(--surface)", strokeWidth: 3 }}
                >
                  {r.label}
                </text>
              </g>
              );
            })}
          {/* 면 (계열 하나일 때만) */}
          {area && !multi && (
            <path
              d={`M${x(0)},${y(min)} ${series[0].values.map((v, i) => `L${x(i)},${y(v)}`).join(" ")} L${x(last)},${y(min)} Z`}
              fill={series[0].color}
              opacity={0.1}
            />
          )}
          {/* 선 */}
          {series.map((s) => (
            <path
              key={s.id}
              d={s.values.map((v, i) => `${i ? "L" : "M"}${x(i)},${y(v)}`).join(" ")}
              fill="none"
              stroke={s.color}
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ))}
          {/* 끝 점 + 끝 라벨 */}
          {series.map((s, si) => (
            <g key={s.id}>
              <circle cx={x(last)} cy={y(s.values[last])} r={4} fill={s.color} stroke="var(--surface)" strokeWidth={2} />
              {endLabels && !endClash && (
                <text x={x(last) + 8} y={endYs[si]} dy="0.32em" className="fill-[var(--text)] text-[10.5px] font-bold tabular-nums">
                  {endText(s)}
                </text>
              )}
            </g>
          ))}
          {/* 기준선 + 그 해의 점 */}
          {hover != null && (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={PAD.top + innerH} stroke="var(--text-muted)" strokeWidth={1} opacity={0.6} />
              {series.map((s) => (
                <circle key={s.id} cx={x(hover)} cy={y(s.values[hover])} r={4} fill={s.color} stroke="var(--surface)" strokeWidth={2} />
              ))}
            </g>
          )}
        </svg>
      )}
      {hover != null && width > 0 && (
        <Tooltip x={x(hover)} width={width}>
          <div className="mb-0.5 font-bold text-[var(--text-muted)]">{years[hover]}년</div>
          {series.map((s) => (
            <TipRow key={s.id} color={multi ? s.color : undefined} value={format(s.values[hover])} label={multi ? s.label : ""} />
          ))}
        </Tooltip>
      )}
    </div>
  );
}

export function ColumnTrend({
  years,
  values,
  format,
  axisFormat,
  color,
  label,
  breakBefore,
  breakLabel,
  height = 176,
  ariaLabel,
}: {
  years: number[];
  values: number[];
  format: (v: number) => string;
  axisFormat: (v: number) => string;
  color: string;
  /** 툴팁에 붙는 지표 이름 */
  label: string;
  /** 이 연도 앞에 점선 경계를 긋는다 (조사 방식 변경 등) */
  breakBefore?: number;
  breakLabel?: string;
  height?: number;
  ariaLabel: string;
}) {
  const [box, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const padRight = 8;
  const top = breakLabel ? 26 : 16;
  const { max, ticks } = domainFor(values, true);
  const innerW = Math.max(40, width - PAD.left - padRight);
  const innerH = height - top - PAD.bottom;
  const band = innerW / values.length;
  const barW = Math.min(24, band * 0.5);
  const cx = (i: number) => PAD.left + band * i + band / 2;
  const y = (v: number) => top + innerH - (v / max) * innerH;
  const base = y(0);
  const bi = breakBefore != null ? years.indexOf(breakBefore) : -1;

  /** 윗모서리만 4px 둥근 막대 */
  const barPath = (i: number) => {
    const x0 = cx(i) - barW / 2;
    const yt = y(values[i]);
    const r = Math.min(4, (base - yt) / 2, barW / 2);
    return `M${x0},${base} V${yt + r} Q${x0},${yt} ${x0 + r},${yt} H${x0 + barW - r} Q${x0 + barW},${yt} ${x0 + barW},${yt + r} V${base} Z`;
  };

  return (
    <div
      ref={box}
      className="relative select-none outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
      style={{ height }}
      tabIndex={0}
      role="img"
      aria-label={ariaLabel}
      onKeyDown={(e) => stepKeys(e, hover, years.length, setHover)}
      onBlur={() => setHover(null)}
      onPointerLeave={(e) => e.pointerType === "mouse" && setHover(null)}
    >
      {width > 0 && (
        <svg width={width} height={height} className="block overflow-visible" aria-hidden>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={PAD.left + innerW} y1={y(t)} y2={y(t)} stroke={t === 0 ? "var(--viz-axis)" : "var(--viz-grid)"} strokeWidth={1} />
              <text x={PAD.left - 6} y={y(t)} dy="0.32em" textAnchor="end" className="fill-[var(--text-muted)] text-[10px] tabular-nums">
                {axisFormat(t)}
              </text>
            </g>
          ))}
          {bi > 0 && (
            <g>
              <line
                x1={PAD.left + band * bi}
                x2={PAD.left + band * bi}
                y1={top - 8}
                y2={base}
                stroke="var(--text-muted)"
                strokeWidth={1.5}
                strokeDasharray="6 4"
                opacity={0.7}
              />
              {breakLabel && (
                <text x={PAD.left + band * bi + 4} y={top - 12} className="fill-[var(--text-muted)] text-[10px] font-semibold">
                  {breakLabel}
                </text>
              )}
            </g>
          )}
          {values.map((v, i) => (
            <g key={years[i]}>
              <path d={barPath(i)} fill={color} opacity={hover == null || hover === i ? 1 : 0.45} />
              <text x={cx(i)} y={y(v) - 5} textAnchor="middle" className="fill-[var(--text)] text-[10px] font-bold tabular-nums">
                {format(v)}
              </text>
              <text x={cx(i)} y={height - 6} textAnchor="middle" className="fill-[var(--text-muted)] text-[10px] tabular-nums">
                {years[i]}
              </text>
              {/* 막대보다 넓은 투명 히트 영역 */}
              <rect
                x={PAD.left + band * i}
                y={top}
                width={band}
                height={innerH}
                fill="transparent"
                onPointerEnter={() => setHover(i)}
                onPointerDown={() => setHover(i)}
              />
            </g>
          ))}
        </svg>
      )}
      {hover != null && width > 0 && (
        <Tooltip x={cx(hover)} width={width}>
          <div className="mb-0.5 font-bold text-[var(--text-muted)]">
            {years[hover]}년{bi > 0 && hover < bi ? " · 이전 조사 방식" : ""}
          </div>
          <TipRow value={format(values[hover])} label={label} />
        </Tooltip>
      )}
    </div>
  );
}

/** 행 안의 작은 추이선 — 축 없이 모양만. 값은 옆 숫자와 표 보기가 맡는다 */
export function Sparkline({
  values,
  color,
  width = 72,
  height = 22,
}: {
  values: number[];
  color: string;
  width?: number;
  height?: number;
}) {
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const pad = 4;
  const x = (i: number) => pad + (i / Math.max(1, values.length - 1)) * (width - pad * 2);
  const y = (v: number) => pad + (height - pad * 2) * (1 - (hi === lo ? 0.5 : (v - lo) / (hi - lo)));
  const last = values.length - 1;
  return (
    <svg width={width} height={height} aria-hidden className="block shrink-0 overflow-visible">
      <path
        d={values.map((v, i) => `${i ? "L" : "M"}${x(i)},${y(v)}`).join(" ")}
        fill="none"
        stroke={color}
        strokeWidth={2}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <circle cx={x(last)} cy={y(values[last])} r={3} fill={color} stroke="var(--surface)" strokeWidth={1.5} />
    </svg>
  );
}
