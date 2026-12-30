"use client";

import Icon from "@/components/Icon";
import { Section, Skeleton, Empty, LiveDot, Unavailable } from "@/components/ui";
import type { ApiEnvelope, LibrariesPayload, LibraryItem } from "@/lib/types";

const num = (n: number) => n.toLocaleString("ko-KR");

export default function LibrariesPanel({
  res,
  isLoading,
  error,
  onSelect,
}: {
  res?: ApiEnvelope<LibrariesPayload>;
  isLoading: boolean;
  error?: unknown;
  onSelect: (lib: LibraryItem) => void;
}) {
  const libraries = res?.data.libraries ?? [];

  return (
    <Section
      title="의왕시 공공도서관"
      right={<LiveDot live={!!res?.ok && libraries.length > 0} />}
    >
      {isLoading && !res ? (
        <Skeleton rows={3} />
      ) : !res?.ok ? (
        <Unavailable reason={res?.notice} error={error} />
      ) : libraries.length === 0 ? (
        <Empty>표시할 도서관 정보가 없습니다.</Empty>
      ) : (
        <>
          <ul className="divide-y divide-[var(--border)]">
            {libraries.map((lib) => {
              const clickable = lib.lat != null && lib.lng != null;
              return (
                <li key={lib.id} className="py-2.5 first:pt-0 last:pb-0">
                  <button
                    type="button"
                    disabled={!clickable}
                    onClick={() => clickable && onSelect(lib)}
                    className="w-full text-left transition hover:text-[var(--brand)] disabled:cursor-default"
                  >
                    <div className="flex items-center gap-1.5">
                      <Icon
                        name="book"
                        size={14.5}
                        strokeWidth={2}
                        className="shrink-0 text-[var(--brand)]"
                      />
                      <span className="min-w-0 flex-1 truncate text-[14px] font-bold">
                        {lib.name}
                      </span>
                      {lib.seats != null && (
                        <span className="tnum shrink-0 rounded-full bg-[var(--surface-2)] px-2 py-0.5 text-[11px] font-bold text-[var(--text-muted)]">
                          좌석 {num(lib.seats)}
                        </span>
                      )}
                    </div>
                    {(lib.weekdayHours || lib.closedDays) && (
                      <p className="mt-1 pl-5 text-[12px] text-[var(--text-muted)]">
                        {lib.weekdayHours && <span className="tnum">평일 {lib.weekdayHours}</span>}
                        {lib.weekendHours && (
                          <span className="tnum"> · 주말 {lib.weekendHours}</span>
                        )}
                        {lib.closedDays && (
                          <span className="text-[var(--warn)]"> · 휴관 {lib.closedDays}</span>
                        )}
                      </p>
                    )}
                    {lib.address && (
                      <p className="mt-0.5 truncate pl-5 text-[11.5px] text-[var(--text-faint)]">
                        {lib.address}
                      </p>
                    )}
                  </button>

                  {(lib.phone || lib.homepage) && (
                    <div className="mt-1.5 flex flex-wrap gap-1.5 pl-5">
                      {lib.phone && (
                        <a
                          href={`tel:${lib.phone}`}
                          className="seg-pill press inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11.5px] font-bold text-[var(--text)]"
                        >
                          <Icon name="phone" size={12} strokeWidth={2} />
                          <span className="tnum">{lib.phone}</span>
                        </a>
                      )}
                      {lib.homepage && (
                        <a
                          href={lib.homepage}
                          target="_blank"
                          rel="noreferrer noopener"
                          className="seg-pill press inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11.5px] font-bold text-[var(--text)]"
                        >
                          <span>누리집</span>
                          <Icon name="externalLink" size={11} strokeWidth={2} />
                        </a>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="mt-2.5 text-[11.5px] text-[var(--text-faint)]">
            <a
              href="https://www.uwlib.or.kr"
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex items-center gap-1 underline underline-offset-2"
            >
              <span>의왕시도서관 통합 누리집(uwlib.or.kr)</span>
              <Icon name="externalLink" size={11} />
            </a>
          </p>
        </>
      )}
    </Section>
  );
}
