"use client";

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
 * 의왕시 신규 전입자·신입 시민을 위한 원클릭 정착 가이드 패널.
 *
 * 단순 안내문에 그치지 않고, 버튼 한 번으로 지도에 무인민원발급기 18곳·
 * 장난감도서관/보육시설·공영주차장/충전소·의왕사랑상품권 가맹점을 바로 띄워 준다.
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
      title="의왕 전입 · 생활 정착 가이드"
      right={
        <span className="rounded-full bg-[var(--brand-soft)] px-2 py-0.5 text-[11px] font-extrabold text-[var(--brand)]">
          신입 시민 필수
        </span>
      }
    >
      <div className="space-y-2.5">
        {/* 1. 전입신고 & 24시·심야 무인민원발급기 */}
        <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-2)]/70 p-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[length:var(--text-sm)] font-extrabold">
              🖨️ 전입신고 · 무인민원발급기 (18곳)
            </h3>
            <button
              type="button"
              onClick={onShowKiosks}
              className="brand-fill press shrink-0 rounded-full border px-2.5 py-1 text-[11.5px] font-extrabold"
            >
              18곳 지도 보기
            </button>
          </div>
          <p className="mt-1 text-[length:var(--text-2xs)] leading-relaxed text-[var(--text-muted)]">
            이사 후 <strong>14일 이내</strong> 정부24 또는 관할 동 주민센터에서 전입신고·확정일자를
            신청하세요. 야간·주말 등·초본/가족관계증명서는 아래 심야·24시 발급기를 이용할 수 있습니다.
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {NIGHT_KIOSKS.map((k) => (
              <button
                key={k.id}
                type="button"
                onClick={() => onFocusKiosk(k)}
                className="press inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[11.5px] font-bold text-[var(--text)] hover:border-[var(--brand)]"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" aria-hidden />
                <span>{k.name.replace(/ 무인민원발급기.*$/, "")}</span>
                <span className="text-[10.5px] text-[var(--brand)]">
                  {k.open24h ? "24시" : "05~24시"}
                </span>
              </button>
            ))}
            <a
              href="https://www.gov.kr/portal/service/serviceInfo/PTR000050545"
              target="_blank"
              rel="noreferrer noopener"
              className="press inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[11.5px] font-bold text-[var(--text-muted)] hover:text-[var(--text)]"
            >
              정부24 온라인 전입신고 ↗
            </a>
          </div>
        </div>

        {/* 2. 육아·장난감도서관 5곳·돌봄 */}
        <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-2)]/70 p-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[length:var(--text-sm)] font-extrabold">
              👶 장난감도서관(5곳) · 어린이집 · 유치원
            </h3>
            <button
              type="button"
              onClick={onShowChildcare}
              className="press shrink-0 rounded-full border border-pink-500/40 bg-pink-500/12 px-2.5 py-1 text-[11.5px] font-extrabold text-pink-700 hover:bg-pink-500/20 dark:text-pink-300"
            >
              보육 지도 보기
            </button>
          </div>
          <p className="mt-1 text-[length:var(--text-2xs)] leading-relaxed text-[var(--text-muted)]">
            의왕시는 내손·오전·부곡·청계 4개 권역 모두 시립 장난감도서관과 육아종합지원센터를 운영해
            장난감·도서를 함께 대여할 수 있습니다.
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {TOY_LIBRARIES.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => onFocusChildcare(c)}
                className="press inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[11.5px] font-bold text-[var(--text)] hover:border-pink-500/60"
              >
                <span>{c.name.replace(/^의왕시\s*/, "")}</span>
              </button>
            ))}
          </div>
        </div>

        {/* 3. 지역화폐 · 공영주차/전기차 · 쓰레기/대형폐기물 3종 빠른 실행 */}
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
          <button
            type="button"
            onClick={onShowCurrency}
            className="press rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-2)]/70 p-2.5 text-left hover:border-[var(--brand)]/50"
          >
            <div className="text-[12px] font-extrabold">💳 의왕사랑상품권</div>
            <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
              경기지역화폐 앱 카드 발급 · 인센티브 가맹점 지도
            </p>
          </button>

          <button
            type="button"
            onClick={onShowParkingEv}
            className="press rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-2)]/70 p-2.5 text-left hover:border-[var(--brand)]/50"
          >
            <div className="text-[12px] font-extrabold">🅿️ 공영주차·충전</div>
            <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
              공영 54곳 요금·무료 여부 및 실시간 전기차 충전기
            </p>
          </button>

          <button
            type="button"
            onClick={onOpenWaste}
            className="press rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-2)]/70 p-2.5 text-left hover:border-[var(--brand)]/50"
          >
            <div className="text-[12px] font-extrabold">♻️ 쓰레기·대형폐기물</div>
            <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
              요일별 배출 시간 · 이사 폐기물 스티커 신고 안내
            </p>
          </button>
        </div>
      </div>
    </Section>
  );
}
