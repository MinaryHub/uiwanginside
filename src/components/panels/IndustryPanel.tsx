"use client";

import { useMemo } from "react";
import Icon from "@/components/Icon";
import { Section, Skeleton, LiveDot, Unavailable } from "@/components/ui";
import {
  FACTORY_SUMMARY,
  INDUSTRY_GROUP_MAP,
  industryGroup,
  summarizeFactories,
  type Tally,
} from "@/lib/factories";
import type { ApiEnvelope, FactoriesPayload, FactoryItem } from "@/lib/types";

const num = (n: number) => n.toLocaleString("ko-KR");

function Bar({
  t,
  max,
  color,
  active,
  onClick,
}: {
  t: Tally;
  max: number;
  color: string;
  active?: boolean;
  onClick?: () => void;
}) {
  const body = (
    <>
      <span className="flex w-[8.25rem] shrink-0 items-center gap-2 truncate text-left text-[13px] font-bold">
        <span
          aria-hidden
          className="h-2 w-2 shrink-0 rounded-full"
          style={{ background: color }}
        />
        <span className="truncate">{t.label}</span>
      </span>
      <span className="relative h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-[var(--surface-2)]">
        <span
          className="absolute inset-y-0 left-0 rounded-full"
          style={{ width: `${Math.max(5, (t.count / max) * 100)}%`, background: color }}
        />
      </span>
      <span className="tnum w-11 shrink-0 text-right text-[12.5px] font-extrabold">
        {num(t.count)}
      </span>
    </>
  );
  return (
    <li>
      {onClick ? (
        <button
          type="button"
          onClick={onClick}
          aria-pressed={active}
          className={`flex min-h-[36px] w-full items-center gap-2 rounded-[var(--radius)] px-1.5 py-1 transition ${
            active ? "bg-[var(--brand-soft)]/70" : "hover:bg-[var(--surface-2)]/70"
          }`}
        >
          {body}
        </button>
      ) : (
        <div className="flex items-center gap-2 px-1.5 py-1">{body}</div>
      )}
    </li>
  );
}

