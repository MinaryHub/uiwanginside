"use client";

import { useMemo, useState } from "react";
import Icon, { type IconName } from "@/components/Icon";
import { Section, Skeleton, Empty, LiveDot, Notice, Unavailable } from "@/components/ui";
import type { MedicalPayload, ApiEnvelope, MedicalPlace } from "@/lib/types";

type Filter = "open" | "night" | "holiday" | "pediatric" | "hospital" | "pharmacy" | "all";

const FILTERS: { id: Filter; label: string; icon?: IconName }[] = [
  { id: "open", label: "지금 진료중" },
  { id: "night", label: "야간(20시+)", icon: "moon" },
  { id: "holiday", label: "일·공휴일", icon: "calendar" },
  { id: "pediatric", label: "소아·아동", icon: "baby" },
  { id: "hospital", label: "병·의원" },
  { id: "pharmacy", label: "약국" },
  { id: "all", label: "전체" },
];

function closeToNum(hhmm?: string): number {
  if (!hhmm) return 0;
  const n = Number(hhmm.replace(":", ""));
  return Number.isFinite(n) ? n : 0;
}

export function isNightMedical(p: MedicalPlace): boolean {
  const todayC = closeToNum(p.todayClose);
  const todayS = closeToNum(p.todayStart);
  if (todayC >= 2000 || (todayS > 0 && todayC > 0 && todayC < todayS)) return true;
  if (!p.weeklyHours) return false;
  return Object.values(p.weeklyHours).some((h) => {
    const c = closeToNum(h.close);
    const s = closeToNum(h.start);
    return c >= 2000 || (s > 0 && c > 0 && c < s);
  });
}

export function isHolidayMedical(p: MedicalPlace): boolean {
  return Boolean(p.weeklyHours?.[7] || p.weeklyHours?.[8]);
}

export function isPediatricMedical(p: MedicalPlace): boolean {
  return /소아|아동|어린이|청소년/.test(`${p.name} ${p.category} ${p.subjects ?? ""}`);
}

function openRank(v: boolean | null): number {
  return v === true ? 0 : v === false ? 1 : 2;
}

function Row({ p, onSelect }: { p: MedicalPlace; onSelect: (p: MedicalPlace) => void }) {
  const sunHours = p.weeklyHours?.[7] ?? p.weeklyHours?.[8];
  const hours =
    p.todayStart && p.todayClose
      ? `${p.todayStart}~${p.todayClose}`
      : sunHours
        ? `휴일 ${sunHours.start}~${sunHours.close}`
        : "시간 정보 없음";
  const night = isNightMedical(p);
  const holiday = isHolidayMedical(p);
  const pediatric = isPediatricMedical(p);

  return (
    <li className="py-2">
      <div className="flex items-center gap-1.5">
        <span className="shrink-0 text-[11.5px] font-bold text-[var(--text-muted)]">
          {p.kind === "hospital" ? "병원" : "약국"}
        </span>
        <button
          type="button"
          onClick={() => onSelect(p)}
          disabled={p.lat == null || p.lng == null}
          className="min-w-0 flex-1 truncate text-left text-[14px] font-bold transition hover:text-[var(--brand)] disabled:cursor-default"
        >
          {p.name}
        </button>
        {night && (
          <span className="shrink-0 rounded-full bg-indigo-500/15 px-1.5 py-0.5 text-[10.5px] font-bold text-indigo-700 dark:text-indigo-300">
            야간
          </span>
        )}
        {holiday && (
          <span className="shrink-0 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10.5px] font-bold text-amber-700 dark:text-amber-300">
            휴일
          </span>
        )}
        {pediatric && (
          <span className="shrink-0 rounded-full bg-pink-500/15 px-1.5 py-0.5 text-[10.5px] font-bold text-pink-700 dark:text-pink-300">
            소아
          </span>
        )}
        {p.openNow === true && (
          <span className="shrink-0 rounded-full bg-[var(--ok-soft)] px-2 py-0.5 text-[10.5px] font-extrabold text-[var(--ok)]">
            진료중
          </span>
        )}
        {p.openNow === false && (
          <span className="shrink-0 rounded-full bg-[var(--surface-2)] px-2 py-0.5 text-[10.5px] font-bold text-[var(--text-muted)]">
            종료
          </span>
        )}
      </div>
      <div className="mt-0.5 flex items-center gap-1.5 pl-7">
        <span className="tnum text-[12px] text-[var(--text-muted)]">{hours}</span>
        {p.category && (
          <span className="truncate text-[12px] text-[var(--text-muted)]">· {p.category}</span>
        )}
        {p.phone && (
          <a
            href={`tel:${p.phone}`}
            aria-label={`${p.name} 전화 걸기 (${p.phone})`}
            title={p.phone}
            className="seg-pill press ml-auto inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[var(--text)]"
          >
            <Icon name="phone" size={13} strokeWidth={2} />
          </a>
        )}
      </div>
    </li>
  );
}

