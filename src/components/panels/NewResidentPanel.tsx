"use client";

import Icon from "@/components/Icon";
import { Section } from "@/components/ui";
import {
  UIWANG_CHILDCARE_BASELINE,
  UIWANG_KIOSKS,
  type ChildcareItem,
  type CivilKioskItem,
} from "@/lib/uiwang-civic-plus";

const NIGHT_KIOSKS = UIWANG_KIOSKS.filter((k) => k.open24h || k.id === "kiosk:uiwang-stn");
const TOY_LIBRARIES = UIWANG_CHILDCARE_BASELINE.filter((c) => c.kind === "toy-library");

/**
 * 의왕시 신규 전입자·신입 시민을 위한 에디토리얼 정착 가이드 패널.
 */
export default function NewResidentPanel({
  onShowKiosks,
  onFocusKiosk,
  onShowChildcare,
  onFocusChildcare,
  onShowParkingEv,
  onShowCurrency,
  onOpenWaste,
}: {
  onShowKiosks: () => void;
  onFocusKiosk: (k: CivilKioskItem) => void;
  onShowChildcare: () => void;
  onFocusChildcare: (c: ChildcareItem) => void;
  onShowParkingEv: () => void;
  onShowCurrency: () => void;
  onOpenWaste: () => void;
}) {
  return (
    <Section
      title="전입 · 생활 정착 가이드"
      right={
        <span className="rounded-full bg-[var(--brand-soft)] px-2 py-0.5 text-[11px] font-extrabold text-[var(--brand)]">
          신입 시민 필수
        </span>
      }
    >
      <div className="divide-y divide-[var(--border)]">
        {/* 1. 전입신고 & 24시·심야 무인민원발급기 */}
        <div className="pb-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span
                aria-hidden
                className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-[var(--brand-soft)] text-[var(--brand)]"
              >
                <Icon name="printer" size={14.5} strokeWidth={2} />
              </span>
              <h3 className="truncate text-[14px] font-extrabold">
                전입신고 · 무인민원발급기
              </h3>
            </div>
            <button
              type="button"
              onClick={onShowKiosks}
              className="brand-fill press shrink-0 rounded-full border px-2.5 py-1 text-[11.5px] font-extrabold"
            >
              18곳 지도
            </button>
          </div>
          <p className="mt-1.5 text-[12.5px] leading-relaxed text-[var(--text-muted)]">
            이사 후 <strong className="text-[var(--text)]">14일 이내</strong> 정부24 또는 관할 동
            주민센터에서 전입신고·확정일자를 신청하세요. 야간·주말 등·초본/가족관계증명서는 아래
            심야·24시 발급기를 이용할 수 있습니다.
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {NIGHT_KIOSKS.map((k) => (
              <button
                key={k.id}
                type="button"
                onClick={() => onFocusKiosk(k)}
                className="seg-pill press inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-bold text-[var(--text)]"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--brand)]" aria-hidden />
                <span>{k.name.replace(/ 무인민원발급기.*$/, "")}</span>
                <span className="tnum text-[10.5px] font-extrabold text-[var(--brand)]">
                  {k.open24h ? "24시" : "05~24시"}
                </span>
              </button>
            ))}
            <a
              href="https://www.gov.kr/portal/service/serviceInfo/PTR000050545"
              target="_blank"
              rel="noreferrer noopener"
              className="seg-pill press inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-bold"
            >
              <span>정부24 전입신고</span>
              <Icon name="externalLink" size={11} />
            </a>
          </div>
        </div>

        {/* 2. 육아·장난감도서관 5곳·돌봄 */}
        <div className="py-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span
                aria-hidden
                className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-pink-500/12 text-pink-600 dark:text-pink-400"
              >
                <Icon name="baby" size={14.5} strokeWidth={2} />
              </span>
              <h3 className="truncate text-[14px] font-extrabold">
                장난감도서관 · 어린이집 · 유치원
              </h3>
            </div>
            <button
              type="button"
              onClick={onShowChildcare}
              className="press shrink-0 rounded-full bg-pink-500/12 px-2.5 py-1 text-[11.5px] font-extrabold text-pink-700 hover:bg-pink-500/20 dark:text-pink-300"
            >
              보육 지도
            </button>
          </div>
          <p className="mt-1.5 text-[12.5px] leading-relaxed text-[var(--text-muted)]">
            내손·오전·부곡·청계 4개 권역 시립 장난감도서관(5곳)과 육아종합지원센터에서
            장난감·도서를 대여할 수 있습니다.
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {TOY_LIBRARIES.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => onFocusChildcare(c)}
                className="seg-pill press inline-flex items-center rounded-full px-2.5 py-1 text-[11.5px] font-bold text-[var(--text)]"
              >
                <span>{c.name.replace(/^의왕시\s*/, "")}</span>
              </button>
            ))}
          </div>
        </div>

        {/* 3. 지역화폐 · 공영주차/전기차 · 쓰레기/대형폐기물 가로 행 리스트 (좁은 사이드바에서도 단어 줄바꿈 제로) */}
        <div className="space-y-1.5 pt-3.5">
          <button
            type="button"
            onClick={onShowCurrency}
            className="press flex w-full items-center gap-2.5 rounded-[var(--radius)] bg-[var(--surface-2)]/70 px-3 py-2 text-left transition hover:bg-[var(--surface-2)]"
          >
            <Icon name="creditCard" size={15} className="shrink-0 text-[var(--brand)]" />
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-extrabold text-[var(--text)]">
                의왕사랑상품권
              </span>
              <span className="block truncate text-[11.5px] text-[var(--text-muted)]">
                인센티브 카드 발급 · 가맹점 지도 보기
              </span>
            </span>
            <Icon name="chevronRight" size={14} className="shrink-0 text-[var(--text-muted)]" />
          </button>

          <button
            type="button"
            onClick={onShowParkingEv}
            className="press flex w-full items-center gap-2.5 rounded-[var(--radius)] bg-[var(--surface-2)]/70 px-3 py-2 text-left transition hover:bg-[var(--surface-2)]"
          >
            <Icon name="parking" size={15} className="shrink-0 text-[var(--brand)]" />
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-extrabold text-[var(--text)]">
                공영주차장 · 전기차 충전
              </span>
              <span className="block truncate text-[11.5px] text-[var(--text-muted)]">
                공영 54곳 요금·무료 여부 및 실시간 충전기
              </span>
            </span>
            <Icon name="chevronRight" size={14} className="shrink-0 text-[var(--text-muted)]" />
          </button>

          <button
            type="button"
            onClick={onOpenWaste}
            className="press flex w-full items-center gap-2.5 rounded-[var(--radius)] bg-[var(--surface-2)]/70 px-3 py-2 text-left transition hover:bg-[var(--surface-2)]"
          >
            <Icon name="recycle" size={15} className="shrink-0 text-[var(--ok)]" />
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-extrabold text-[var(--text)]">
                생활쓰레기 · 대형폐기물
              </span>
              <span className="block truncate text-[11.5px] text-[var(--text-muted)]">
                배출 가능 시간 · 이사 대형폐기물 온라인 신고
              </span>
            </span>
            <Icon name="chevronRight" size={14} className="shrink-0 text-[var(--text-muted)]" />
          </button>
        </div>
      </div>
    </Section>
  );
}