export default function IndustryPanel({
  res,
  isLoading,
  error,
  onSelectDong,
  activeDong,
  activeGroup,
  onSelectGroup,
  onFocusFactory,
}: {
  res?: ApiEnvelope<FactoriesPayload>;
  isLoading?: boolean;
  error?: unknown;
  onSelectDong: (d: { name: string }) => void;
  activeDong: string | null;
  activeGroup?: string | null;
  onSelectGroup?: (groupId: string | null) => void;
  onFocusFactory?: (f: FactoryItem) => void;
}) {
  const s = useMemo(() => {
    if (res?.ok && res.data.factories.length > 0) {
      return summarizeFactories(res.data.factories, res.data.asOf);
    }
    return FACTORY_SUMMARY;
  }, [res]);

  const mappedCount = useMemo(
    () => (res?.data.factories ?? []).filter((f) => f.lat != null && f.lng != null).length,
    [res],
  );

  if (isLoading && s.total === 0) {
    return (
      <Section title="제조업 분포">
        <Skeleton rows={4} />
      </Section>
    );
  }

  if (s.total === 0) {
    return (
      <Section title="제조업 분포">
        {res?.ok === false || error ? (
          <Unavailable reason={res?.notice} error={error} />
        ) : (
          <div className="rounded-[var(--radius-lg)] border border-dashed border-[var(--border)] p-4 text-center">
            <span
              aria-hidden
              className="mx-auto grid h-10 w-10 place-items-center rounded-xl bg-[var(--surface-2)] text-[var(--brand)]"
            >
              <Icon name="factory" size={20} />
            </span>
            <p className="mt-2 text-[14px] font-extrabold">공장 자료를 준비하고 있습니다</p>
            <p className="mt-1 text-[12px] leading-relaxed text-[var(--text-muted)]">
              경기도 의왕시 공장 현황(공공데이터포털 API)을 연동하면 동별·업종별 분포가 표시됩니다.
            </p>
          </div>
        )}
      </Section>
    );
  }

  const top = s.byGroup.slice(0, 7);
  const rest = s.byGroup.slice(7);
  const restTally: Tally | null = rest.length
    ? {
        key: "rest",
        label: `그 밖 ${rest.length}종`,
        count: rest.reduce((n, t) => n + t.count, 0),
        employees: rest.reduce((n, t) => n + t.employees, 0),
      }
    : null;
  const groupMax = Math.max(1, ...s.byGroup.map((t) => t.count));
  const dongMax = Math.max(1, ...s.byDong.map((t) => t.count));
  const lead = s.byGroup[0] ? INDUSTRY_GROUP_MAP[s.byGroup[0].key] : null;
  const isLive = res?.ok && res.data.source === "odcloud";

  return (
    <Section
      title="제조업 분포"
      right={
        <span className="flex items-center gap-2">
          {isLive && <LiveDot live />}
          {s.asOf && (
            <span className="text-[11.5px] text-[var(--text-muted)]">{s.asOf} 기준</span>
          )}
        </span>
      }
    >
      {/* 라이트·다크 겸용 단일 헤어라인 요약 스트립 */}
      <div className="grid grid-cols-2 divide-x divide-[var(--border)] rounded-[var(--radius)] bg-[var(--surface-2)]/70 py-2.5 text-center">
        <div className="px-3">
          <p className="text-[11px] font-semibold text-[var(--text-muted)]">등록 공장</p>
          <p className="tnum mt-0.5 text-[22px] font-extrabold leading-tight tracking-tight text-[var(--text)]">
            {num(s.total)}
            <span className="ml-0.5 text-[12px] font-semibold text-[var(--text-muted)]">곳</span>
          </p>
        </div>
        <div className="px-3">
          <p className="text-[11px] font-semibold text-[var(--text-muted)]">종사자 수</p>
          <p className="tnum mt-0.5 text-[22px] font-extrabold leading-tight tracking-tight text-[var(--text)]">
            {num(s.employees)}
            <span className="ml-0.5 text-[12px] font-semibold text-[var(--text-muted)]">명</span>
          </p>
        </div>
      </div>

      {lead && (
        <p className="mt-2.5 text-[13px] font-bold">
          의왕에서 비중이 가장 높은 업종은{" "}
          <span className="text-[var(--brand)]">{lead.label}</span>입니다
        </p>
      )}

      <div className="mb-1.5 mt-4 flex items-center gap-2">
        <h3 className="text-[13px] font-extrabold">
          업종별 분포
          {onSelectGroup && mappedCount > 0 && (
            <span className="font-medium text-[var(--text-muted)]"> · 누르면 지도 필터</span>
          )}
        </h3>
        {activeGroup && onSelectGroup && (
          <button
            type="button"
            onClick={() => onSelectGroup(null)}
            className="ml-auto text-[11.5px] font-bold text-[var(--brand)] underline underline-offset-2"
          >
            필터 해제
          </button>
        )}
      </div>
      <ul>
        {top.map((t) => {
          const g = INDUSTRY_GROUP_MAP[t.key];
          return (
            <Bar
              key={t.key}
              t={t}
              max={groupMax}
              color={g.color}
              active={activeGroup === t.key}
              onClick={
                onSelectGroup && mappedCount > 0
                  ? () => onSelectGroup(activeGroup === t.key ? null : t.key)
                  : undefined
              }
            />
          );
        })}
        {restTally && <Bar t={restTally} max={groupMax} color="var(--text-faint)" />}
      </ul>

      {s.byDong.length > 0 && (
        <>
          <h3 className="mb-1.5 mt-4 text-[13px] font-extrabold">
            행정동별 분포{" "}
            <span className="font-medium text-[var(--text-muted)]">· 누르면 해당 동 이동</span>
          </h3>
          <ul>
            {s.byDong.map((t) => (
              <Bar
                key={t.key}
                t={t}
                max={dongMax}
                color="var(--brand)"
                active={activeDong === t.key}
                onClick={() => onSelectDong({ name: t.key })}
              />
            ))}
          </ul>
        </>
      )}

      {s.largest.length > 0 && (
        <>
          <h3 className="mb-1 mt-4 text-[13px] font-extrabold">주요 제조 사업장</h3>
          <ol className="divide-y divide-[var(--border)]">
            {s.largest.map((f, i) => {
              const g = industryGroup(f.industry);
              const canFocus = !!onFocusFactory && f.lat != null && f.lng != null;
              const inner = (
                <>
                  <span className="tnum w-5 shrink-0 text-center text-[12px] font-extrabold text-[var(--text-muted)]">
                    {i + 1}
                  </span>
                  <span className="min-w-0 flex-1 text-left">
                    <span className="block truncate text-[13.5px] font-bold">{f.name}</span>
                    <span className="block truncate text-[11.5px] text-[var(--text-muted)]">
                      {g.label}
                      {f.dong ? ` · ${f.dong}` : ""}
                    </span>
                  </span>
                  <span className="tnum shrink-0 text-[13px] font-extrabold">
                    {num(f.employees ?? 0)}명
                  </span>
                </>
              );
              return (
                <li key={`${f.name}-${i}`}>
                  {canFocus ? (
                    <button
                      type="button"
                      onClick={() => onFocusFactory(f)}
                      className="flex min-h-[42px] w-full items-center gap-2 rounded-[var(--radius)] px-1 py-2 transition hover:bg-[var(--surface-2)]/70"
                      title="지도에서 공장 위치 보기"
                    >
                      {inner}
                    </button>
                  ) : (
                    <div className="flex items-center gap-2 px-1 py-2">{inner}</div>
                  )}
                </li>
              );
            })}
          </ol>
        </>
      )}

      <p className="mt-3 text-[11.5px] leading-relaxed text-[var(--text-faint)]">
        경기도 의왕시 공장 현황(공공데이터포털 Open API). 건축면적 500㎡ 이상 등록 의무 사업장
        기준입니다.
      </p>
    </Section>
  );
}
