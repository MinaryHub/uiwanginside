"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Section } from "@/components/ui";
import { LineTrend, ColumnTrend, Sparkline } from "@/components/charts/TrendCharts";
import {
  CITY_HISTORY,
  HISTORY_YEARS,
  POPULATION_HISTORY,
  POP_HISTORY_SOURCE,
  INDUSTRY_HISTORY,
  TIMELINE,
  TIMELINE_SOURCE,
  TIMELINE_SOURCE_URL,
  share,
  changePct,
  type RegionHistory,
} from "@/lib/history";
import { DONG_POPULATION, TOTAL_POPULATION, POPULATION_AS_OF } from "@/lib/population";

/**
 * 의왕의 변화 — 연도별 인구·연령 구조·동별 추이·사업체, 그리고 행정 연혁.
 *
 * 한 번에 하나의 질문만 보여 준다(탭). 차트마다 같은 값을 표로도 볼 수 있다 —
 * 색이나 마우스 없이도 숫자를 읽을 수 있어야 한다.
 */

type Tab = "pop" | "age" | "dong" | "industry" | "timeline";

const TABS: [Tab, string][] = [
  ["pop", "인구"],
  ["age", "연령"],
  ["dong", "동별"],
  ["industry", "산업"],
  ["timeline", "연혁"],
];

