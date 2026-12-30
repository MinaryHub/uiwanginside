"use client";

import Icon from "@/components/Icon";
import { Section, Skeleton, LiveDot, Notice, Unavailable } from "@/components/ui";
import { AIR_STYLE, overallGrade, worse } from "@/lib/air";
import type { AirPayload, ApiEnvelope, AirGrade, AirStation, AirForecast } from "@/lib/types";

const GRADE_TONE: Record<AirGrade, { fg: string; soft: string }> = {
  좋음: { fg: "var(--info)", soft: "color-mix(in srgb, var(--info) 14%, transparent)" },
  보통: { fg: "var(--ok)", soft: "color-mix(in srgb, var(--ok) 14%, transparent)" },
  나쁨: { fg: "var(--warn)", soft: "color-mix(in srgb, var(--warn) 16%, transparent)" },
  매우나쁨: { fg: "var(--danger)", soft: "color-mix(in srgb, var(--danger) 16%, transparent)" },
};

function GradeTag({ g }: { g: AirGrade | null }) {
  if (!g) return <span className="text-[var(--text-faint)]">-</span>;
  const tone = GRADE_TONE[g];
  return (
    <span
      className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11.5px] font-extrabold"
      style={{ background: tone.soft, color: tone.fg }}
    >
      {g}
    </span>
  );
}

function StationRow({ s }: { s: AirStation }) {
  const extras = [
    s.o3 != null ? `오존 ${s.o3}ppm` : null,
    s.no2 != null ? `이산화질소 ${s.no2}ppm` : null,
    s.khai != null ? `통합지수 ${s.khai}` : null,
  ].filter(Boolean);

  return (
    <li className="py-2.5">
      <div className="flex items-center gap-2">
        <span className="w-14 shrink-0 text-[13.5px] font-extrabold">{s.name}</span>
        <span className="min-w-0 flex-1 text-[12.5px] text-[var(--text-muted)]">
          미세 <b className="tnum text-[var(--text)]">{s.pm10 ?? "-"}</b> · 초미세{" "}
          <b className="tnum text-[var(--text)]">{s.pm25 ?? "-"}</b>
          <span className="text-[11px]"> ㎍/㎥</span>
        </span>
        <GradeTag g={worse(s.pm10Grade, s.pm25Grade)} />
      </div>
      {extras.length > 0 && (
        <p className="tnum mt-0.5 pl-16 text-[11.5px] text-[var(--text-faint)]">
          {extras.join(" · ")}
        </p>
      )}
    </li>
  );
}

function kstYmd(ms: number): string {
  const d = new Date(ms + 9 * 3600_000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function dayLabel(date: string, updatedAt?: string) {
  const refMs =
    updatedAt && Number.isFinite(Date.parse(updatedAt)) ? Date.parse(updatedAt) : Date.now();
  const today = kstYmd(refMs);
  const tomorrow = kstYmd(refMs + 86_400_000);
  const w = "일월화수목금토"[new Date(`${date}T12:00:00+09:00`).getUTCDay()];
  if (date === today) return `오늘 (${w})`;
  if (date === tomorrow) return `내일 (${w})`;
  const [, mm, dd] = date.split("-");
  return mm && dd ? `${Number(mm)}/${Number(dd)} (${w})` : date;
}

function ForecastCard({ f, updatedAt }: { f: AirForecast; updatedAt?: string }) {
  const g = worse(f.pm10, f.pm25);
  const tone = g ? GRADE_TONE[g] : null;
  return (
    <div className="flex flex-col justify-between rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-2)]/70 px-3 py-2.5">
      <div className="flex items-center justify-between gap-1.5">
        <span className="text-[12px] font-bold text-[var(--text-muted)]">
          {dayLabel(f.date, updatedAt)}
        </span>
        <GradeTag g={g} />
      </div>
      <p className="mt-1.5 text-[11.5px] font-medium text-[var(--text-muted)]">
        미세 <strong className="text-[var(--text)]">{f.pm10 ?? "-"}</strong> · 초미세{" "}
        <strong className="text-[var(--text)]">{f.pm25 ?? "-"}</strong>
      </p>
      {tone && (
        <span
          aria-hidden
          className="mt-2 h-1 w-full rounded-full"
          style={{ background: tone.fg, opacity: 0.65 }}
        />
      )}
    </div>
  );
}

export default function AirPanel({
  res,
  isLoading,
  error,
}: {
  res?: ApiEnvelope<AirPayload>;
  isLoading: boolean;
  error?: unknown;
}) {
  const d = res?.data;
  const stations = d?.stations ?? [];
  const grade = overallGrade(stations);
  const st = grade ? AIR_STYLE[grade] : null;
  const tone = grade ? GRADE_TONE[grade] : null;
  const forecast = d?.forecast ?? [];

  return (
    <Section title="대기 · 미세먼지" right={<LiveDot live={d?.source === "airkorea" && stations.length > 0} />}>
      {isLoading && !d ? (
        <Skeleton rows={3} />
      ) : stations.length === 0 ? (
        <Unavailable reason={res?.notice} error={error} />
      ) : (
        <>
          {res?.notice && <Notice>{res.notice}</Notice>}

          <div
            className="flex items-center gap-3.5 rounded-[var(--radius-lg)] border border-[var(--border)] p-3.5"
            style={{ background: tone?.soft ?? "var(--surface-2)" }}
          >
            <span
              aria-hidden
              className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[var(--surface)]/90 shadow-xs"
              style={{ color: tone?.fg ?? "var(--brand)" }}
            >
              <Icon name="wind" size={22} strokeWidth={2} />
            </span>
            <div className="min-w-0">
              <p className="text-[11.5px] font-bold text-[var(--text-muted)]">지금 의왕 대기질</p>
              <p
                className="text-[22px] font-extrabold leading-tight tracking-tight"
                style={{ color: tone?.fg ?? "var(--text)" }}
              >
                {grade ?? "알 수 없음"}
              </p>
              {st && <p className="mt-0.5 text-[12.5px] font-semibold text-[var(--text)]">{st.say}</p>}
            </div>
          </div>

          <ul className="mt-3 divide-y divide-[var(--border)]">
            {stations.map((s) => (
              <StationRow key={s.name} s={s} />
            ))}
          </ul>
          <p className="mt-1 text-[11.5px] text-[var(--text-faint)]">
            에어코리아 측정 · {stations[0]?.measuredAt || "시각 미상"}
          </p>

          {forecast.length > 0 && (
            <>
              <h3 className="mb-2 mt-4 text-[13px] font-extrabold text-[var(--text)]">
                경기남부 대기 예보
              </h3>
              <div className={`grid gap-2 ${forecast.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}>
                {forecast.map((f) => (
                  <ForecastCard key={f.date} f={f} updatedAt={d?.updatedAt} />
                ))}
              </div>
              {d?.forecastAt && (
                <p className="mt-1.5 text-[11px] text-[var(--text-faint)]">{d.forecastAt}</p>
              )}
            </>
          )}
        </>
      )}
    </Section>
  );
}