export default function MedicalPanel({
  res,
  isLoading,
  error,
  onSelect,
  onShowAedMap,
}: {
  res?: ApiEnvelope<MedicalPayload>;
  isLoading: boolean;
  error?: unknown;
  onSelect: (p: MedicalPlace) => void;
  onShowAedMap?: () => void;
}) {
  const [filter, setFilter] = useState<Filter>("open");
  const [keyword, setKeyword] = useState("");
  const [limit, setLimit] = useState(40);
  const d = res?.data;
  const places = useMemo(() => d?.places ?? [], [d]);

  const shown = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    const list = places.filter((p) => {
      if (filter === "open" && p.openNow !== true) return false;
      if (filter === "night" && !isNightMedical(p)) return false;
      if (filter === "holiday" && !isHolidayMedical(p)) return false;
      if (filter === "pediatric" && !isPediatricMedical(p)) return false;
      if ((filter === "hospital" || filter === "pharmacy") && p.kind !== filter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        (p.subjects ?? "").toLowerCase().includes(q) ||
        p.address.toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      const diff = openRank(a.openNow) - openRank(b.openNow);
      if (diff !== 0) return diff;
      return a.name.localeCompare(b.name, "ko");
    });
  }, [places, filter, keyword]);

  const openCount = useMemo(() => places.filter((p) => p.openNow === true).length, [places]);
  const nightCount = useMemo(() => places.filter(isNightMedical).length, [places]);
  const holidayCount = useMemo(() => places.filter(isHolidayMedical).length, [places]);
  const visible = shown.slice(0, limit);
  const more = shown.length - visible.length;

  return (
    <Section
      title="병원·약국 · 심야·휴일 진료"
      right={<LiveDot live={d?.source === "nmc" && !!res?.ok} />}
    >
      {onShowAedMap && (
        <button
          type="button"
          onClick={onShowAedMap}
          className="press mb-3 flex w-full items-center justify-between rounded-[var(--radius)] border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-left text-[12.5px] font-bold text-[var(--text)] transition hover:bg-rose-500/16"
        >
          <span className="inline-flex items-center gap-1.5">
            <Icon name="heart" size={14} strokeWidth={2} className="shrink-0 text-[var(--danger)]" />
            <span>자동심장충격기(AED) 위치 지도에 표시</span>
          </span>
          <span className="inline-flex shrink-0 items-center gap-0.5 text-[11.5px] font-extrabold text-[var(--danger)]">
            <span>지도</span>
            <Icon name="chevronRight" size={12} strokeWidth={2.2} />
          </span>
        </button>
      )}

      {isLoading && !d ? (
        <Skeleton rows={4} />
      ) : !res?.ok ? (
        <Unavailable reason={res?.notice} error={error} />
      ) : (
        <>
          {res.notice && <Notice>{res.notice}</Notice>}

          <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] font-bold">
            <span>
              지금 <span className="tnum text-[var(--brand)]">{openCount}</span>곳 진료중
            </span>
            <span className="text-[var(--text-muted)]">
              야간 <strong className="tnum text-[var(--text)]">{nightCount}</strong> · 휴일{" "}
              <strong className="tnum text-[var(--text)]">{holidayCount}</strong>곳
            </span>
          </div>

          <div className="no-scrollbar mb-2.5 flex gap-1 overflow-x-auto pb-0.5">
            {FILTERS.map((f) => {
              const on = filter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    setFilter(f.id);
                    setLimit(40);
                  }}
                  className={`press inline-flex h-8 shrink-0 items-center gap-1 rounded-[var(--radius-full)] px-2.5 text-[12px] font-bold ${
                    on ? "seg-pill-active" : "seg-pill"
                  }`}
                >
                  {f.icon && <Icon name={f.icon} size={12} strokeWidth={2} />}
                  <span>{f.label}</span>
                </button>
              );
            })}
          </div>

          <input
            value={keyword}
            type="search"
            inputMode="search"
            enterKeyHint="search"
            aria-label="병원·약국 이름 또는 진료과목 검색"
            onChange={(e) => {
              setKeyword(e.target.value);
              setLimit(40);
            }}
            placeholder="병원·약국 이름, 진료과목(소아·내과·이비인후과) 검색"
            className="mb-2 min-h-[40px] w-full rounded-[var(--radius-full)] border border-[var(--border)] bg-[var(--surface-2)]/80 px-3.5 text-[15px] outline-none transition focus:border-[var(--brand)] focus:bg-[var(--surface)] sm:text-[13px]"
          />

          {visible.length === 0 ? (
            <Empty>
              {filter === "open" && !keyword.trim()
                ? "지금 진료 중인 곳이 없습니다. '야간'이나 '일·공휴일', '전체' 탭으로 확인해 보세요."
                : "조건에 맞는 병원·약국이 없습니다."}
            </Empty>
          ) : (
            <>
              <ul className="thin-scroll max-h-[300px] divide-y divide-[var(--border)]/70 overflow-y-auto">
                {visible.map((p) => (
                  <Row key={p.id} p={p} onSelect={onSelect} />
                ))}
              </ul>
              {more > 0 && (
                <button
                  type="button"
                  onClick={() => setLimit((n) => n + 40)}
                  className="seg-pill press mt-2 min-h-[38px] w-full rounded-[var(--radius)] text-[12px] font-bold text-[var(--text)]"
                >
                  {more}곳 더 보기
                </button>
              )}
            </>
          )}

          <p className="mt-2.5 text-[11.5px] leading-relaxed text-[var(--text-muted)]">
            국립중앙의료원 제공 진료시간 기준입니다. 실제 운영은 다를 수 있으니 방문 전 전화로
            확인하세요. 응급 상황은 <strong>119</strong>.
          </p>
        </>
      )}
    </Section>
  );
}
