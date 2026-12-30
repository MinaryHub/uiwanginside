"use client";

import { useState, useSyncExternalStore } from "react";
import Icon from "@/components/Icon";
import { Section } from "@/components/ui";
import {
  WASTE_KINDS,
  DISCHARGE_WINDOW,
  COLLECTION_TIME,
  WASTE_CONTACT,
  HAS_DONG_SCHEDULE,
} from "@/lib/waste";

const noopSubscribe = () => () => {};

function isKstSummer() {
  const kstMonth = new Date(Date.now() + 9 * 3600_000).getUTCMonth() + 1;
  return kstMonth >= 6 && kstMonth <= 8;
}

export default function WastePanel() {
  const [open, setOpen] = useState<string | null>(null);
  const summer = useSyncExternalStore(noopSubscribe, isKstSummer, () => false);

  return (
    <Section title="쓰레기 배출">
      <div className="mb-3 rounded-[var(--radius)] border border-[var(--brand)]/20 bg-[var(--brand-soft)]/70 px-3.5 py-2.5">
        <div className="text-[11px] font-bold text-[var(--text-muted)]">배출 가능 시간</div>
        <div className="mt-0.5 text-[14.5px] font-extrabold text-[var(--brand)]">
          {DISCHARGE_WINDOW.label}
        </div>
        <div className="mt-0.5 text-[12px] text-[var(--text-muted)]">
          수거 {summer ? COLLECTION_TIME.summer : COLLECTION_TIME.normal}
          {summer && " (하절기)"}
        </div>
      </div>

      <ul className="divide-y divide-[var(--border)]">
        {WASTE_KINDS.map((k) => {
          const isOpen = open === k.id;
          return (
            <li key={k.id}>
              <button
                type="button"
                onClick={() => setOpen(isOpen ? null : k.id)}
                className="w-full py-2.5 text-left transition hover:opacity-85"
                aria-expanded={isOpen}
              >
                <div className="flex items-center gap-2.5">
                  <span
                    aria-hidden
                    className="grid h-6 w-6 shrink-0 place-items-center rounded-md"
                    style={{ background: `${k.color}1f`, color: k.color }}
                  >
                    <Icon name="recycle" size={13.5} strokeWidth={2} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[13.5px] font-bold">{k.label}</div>
                    <div className="truncate text-[12px] text-[var(--text-muted)]">
                      {k.container}
                    </div>
                  </div>
                  <Icon
                    name={isOpen ? "chevronUp" : "chevronDown"}
                    size={14}
                    strokeWidth={2}
                    className="shrink-0 text-[var(--text-muted)]"
                  />
                </div>
                {isOpen && (
                  <ul className="mt-2 space-y-1 border-t border-[var(--border)]/70 pl-8 pt-2">
                    {k.notes.map((n) => (
                      <li key={n} className="text-[12px] leading-snug text-[var(--text-muted)]">
                        · {n}
                      </li>
                    ))}
                  </ul>
                )}
              </button>
            </li>
          );
        })}
      </ul>

      <div className="mt-3 flex gap-1.5">
        <a
          href={WASTE_CONTACT.bulkyUrl}
          target="_blank"
          rel="noreferrer noopener"
          className="brand-fill press flex h-10 flex-1 items-center justify-center gap-1 rounded-[var(--radius-full)] border px-3 text-[12.5px] font-extrabold"
        >
          <span>대형폐기물 신청</span>
          <Icon name="externalLink" size={12.5} strokeWidth={2} />
        </a>
        <a
          href={`tel:${WASTE_CONTACT.phone}`}
          className="seg-pill press flex h-10 items-center justify-center gap-1.5 rounded-[var(--radius-full)] px-3.5 text-[12.5px] font-extrabold text-[var(--text)]"
        >
          <Icon name="phone" size={13} strokeWidth={2} />
          <span className="tnum">{WASTE_CONTACT.phone}</span>
        </a>
      </div>

      {!HAS_DONG_SCHEDULE && (
        <p className="mt-2.5 rounded-[var(--radius)] bg-[var(--warn-soft)] px-3 py-2 text-[12px] leading-snug text-[var(--warn)]">
          동별 수거 요일은 의왕시가 공개하지 않아 표시할 수 없습니다. 우리 동 요일은{" "}
          {WASTE_CONTACT.dept}({WASTE_CONTACT.phone}) 또는 관리사무소에 확인하세요.
        </p>
      )}

      <p className="mt-2 text-[11.5px] text-[var(--text-muted)]">
        출처:{" "}
        <a
          href={WASTE_CONTACT.guideUrl}
          target="_blank"
          rel="noreferrer noopener"
          className="underline underline-offset-2"
        >
          의왕시청 생활쓰레기 안내
        </a>
      </p>
    </Section>
  );
}
