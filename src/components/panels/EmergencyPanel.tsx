"use client";

import Icon from "@/components/Icon";
import { Section, Skeleton, Empty, LiveDot, Unavailable, Notice, timeAgo } from "@/components/ui";
import { formatDistance } from "@/lib/format";
import type { ApiEnvelope, EmergencyPayload, EmergencyRoom } from "@/lib/types";

const STALE_MS = 60 * 60_000;

function Beds({ r }: { r: EmergencyRoom }) {
  if (r.beds == null) {
    return <span className="text-[12.5px] font-medium text-[var(--text-faint)]">정보 없음</span>;
  }
  const full = r.beds <= 0;
  return (
    <span
      className="tnum shrink-0 text-right leading-none"
      style={{ color: full ? "var(--danger)" : r.beds <= 2 ? "var(--warn)" : "var(--ok)" }}
    >
      <span className="text-[20px] font-extrabold tracking-tight">{full ? "포화" : r.beds}</span>
      {!full && (
        <span className="ml-0.5 text-[12px] font-semibold text-[var(--text-muted)]">
          {r.totalBeds ? `/${r.totalBeds}` : "병상"}
        </span>
      )}
    </span>
  );
}

function Row({
  r,
  at,
  onFocus,
}: {
  r: EmergencyRoom;
  at: string;
  onFocus?: (r: EmergencyRoom) => void;
}) {
  const atMs = Date.parse(at);
  const stale =
    !!r.reportedAt && Number.isFinite(atMs) && atMs - Date.parse(r.reportedAt) > STALE_MS;
  const gear = [r.ct && "CT", r.mri && "MRI", r.ventilator && "인공호흡기"].filter(
    Boolean,
  ) as string[];
  const directions = `https://map.kakao.com/link/to/${encodeURIComponent(r.name)},${r.lat},${r.lng}`;

  return (
    <li className="border-b border-[var(--border)] py-3 last:border-b-0">
      <div className="flex items-start gap-3">
        {onFocus ? (
          <button
            type="button"
            onClick={() => onFocus(r)}
            className="min-w-0 flex-1 rounded-[var(--radius)] text-left transition hover:text-[var(--brand)]"
            title="지도에서 응급실 위치 보기"
          >
            <p className="truncate text-[14.5px] font-extrabold">{r.name}</p>
            <p className="mt-0.5 truncate text-[12.5px] text-[var(--text-muted)]">
              {formatDistance(r.distance)}
              {r.level && ` · ${r.level}`}
            </p>
          </button>
        ) : (
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14.5px] font-extrabold">{r.name}</p>
            <p className="mt-0.5 truncate text-[12.5px] text-[var(--text-muted)]">
              {formatDistance(r.distance)}
              {r.level && ` · ${r.level}`}
            </p>
          </div>
        )}
        <Beds r={r} />
      </div>

      {(gear.length > 0 || r.reportedAt) && (
        <p className="mt-1 text-[11.5px] text-[var(--text-faint)]">
          {gear.length > 0 && gear.join(" · ")}
          {r.reportedAt && (
            <span style={stale ? { color: "var(--warn)", fontWeight: 700 } : undefined}>
              {gear.length > 0 && " · "}
              {timeAgo(r.reportedAt, atMs)} 갱신
            </span>
          )}
        </p>
      )}

      <div className="mt-2.5 flex gap-1.5">
        {r.phone && (
          <a
            href={`tel:${r.phone}`}
            aria-label={`${r.name} 전화 ${r.phone}`}
            className="brand-fill press flex h-10 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--radius-full)] border px-3 text-[12.5px] font-extrabold"
          >
            <Icon name="phone" size={13.5} strokeWidth={2} />
            <span className="tnum truncate">{r.phone}</span>
          </a>
        )}
        <a
          href={directions}
          target="_blank"
          rel="noreferrer noopener"
          className="seg-pill press flex h-10 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--radius-full)] px-3 text-[12.5px] font-extrabold text-[var(--text)]"
        >
          <Icon name="compass" size={14} strokeWidth={2} className="text-[var(--brand)]" />
          <span>길찾기</span>
        </a>
      </div>
    </li>
  );
}

export default function EmergencyPanel({
  res,
  isLoading,
  error,
  onFocus,
}: {
  res?: ApiEnvelope<EmergencyPayload>;
  isLoading: boolean;
  error?: unknown;
  onFocus?: (r: EmergencyRoom) => void;
}) {
  const rooms = res?.data.rooms ?? [];
  const live = !!res?.ok && rooms.some((r) => r.beds != null);

  return (
    <Section title="응급실 · 지금 남은 병상" right={<LiveDot live={live} />}>
      {isLoading && !res ? (
        <Skeleton rows={4} />
      ) : !res?.ok ? (
        <Unavailable reason={res?.notice} error={error} />
      ) : rooms.length === 0 ? (
        <Empty>의왕 근처 15km 안에서 응급실을 찾지 못했습니다.</Empty>
      ) : (
        <>
          {res.notice && <Notice>{res.notice}</Notice>}
          <ul>
            {rooms.map((r) => (
              <Row key={r.id} r={r} at={res.data.updatedAt} onFocus={onFocus} />
            ))}
          </ul>
          <p className="mt-3 text-[11.5px] leading-relaxed text-[var(--text-faint)]">
            병원이 직접 올린 값이라 실제와 다를 수 있습니다. 위급하면 먼저 119 에 전화하세요.
          </p>
        </>
      )}
    </Section>
  );
}
