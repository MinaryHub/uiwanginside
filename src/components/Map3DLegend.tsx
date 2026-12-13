"use client";

import { useState } from "react";
import Icon from "@/components/Icon";
import { LEVEL_COLOR, LEVEL_LABEL } from "@/lib/traffic";
import { DONG_METRIC_META, type Dong3DMetric, type PublicLayerState } from "@/lib/map3d";

interface LegendEntry {
  key: string;
  title: string;
  items: { color: string; label: string; shape?: "bar" | "dot" }[];
}

/**
 * 활성화된 지도 레이어에 맞춰 자동 구성되는 컴팩트 범례.
 */
export default function Map3DLegend({
  layers,
  dongMetric,
  hasTraffic,
}: {
  layers: PublicLayerState;
  dongMetric: Dong3DMetric;
  hasTraffic: boolean;
}) {
  const [open, setOpen] = useState(false);

  const sections: LegendEntry[] = [];

  if (layers.dong3d) {
    const meta = DONG_METRIC_META[dongMetric];
    sections.push({
      key: "dong3d",
      title: `행정동 3D · ${meta.label}`,
      items: [
        { color: meta.colorLow, label: "낮음", shape: "dot" },
        { color: meta.colorHigh, label: `높음 (${meta.unit})`, shape: "dot" },
      ],
    });
  }

  if (layers.transit) {
    sections.push({
      key: "transit",
      title: "대중교통",
      items: [
        { color: "#0052a4", label: "1호선", shape: "bar" },
        { color: "#1c7ed6", label: "시내", shape: "dot" },
        { color: "#16a34a", label: "마을", shape: "dot" },
        { color: "#dc2626", label: "광역", shape: "dot" },
        { color: "#d97706", label: "공항", shape: "dot" },
      ],
    });
  }

  if (layers.traffic) {
    sections.push({
      key: "traffic",
      title: hasTraffic ? "도로 정체 · CCTV" : "CCTV",
      items: [
        ...(hasTraffic
          ? (["congested", "slow", "smooth"] as const).map((lv) => ({
              color: LEVEL_COLOR[lv],
              label: LEVEL_LABEL[lv],
              shape: "bar" as const,
            }))
          : []),
        { color: "#38bdf8", label: "CCTV", shape: "dot" as const },
      ],
    });
  }

  if (layers.ev) {
    sections.push({
      key: "ev",
      title: "전기차 충전",
      items: [
        { color: "#16a34a", label: "가능", shape: "dot" },
        { color: "#64748b", label: "사용중", shape: "dot" },
      ],
    });
  }

  if (layers.medical) {
    sections.push({
      key: "medical",
      title: "의료",
      items: [
        { color: "#dc2626", label: "병원·응급", shape: "dot" },
        { color: "#15803d", label: "약국", shape: "dot" },
      ],
    });
  }

  if (layers.civic) {
    sections.push({
      key: "civic",
      title: "공공시설",
      items: [
        { color: "#7c3aed", label: "도서관", shape: "dot" },
        { color: "#2563eb", label: "쉼터", shape: "dot" },
        { color: "#0d9488", label: "상품권", shape: "dot" },
      ],
    });
  }

  if (layers.factories) {
    sections.push({
      key: "factories",
      title: "공장",
      items: [{ color: "#ea580c", label: "밀집 구역", shape: "dot" }],
    });
  }

  if (sections.length === 0) return null;

  return (
    <div className="pointer-events-none absolute bottom-[calc(var(--dock-h)+28px)] left-2.5 z-20 sm:bottom-[calc(var(--dock-h)+26px)] sm:left-3">
      <div className="pointer-events-auto">
        {!open ? (
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-expanded={false}
            title="지도 범례 보기"
            className="glass press flex h-8 items-center gap-1.5 rounded-[var(--radius-full)] px-3 text-[11.5px] font-bold text-[var(--text)]"
          >
            <Icon name="info" size={14} strokeWidth={1.8} className="text-[var(--text-muted)]" />
            <span>범례</span>
          </button>
        ) : (
          <div className="glass pop-in max-w-[260px] rounded-[var(--radius-lg)] px-3.5 py-2.5">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="text-[11.5px] font-extrabold text-[var(--text)]">지도 범례</span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="범례 닫기"
                className="grid h-6 w-6 place-items-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-2)]"
              >
                <Icon name="close" size={13} />
              </button>
            </div>
            <div className="space-y-1.5">
              {sections.map((sec) => (
                <div key={sec.key}>
                  <p className="text-[10.5px] font-bold text-[var(--text-faint)]">{sec.title}</p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    {sec.items.map((it) => (
                      <span
                        key={it.label}
                        className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text)]"
                      >
                        {it.shape === "bar" ? (
                          <span
                            aria-hidden
                            className="inline-block h-[4px] w-3.5 rounded-full"
                            style={{ background: it.color }}
                          />
                        ) : (
                          <span
                            aria-hidden
                            className="inline-block h-2 w-2 rounded-full"
                            style={{ background: it.color }}
                          />
                        )}
                        <span>{it.label}</span>
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
