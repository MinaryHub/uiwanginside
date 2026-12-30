"use client";

import { useState } from "react";
import Icon from "@/components/Icon";
import { Section } from "@/components/ui";
import {
  DONG_POPULATION,
  TOTAL_POPULATION,
  POPULATION_AS_OF,
  HOUSEHOLDS,
  CITY_AREA,
  density,
} from "@/lib/population";

type SortKey = "population" | "density" | "name";

const fmt = (n: number) => n.toLocaleString("ko-KR");

export default function PopulationPanel({
  onSelectDong,
  activeDong,
  homeDong,
  onToggleHomeDong,
}: {
  onSelectDong: (d: { name: string; lat: number; lng: number }) => void;
  activeDong: string | null;
  homeDong?: string | null;
  onToggleHomeDong?: (name: string) => void;
}) {
  const [sort, setSort] = useState<SortKey>("population");

  const rows = [...DONG_POPULATION].sort((a, b) => {
    if (sort === "name") return a.name.localeCompare(b.name, "ko");
    if (sort === "density")
      return density(b.population, b.area) - density(a.population, a.area);
    return b.population - a.population;
  });

  const metricOf = (d: (typeof DONG_POPULATION)[number]) =>
    sort === "density" ? density(d.population, d.area) : d.population;
  const max = Math.max(...rows.map(metricOf));

  return (
    <Section
      title="인구 · 세대"
      right={
        <span className="text-[11.5px] font-semibold text-[var(--text-muted)]">
          {POPULATION_AS_OF} 기준
        </span>
      }
    >
      {/* 시 전체 단일 헤어라인 요약 스트립 */}
      <div className="mb-3 grid grid-cols-3 divide-x divide-[var(--border)] rounded-[var(--radius)] bg-[var(--surface-2)]/70 py-2 text-center">
        <div className="px-2">
          <div className="tnum text-[16px] font-extrabold leading-tight">{fmt(TOTAL_POPULATION)}</div>
          <div className="mt-0.5 text-[11px] font-semibold text-[var(--text-muted)]">총인구</div>
        </div>
        <div className="px-2">
          <div className="tnum text-[16px] font-extrabold leading-tight">{fmt(HOUSEHOLDS.count)}</div>
          <div
            className="mt-0.5 text-[11px] font-semibold text-[var(--text-muted)]"
            title={`${HOUSEHOLDS.asOf} · ${HOUSEHOLDS.source}`}
          >
            세대 ({HOUSEHOLDS.asOf.replace("년 ", ".").replace("월", "")})
          </div>
        </div>
        <div className="px-2">
          <div className="tnum text-[16px] font-extrabold leading-tight">
            {fmt(density(TOTAL_POPULATION, CITY_AREA))}
          </div>
          <div className="mt-0.5 text-[11px] font-semibold text-[var(--text-muted)]">명/km²</div>
        </div>
      </div>

      {/* 정렬 */}
      <div className="mb-2 flex items-center gap-1">
        <span className="text-[12px] font-semibold text-[var(--text-muted)]">
          {rows.length}개 행정동
        </span>
        <div className="ml-auto flex gap-1">
          {(
            [
              ["population", "인구순"],
              ["density", "밀도순"],
              ["name", "가나다"],
            ] as const
          ).map(([k, label]) => {
            const on = sort === k;
            return (
              <button
                key={k}
                type="button"
                aria-pressed={on}
                onClick={() => setSort(k)}
                className={`press h-7 rounded-full px-2.5 text-[11px] font-bold ${
                  on ? "seg-pill-active" : "seg-pill"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 동별 */}
      <ul className="space-y-1">
        {rows.map((d) => {
          const share = (d.population / TOTAL_POPULATION) * 100;
          const on = activeDong === d.name;
          const isHome = homeDong === d.name;
          return (
            <li key={d.name} className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onSelectDong(d)}
                aria-pressed={on}
                className={`min-w-0 flex-1 rounded-[var(--radius)] border px-2 py-1.5 text-left transition ${
                  on
                    ? "border-[var(--brand)]/50 bg-[var(--brand-soft)]/50"
                    : "border-transparent hover:bg-[var(--surface-2)]/70"
                }`}
                title={`${d.name} 경계 보기 · 법정동: ${d.legalDongs.join(", ")}`}
              >
                <div className="flex items-baseline gap-1.5">
                  <span className="shrink-0 whitespace-nowrap text-[13.5px] font-extrabold">
                    {d.name}
                  </span>
                  {isHome && (
                    <span className="shrink-0 whitespace-nowrap rounded-full bg-[var(--brand-soft)] px-1.5 py-0.5 text-[10px] font-extrabold text-[var(--brand)]">
                      내 동네
                    </span>
                  )}
                  <span className="tnum min-w-0 truncate text-[11px] text-[var(--text-muted)]">
                    {d.area}km² · {fmt(density(d.population, d.area))}/km²
                  </span>
                  <span className="tnum ml-auto shrink-0 text-[13px] font-extrabold">
                    {fmt(d.population)}
                  </span>
                  <span className="tnum w-9 shrink-0 text-right text-[11px] text-[var(--text-muted)]">
                    {share.toFixed(1)}%
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[var(--surface-2)]">
                  <div
                    className="h-full rounded-full transition-[width] duration-500"
                    style={{
                      width: `${(metricOf(d) / max) * 100}%`,
                      background: "var(--brand)",
                    }}
                  />
                </div>
              </button>
              {onToggleHomeDong && (
                <button
                  type="button"
                  onClick={() => onToggleHomeDong(d.name)}
                  aria-pressed={isHome}
                  aria-label={isHome ? `${d.name} 우리 동네 해제` : `${d.name}을 우리 동네로 지정`}
                  title={isHome ? "우리 동네 해제" : "우리 동네로 지정 (접속 시 바로 열림)"}
                  className={`press grid h-9 w-9 shrink-0 place-items-center rounded-[var(--radius)] transition ${
                    isHome
                      ? "seg-pill-active"
                      : "text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
                  }`}
                >
                  <Icon name="home" size={14.5} strokeWidth={2} />
                </button>
              )}
            </li>
          );
        })}
      </ul>

      <p className="mt-2.5 border-t border-[var(--border)] pt-2 text-[11.5px] leading-relaxed text-[var(--text-muted)]">
        동별 인구: 행정안전부 주민등록인구통계 {POPULATION_AS_OF} 기준 · 세대수:{" "}
        {HOUSEHOLDS.source} {HOUSEHOLDS.asOf} 기준 · 면적: 위키백과
      </p>
    </Section>
  );
}
