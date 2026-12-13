"use client";

import { useState } from "react";
import { LEVEL_COLOR, LEVEL_LABEL } from "@/lib/traffic";
import { DONG_METRIC_META, type Dong3DMetric, type PublicLayerState } from "@/lib/map3d";

interface LegendEntry {
  key: string;
  title: string;
  items: { color: string; label: string; shape?: "bar" | "dot" | "pillar" }[];
}

/**
 * 활성화된 3D 공공데이터 레이어에 맞춰 동적으로 변하는 시각 범례.
 *
 * - 데스크톱: 좌하단에 컴팩트하게 표시해 3D 기둥·색상·선로의 의미를 즉시 해독.
 * - 모바일: 1-탭 '범례' 알약으로 접어두어 3D 지도 시야를 방해하지 않으면서 필요할 때 바로 확인.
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
  const [mobileOpen, setMobileOpen] = useState(false);

  const sections: LegendEntry[] = [];

  if (layers.dong3d) {
    const meta = DONG_METRIC_META[dongMetric];
    sections.push({
      key: "dong3d",
      title: `행정동 3D · ${meta.label}`,
      items: [
        { color: meta.colorLow, label: "낮음", shape: "pillar" },
        { color: meta.colorHigh, label: `높음 (${meta.unit})`, shape: "pillar" },
      ],
    });
  }

  if (layers.transit) {
    sections.push({
      key: "transit",
      title: "전 시내 3D 대중교통",
      items: [
        { color: "#0052a4", label: "1호선", shape: "bar" },
        { color: "#1c7ed6", label: "시내", shape: "dot" },
        { color: "#16a34a", label: "마을", shape: "dot" },
        { color: "#dc2626", label: "광역·직행", shape: "dot" },
        { color: "#d97706", label: "공항", shape: "dot" },
        { color: "#0284c7", label: "정류소", shape: "dot" },
      ],
    });
  }

  if (layers.traffic) {
    sections.push({
      key: "traffic",
      title: hasTraffic ? "도로 소통 · 경기 CCTV" : "경기 실시간 CCTV",
      items: [
        ...(hasTraffic
          ? (["congested", "slow", "smooth"] as const).map((lv) => ({
              color: LEVEL_COLOR[lv],
              label: LEVEL_LABEL[lv],
              shape: "bar" as const,
            }))
          : []),
        { color: "#38bdf8", label: "시내 CCTV", shape: "pillar" as const },
        { color: "#22d3ee", label: "고속 CCTV", shape: "pillar" as const },
      ],
    });
  }

  if (layers.ev) {
    sections.push({
      key: "ev",
      title: "충전 3D 기둥 (높이=가능기)",
      items: [
        { color: "#0891b2", label: "급속 가능", shape: "pillar" },
        { color: "#16a34a", label: "완속 가능", shape: "pillar" },
        { color: "#64748b", label: "만석", shape: "pillar" },
      ],
    });
  }

  if (layers.medical) {
    sections.push({
      key: "medical",
      title: "진료중 3D 비콘",
      items: [
        { color: "#dc2626", label: "병원", shape: "pillar" },
        { color: "#15803d", label: "약국", shape: "pillar" },
        { color: "#e11d48", label: "응급실", shape: "pillar" },
      ],
    });
  }

  if (layers.civic) {
    sections.push({
      key: "civic",
      title: "공공시설",
      items: [
        { color: "#7c3aed", label: "도서관", shape: "pillar" },
        { color: "#2563eb", label: "쉼터", shape: "pillar" },
        { color: "#0d9488", label: "상품권", shape: "dot" },
      ],
    });
  }

  if (layers.factories) {
    sections.push({
      key: "factories",
      title: "제조업·공장",
      items: [{ color: "#ea580c", label: "밀집 클러스터", shape: "dot" }],
    });
  }

  if (sections.length === 0) return null;

  const renderSwatch = (color: string, shape: "bar" | "dot" | "pillar" = "dot") => {
    if (shape === "bar") {
      return (
        <span
          aria-hidden
          className="inline-block h-[5px] w-4 rounded-full"
          style={{ background: color }}
        />
      );
    }
    if (shape === "pillar") {
      return (
        <span
          aria-hidden
          className="inline-block h-3.5 w-2 rounded-[2px] border border-black/25"
          style={{ background: color }}
        />
      );
    }
    return (
      <span
        aria-hidden
        className="inline-block h-2.5 w-2.5 rounded-full border border-black/20"
        style={{ background: color }}
      />
    );
  };

  return (
    <div className="pointer-events-none absolute bottom-[calc(var(--dock-h)+46px)] left-2.5 z-20 sm:bottom-[calc(var(--dock-h)+10px)] sm:left-3">
      {/* 모바일: 기본은 1-탭 콤팩트 버튼, 탭하면 펼쳐짐 */}
      <div className="pointer-events-auto sm:hidden">
        {!mobileOpen ? (
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-expanded={false}
            className="glass press flex h-8 items-center gap-1.5 rounded-[var(--radius-full)] px-2.5 text-[11px] font-extrabold text-[var(--text)]"
          >
            <span className="flex items-center gap-0.5" aria-hidden>
              {sections.slice(0, 3).map((s) => (
                <span
                  key={s.key}
                  className="h-2 w-2 rounded-full"
                  style={{ background: s.items[0]?.color ?? "#1c7ed6" }}
                />
              ))}
            </span>
            <span>범례</span>
          </button>
        ) : (
          <div className="glass pop-in max-w-[260px] rounded-[var(--radius-lg)] px-3 py-2.5">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold text-[var(--text)]">3D 지도 범례</span>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="범례 닫기"
                className="text-[11px] font-bold text-[var(--text-muted)]"
              >
                닫기 ✕
              </button>
            </div>
            <div className="space-y-1.5">
              {sections.map((sec) => (
                <div key={sec.key}>
                  <p className="text-[10px] font-extrabold text-[var(--text-faint)]">{sec.title}</p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    {sec.items.map((it) => (
                      <span
                        key={it.label}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--text)]"
                      >
                        {renderSwatch(it.color, it.shape)}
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

      {/* 데스크톱: 좌하단 컴팩트 통합 3D 범례 */}
      <div className="glass pointer-events-auto hidden max-w-[300px] space-y-1.5 rounded-[var(--radius-lg)] px-3 py-2.5 sm:block">
        {sections.slice(0, 4).map((sec) => (
          <div key={sec.key} className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
            <span className="text-[10.5px] font-extrabold text-[var(--text-faint)]">
              {sec.title}
            </span>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              {sec.items.map((it) => (
                <span
                  key={it.label}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--text)]"
                >
                  {renderSwatch(it.color, it.shape)}
                  <span>{it.label}</span>
                </span>
              ))}
            </div>
          </div>
        ))}
        {sections.length > 4 && (
          <p className="text-[10px] font-semibold text-[var(--text-faint)]">
            +{sections.length - 4}개 레이어 활성화됨 · 3D 기둥·차량을 눌러 상세 보기
          </p>
        )}
      </div>
    </div>
  );
}