const fmt = (n: number) => n.toLocaleString("ko-KR");
const pct = (n: number) => `${n.toFixed(1)}%`;
const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(1)}%`;
/** 축 눈금 — 만 단위. 15만, 15.5만 */
const man = (n: number) => `${(n / 10_000).toLocaleString("ko-KR", { maximumFractionDigits: 1 })}만`;

const FIRST = HISTORY_YEARS[0];
const LAST = HISTORY_YEARS[HISTORY_YEARS.length - 1];
const LAST_I = HISTORY_YEARS.length - 1;

function Chips<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1">
      {options.map(([k, text]) => {
        const on = value === k;
        return (
          <button
            key={k}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(k)}
            className={`press min-h-[30px] rounded-full border px-2.5 py-0.5 text-[11.5px] font-bold transition ${
              on
                ? "brand-fill"
                : "border-[var(--border)] text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
            }`}
          >
            {text}
          </button>
        );
      })}
    </div>
  );
}

function Tile({ value, label, sub }: { value: string; label: string; sub?: string }) {
  return (
    <div className="min-w-0 rounded-[var(--radius)] bg-[var(--surface-2)] px-2 py-2 text-center">
      <div className="truncate text-[length:var(--text-base)] font-bold leading-tight tabular-nums">
        {value}
      </div>
      <div className="mt-0.5 truncate text-[length:var(--text-2xs)] font-semibold text-[var(--text-muted)]">
        {label}
      </div>
      {sub && (
        <div className="truncate text-[length:var(--text-2xs)] text-[var(--text-muted)]">{sub}</div>
      )}
    </div>
  );
}

/** 범례 — 짧은 선(계열 색) + 글자(본문 색) */
function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <ul className="mb-1 flex flex-wrap gap-x-3 gap-y-1 text-[11.5px] font-semibold text-[var(--text-muted)]">
      {items.map((it) => (
        <li key={it.label} className="flex items-center gap-1.5">
          <span aria-hidden className="h-[3px] w-3.5 rounded-full" style={{ background: it.color }} />
          {it.label}
        </li>
      ))}
    </ul>
  );
}

/** 차트 아래 "표로 보기" — 같은 숫자를 행렬로 */
function DataTable({
  caption,
  head,
  rows,
}: {
  caption: string;
  head: string[];
  rows: (string | number)[][];
}) {
  return (
    <div className="mt-2 max-h-64 overflow-auto rounded-[var(--radius)] border border-[var(--border)]">
      <table className="w-full border-collapse text-[12px] tabular-nums">
        <caption className="sr-only">{caption}</caption>
        <thead className="sticky top-0 bg-[var(--surface-2)]">
          <tr>
            {head.map((h, i) => (
              <th
                key={h}
                scope="col"
                className={`px-2 py-1.5 font-bold text-[var(--text-muted)] ${i === 0 ? "text-left" : "text-right"}`}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={String(r[0])} className="border-t border-[var(--border)]">
              {r.map((c, i) =>
                i === 0 ? (
                  <th key={i} scope="row" className="px-2 py-1 text-left font-semibold">
                    {c}
                  </th>
                ) : (
                  <td key={i} className="px-2 py-1 text-right">
                    {c}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TableToggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onToggle}
      className="press ml-auto min-h-[30px] shrink-0 rounded-full px-2 text-[11.5px] font-bold text-[var(--brand)] hover:bg-[var(--surface-2)]"
    >
      {on ? "차트로 보기" : "표로 보기"}
    </button>
  );
}

function Source({ children, href }: { children: ReactNode; href?: string }) {
  return (
    <p className="mt-2 text-[length:var(--text-2xs)] leading-snug text-[var(--text-muted)]">
      출처:{" "}
      {href ? (
        <a href={href} target="_blank" rel="noreferrer" className="underline underline-offset-2">
          {children}
        </a>
      ) : (
        children
      )}
    </p>
  );
}

/* ───────────────────────── 인구 ───────────────────────── */

type PopMetric = "population" | "households" | "perHousehold";

function PopulationTab({ table }: { table: boolean }) {
  const [metric, setMetric] = useState<PopMetric>("population");
  const c = CITY_HISTORY;
  const perHh = c.population.map((p, i) => Math.round((p / c.households[i]) * 100) / 100);

  const peakI = c.population.indexOf(Math.max(...c.population));
  const growth = changePct(c.population[0], c.population[LAST_I]);

  const spec = {
    population: {
      label: "인구",
      values: c.population,
      format: (v: number) => `${fmt(v)}명`,
      axis: man,
    },
    households: {
      label: "세대",
      values: c.households,
      format: (v: number) => `${fmt(v)}세대`,
      axis: man,
    },
    perHousehold: {
      label: "세대당 인구",
      values: perHh,
      format: (v: number) => `${v.toFixed(2)}명`,
      axis: (v: number) => v.toFixed(1),
    },
  }[metric];

  return (
    <>
      <div className="mb-3 grid grid-cols-3 gap-1.5">
        <Tile value={fmt(c.population[LAST_I])} label={`${LAST}년 말 인구`} />
        <Tile value={signed(growth)} label={`${FIRST}년 대비`} />
        <Tile value={fmt(c.population[peakI])} label={`최고 (${HISTORY_YEARS[peakI]}년)`} />
      </div>

      <Chips
        label="지표"
        value={metric}
        onChange={setMetric}
        options={[
          ["population", "인구"],
          ["households", "세대"],
          ["perHousehold", "세대당 인구"],
        ]}
      />

      <div className="mt-2">
        {table ? (
          <DataTable
            caption={`의왕시 연도별 인구·세대 (${FIRST}–${LAST})`}
            head={["연도", "인구", "세대", "세대당"]}
            rows={HISTORY_YEARS.map((y, i) => [
              y,
              fmt(c.population[i]),
              fmt(c.households[i]),
              perHh[i].toFixed(2),
            ])}
          />
        ) : (
          <LineTrend
            years={HISTORY_YEARS}
            series={[{ id: metric, label: spec.label, values: spec.values, color: "var(--brand)" }]}
            format={spec.format}
            axisFormat={spec.axis}
            ariaLabel={`의왕시 ${spec.label} 추이, ${FIRST}년 ${spec.format(spec.values[0])}에서 ${LAST}년 ${spec.format(spec.values[LAST_I])}`}
          />
        )}
      </div>

      <p className="mt-2 text-[12px] leading-snug text-[var(--text-muted)]">
        세대는 {FIRST}년 {fmt(c.households[0])}에서 {LAST}년 {fmt(c.households[LAST_I])}로{" "}
        {changePct(c.households[0], c.households[LAST_I]).toFixed(1)}% 늘었고, 세대당 인구는{" "}
        {perHh[0].toFixed(2)}명에서 {perHh[LAST_I].toFixed(2)}명으로 줄었다. 최신 월 기준은{" "}
        {POPULATION_AS_OF} {fmt(TOTAL_POPULATION)}명.
      </p>
      <Source href="https://jumin.mois.go.kr/">{POP_HISTORY_SOURCE}</Source>
    </>
  );
}

/* ───────────────────────── 연령 ───────────────────────── */

function AgeTab({ table }: { table: boolean }) {
  const c = CITY_HISTORY;
  const young = c.young.map((v, i) => share(v, c.population[i]));
  const old = c.old.map((v, i) => share(v, c.population[i]));
  const working = c.working.map((v, i) => share(v, c.population[i]));
  // 고령 인구가 유소년을 넘어선 첫 해
  const crossI = old.findIndex((o, i) => o > young[i]);

  const series = [
    { id: "young", label: "유소년 (0–14세)", short: "0–14세", values: young, color: "var(--viz-1)" },
    { id: "old", label: "고령 (65세 이상)", short: "65세+", values: old, color: "var(--viz-2)" },
  ];

  return (
    <>
      <div className="mb-3 grid grid-cols-3 gap-1.5">
        <Tile value={pct(old[LAST_I])} label="65세 이상" sub={`${FIRST}년 ${pct(old[0])}`} />
        <Tile value={pct(young[LAST_I])} label="0–14세" sub={`${FIRST}년 ${pct(young[0])}`} />
        <Tile value={pct(working[LAST_I])} label="15–64세" sub={`${FIRST}년 ${pct(working[0])}`} />
      </div>

      {table ? (
        <DataTable
          caption={`의왕시 연령 구조 비율 (${FIRST}–${LAST})`}
          head={["연도", "0–14세", "15–64세", "65세+"]}
          rows={HISTORY_YEARS.map((y, i) => [y, pct(young[i]), pct(working[i]), pct(old[i])])}
        />
      ) : (
        <>
          <Legend items={series} />
          <LineTrend
            years={HISTORY_YEARS}
            series={series}
            format={pct}
            axisFormat={(v) => `${v}%`}
            zeroBased
            endLabels
            refLines={[
              { value: 14, label: "고령사회 14%" },
              { value: 20, label: "초고령사회 20%" },
            ]}
            ariaLabel={`의왕시 유소년 비율 ${pct(young[0])}에서 ${pct(young[LAST_I])}, 고령 비율 ${pct(old[0])}에서 ${pct(old[LAST_I])}`}
          />
        </>
      )}

      <p className="mt-2 text-[12px] leading-snug text-[var(--text-muted)]">
        {crossI >= 0
          ? `${HISTORY_YEARS[crossI]}년부터 65세 이상 인구가 14세 이하보다 많아졌다. `
          : ""}
        {LAST}년 고령 비율은 {pct(old[LAST_I])}로 초고령사회 기준(20%)에 다가서고 있다.
      </p>
      <Source href="https://jumin.mois.go.kr/">{POP_HISTORY_SOURCE}</Source>
    </>
  );
}

/* ───────────────────────── 동별 ───────────────────────── */

type DongMetric = "population" | "old";

const DONG_KEYS = DONG_POPULATION.map((d) => d.name).filter((n) => POPULATION_HISTORY[n]);

function DongTab({
  table,
  activeDong,
  onSelectDong,
}: {
  table: boolean;
  activeDong: string | null;
  onSelectDong: (d: { name: string; lat: number; lng: number }) => void;
}) {
  const [metric, setMetric] = useState<DongMetric>("population");

  const rows = useMemo(() => {
    const valuesOf = (r: RegionHistory) =>
      metric === "population" ? r.population : r.old.map((v, i) => share(v, r.population[i]));
    return DONG_KEYS.map((name) => {
      const v = valuesOf(POPULATION_HISTORY[name]);
      const delta =
        metric === "population" ? changePct(v[0], v[LAST_I]) : Math.round((v[LAST_I] - v[0]) * 10) / 10;
      return { name, values: v, delta };
    }).sort((a, b) => b.delta - a.delta);
  }, [metric]);

  const show = (v: number) => (metric === "population" ? fmt(v) : pct(v));
  const showDelta = (d: number) => (metric === "population" ? signed(d) : `${d > 0 ? "+" : ""}${d.toFixed(1)}%p`);

  return (
    <>
      <div className="mb-2 flex items-center gap-2">
        <Chips
          label="지표"
          value={metric}
          onChange={setMetric}
          options={[
            ["population", "인구"],
            ["old", "65세+ 비율"],
          ]}
        />
      </div>

      {table ? (
        <DataTable
          caption={`행정동별 ${metric === "population" ? "인구" : "65세 이상 비율"} (${FIRST}–${LAST})`}
          head={["연도", ...rows.map((r) => r.name)]}
          rows={HISTORY_YEARS.map((y, i) => [y, ...rows.map((r) => show(r.values[i]))])}
        />
      ) : (
        <ul className="space-y-1">
          {rows.map((r) => {
            const d = DONG_POPULATION.find((x) => x.name === r.name)!;
            const on = activeDong === r.name;
            return (
              <li key={r.name}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => onSelectDong(d)}
                  title={`${r.name} 경계 보기 · ${FIRST}년 ${show(r.values[0])} → ${LAST}년 ${show(r.values[LAST_I])}`}
                  className={`flex w-full items-center gap-2 rounded-[var(--radius)] border px-2 py-1.5 text-left transition ${
                    on ? "border-[var(--brand)]" : "border-transparent hover:bg-[var(--surface-2)]"
                  }`}
                  style={on ? { background: "color-mix(in srgb, var(--brand) 10%, transparent)" } : undefined}
                >
                  <span className="w-[52px] shrink-0 text-[13px] font-extrabold">{r.name}</span>
                  <Sparkline values={r.values} color={metric === "old" ? "var(--viz-2)" : "var(--brand)"} width={72} height={22} />
                  <span className="min-w-0 flex-1 text-right text-[12.5px] font-bold tabular-nums">
                    <span className="sr-only">{FIRST}년 {show(r.values[0])}에서 </span>
                    {show(r.values[LAST_I])}
                  </span>
                  <span className="w-[58px] shrink-0 text-right text-[12px] font-extrabold tabular-nums">
                    {showDelta(r.delta)}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <p className="mt-2 text-[12px] leading-snug text-[var(--text-muted)]">
        {FIRST}→{LAST}년 {metric === "population" ? "증감률" : "변화(%p)"} 순.{" "}
        {metric === "population" &&
          `${rows[0].name}이 가장 많이 늘었고 ${rows[rows.length - 1].name}이 가장 많이 줄었다. `}
        줄을 누르면 지도에서 동 경계를 보여 준다.
      </p>
      <Source href="https://jumin.mois.go.kr/">{POP_HISTORY_SOURCE}</Source>
    </>
  );
}

/* ───────────────────────── 산업 ───────────────────────── */

type IndMetric = "establishments" | "workers";

function IndustryTab({ table }: { table: boolean }) {
  const [metric, setMetric] = useState<IndMetric>("establishments");
  const h = INDUSTRY_HISTORY;
  const years = [...h.years];
  const values = [...h[metric]];
  const unit = metric === "establishments" ? "개" : "명";
  const label = metric === "establishments" ? "사업체" : "종사자";
  const bi = years.indexOf(h.methodBreakYear);
  const comparable = changePct(values[bi], values[values.length - 1]);

  return (
    <>
      <div className="mb-3 grid grid-cols-2 gap-1.5">
        <Tile value={fmt(h.establishments[h.establishments.length - 1])} label={`사업체 (${years[years.length - 1]})`} />
        <Tile value={fmt(h.workers[h.workers.length - 1])} label={`종사자 (${years[years.length - 1]})`} />
      </div>

      <Chips
        label="지표"
        value={metric}
        onChange={setMetric}
        options={[
          ["establishments", "사업체 수"],
          ["workers", "종사자 수"],
        ]}
      />

      <div className="mt-2">
        {table ? (
          <DataTable
            caption={`의왕시 사업체·종사자 수 (${years[0]}–${years[years.length - 1]})`}
            head={["연도", "사업체", "종사자"]}
            rows={years.map((y, i) => [y, fmt(h.establishments[i]), fmt(h.workers[i])])}
          />
        ) : (
          <ColumnTrend
            years={years}
            values={values}
            label={label}
            color="var(--brand)"
            format={(v) => `${fmt(v)}${unit}`}
            axisFormat={(v) => (v >= 10_000 ? man(v) : fmt(v))}
            breakBefore={h.methodBreakYear}
            breakLabel="조사 방식 변경"
            ariaLabel={`의왕시 ${label} 수, ${years[0]}년 ${fmt(values[0])}${unit}에서 ${years[years.length - 1]}년 ${fmt(values[values.length - 1])}${unit}`}
          />
        )}
      </div>

      <p className="mt-2 text-[12px] leading-snug text-[var(--text-muted)]">
        {h.methodBreakYear}년부터 소규모 사업체까지 행정자료로 세는 방식으로 바뀌어 그 앞뒤는 바로 비교하기
        어렵다. 같은 방식인 {h.methodBreakYear}→{years[years.length - 1]}년 {label}은 {signed(comparable)}.
      </p>
      <Source href={h.sourceUrl}>{h.source}</Source>
    </>
  );
}

/* ───────────────────────── 연혁 ───────────────────────── */

function TimelineTab() {
  return (
    <>
      <ol className="relative ml-1.5 border-l-2 border-[var(--border)]">
        {TIMELINE.map((e) => (
          <li key={e.when + e.title} className="relative pb-3 pl-4 last:pb-0">
            <span
              aria-hidden
              className="absolute -left-[6px] top-[5px] h-2.5 w-2.5 rounded-full border-2 border-[var(--surface)] bg-[var(--brand)]"
            />
            <div className="flex items-baseline gap-2">
              <span className="shrink-0 text-[12px] font-extrabold tabular-nums text-[var(--brand)]">{e.when}</span>
              <span className="text-[13px] font-bold">{e.title}</span>
            </div>
            {e.detail && (
              <p className="mt-0.5 text-[12px] leading-snug text-[var(--text-muted)]">{e.detail}</p>
            )}
          </li>
        ))}
      </ol>
      <Source href={TIMELINE_SOURCE_URL}>{TIMELINE_SOURCE}</Source>
    </>
  );
}

/* ───────────────────────── 패널 ───────────────────────── */

export default function HistoryPanel({
  activeDong,
  onSelectDong,
}: {
  activeDong: string | null;
  onSelectDong: (d: { name: string; lat: number; lng: number }) => void;
}) {
  const [tab, setTab] = useState<Tab>("pop");
  const [table, setTable] = useState(false);

  return (
    <Section
      title="의왕의 변화"
      right={
        tab === "timeline" ? undefined : <TableToggle on={table} onToggle={() => setTable((t) => !t)} />
      }
    >
      <div className="mb-3">
        <div role="tablist" aria-label="히스토리 항목" className="grid grid-cols-5 gap-1">
          {TABS.map(([k, text]) => {
            const on = tab === k;
            return (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => setTab(k)}
                className={`press min-h-[32px] rounded-full border px-1 text-[12.5px] font-extrabold transition ${
                  on
                    ? "brand-fill"
                    : "border-transparent text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
                }`}
              >
                {text}
              </button>
            );
          })}
        </div>
      </div>

      <div role="tabpanel">
        {tab === "pop" && <PopulationTab table={table} />}
        {tab === "age" && <AgeTab table={table} />}
        {tab === "dong" && <DongTab table={table} activeDong={activeDong} onSelectDong={onSelectDong} />}
        {tab === "industry" && <IndustryTab table={table} />}
        {tab === "timeline" && <TimelineTab />}
      </div>
    </Section>
  );
}
