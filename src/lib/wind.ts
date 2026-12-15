/**
 * 기상청 풍향(VEC, 도)·풍속(WSD, m/s) 시각화 유틸리티.
 *
 * 기상청 풍향(VEC)은 '바람이 불어오는 방향'(기상학적 풍향)이다.
 * 예: 315° = 북서풍(북서쪽에서 불어와 남동쪽 135° 방향으로 흐름).
 */

const CARDINAL_16 = [
  "북",
  "북북동",
  "북동",
  "동북동",
  "동",
  "동남동",
  "남동",
  "남남동",
  "남",
  "남남서",
  "남서",
  "서남서",
  "서",
  "서북서",
  "북서",
  "북북서",
] as const;

const CARDINAL_8 = ["북", "북동", "동", "남동", "남", "남서", "서", "북서"] as const;

/** 기상청 풍향 각도(0~360°, 불어오는 방향)를 16방위 한글로 변환 (예: "북서풍") */
export function windCardinal16Ko(deg: number | null | undefined): string {
  if (typeof deg !== "number" || !Number.isFinite(deg)) return "-";
  const norm = ((deg % 360) + 360) % 360;
  const idx = Math.round(norm / 22.5) % 16;
  return `${CARDINAL_16[idx]}풍`;
}

/** 8방위 짧은 한글 (상단 요약 칩용, 예: "북서") */
export function windCardinal8Short(deg: number | null | undefined): string {
  if (typeof deg !== "number" || !Number.isFinite(deg)) return "-";
  const norm = ((deg % 360) + 360) % 360;
  const idx = Math.round(norm / 45) % 8;
  return CARDINAL_8[idx];
}

/** 바람이 불어가는 실제 흐름 방위각 (0=북, 시계방향) */
export function windFlowToDeg(fromDeg: number | null | undefined): number {
  const base = typeof fromDeg === "number" && Number.isFinite(fromDeg) ? fromDeg : 290;
  return (((base + 180) % 360) + 360) % 360;
}

export interface BeaufortInfo {
  grade: number;
  label: string;
  color: string;
  rgb: [number, number, number];
}

/** 풍속(m/s) → 한국 기상청 보퍼트 풍력 계급 및 시각화 색상 */
export function beaufortFromMps(mps: number | null | undefined): BeaufortInfo {
  const v = typeof mps === "number" && Number.isFinite(mps) ? Math.max(0, mps) : 0;
  if (v < 0.3) return { grade: 0, label: "고요", color: "#38bdf8", rgb: [56, 189, 248] };
  if (v < 1.6) return { grade: 1, label: "실바람", color: "#38bdf8", rgb: [56, 189, 248] };
  if (v < 3.4) return { grade: 2, label: "남실바람", color: "#0ea5e9", rgb: [14, 165, 233] };
  if (v < 5.5) return { grade: 3, label: "산들바람", color: "#14b8a6", rgb: [20, 184, 166] };
  if (v < 8.0) return { grade: 4, label: "건들바람", color: "#10b981", rgb: [16, 185, 129] };
  if (v < 10.8) return { grade: 5, label: "흔들바람", color: "#f59e0b", rgb: [245, 158, 11] };
  if (v < 13.9) return { grade: 6, label: "된바람", color: "#f97316", rgb: [249, 115, 22] };
  return { grade: 7, label: "센바람", color: "#f43f5e", rgb: [244, 63, 94] };
}
