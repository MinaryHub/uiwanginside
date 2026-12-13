/**
 * 3D 지도 공공데이터 입체 시각화(Z축 기둥·비콘) 기하학 빌더.
 *
 * 평면 점(circle)만으로는 "어디에 충전 가능한 급속 충전소가 많은지", "지금 문 연
 * 병원·약국과 공공도서관이 건물 사이 어디에 있는지" 한눈에 파악하기 어렵다.
 * 각 시설을 색상·높이(Z축)가 의미를 갖는 단일 WebGL fill-extrusion 소스로 변환해
 * 60fps 를 유지하면서도 3D 스카이라인 위에서 정보를 직관적으로 읽게 만든다.
 */

import type {
  EmergencyRoom,
  EvStation,
  LibraryItem,
  MedicalPlace,
  ShelterItem,
} from "./types";
import type { Cctv } from "./cctvTypes";

const METERS_PER_LAT = 111_132;
const METERS_PER_LNG = 88_650;

/** 중심 좌표·반지름(m)·변의 수로 정다각형 링([lng, lat][])을 만든다 */
function regularPolygonRing(
  lat: number,
  lng: number,
  radiusM: number,
  sides: number,
  rotationRad = Math.PI / 4,
): [number, number][] {
  const ring: [number, number][] = [];
  for (let i = 0; i < sides; i++) {
    const angle = rotationRad + (i * 2 * Math.PI) / sides;
    const eastM = Math.cos(angle) * radiusM;
    const northM = Math.sin(angle) * radiusM;
    ring.push([lng + eastM / METERS_PER_LNG, lat + northM / METERS_PER_LAT]);
  }
  ring.push(ring[0]);
  return ring;
}

export interface DataPillarsInput {
  evEnabled: boolean;
  evStations: EvStation[];
  medicalEnabled: boolean;
  medicalOpen: MedicalPlace[];
  emergencyRooms: EmergencyRoom[];
  libraryEnabled?: boolean;
  civicEnabled: boolean;
  libraries: LibraryItem[];
  shelters: ShelterItem[];
  cctvEnabled?: boolean;
  cctvs?: Cctv[];
}

/**
 * 활성화된 공공데이터 레이어들을 3D 입체 기둥(FeatureCollection)으로 합성한다.
 * - 전기차 충전소: 기둥 높이 = 실시간 충전 가능 대수 (급속 가능: 시안 / 완속 가능: 에메랄드 / 만석: 슬레이트)
 * - 진료중 병원·약국 & 응급실: 병원 빨강·약국 초록·응급실 2단 루비 타워
 * - 공공도서관: 코발트 블루 랜드마크 타워(열람석 비례)
 * - 재난 쉼터: 사파이어 6각 비콘
 * - 도로 CCTV: 슬레이트 관제 타워 + 스카이블루 카메라 렌즈 캡
 */
export function buildDataPillarsGeoJSON(input: DataPillarsInput): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = [];

  // 1) 전기차 충전소 3D 에너지 타워 (높이 = 지금 충전 가능한 기기 수)
  if (input.evEnabled) {
    for (const ev of input.evStations) {
      if (!Number.isFinite(ev.lat) || !Number.isFinite(ev.lng)) continue;
      const avail = Math.max(0, ev.available);
      const isFast = ev.fastCount > 0 || (ev.maxOutputKw ?? 0) >= 50;
      const color =
        avail <= 0 ? "#64748b" : isFast ? "#0891b2" : "#0d9488";
      const capColor =
        avail <= 0 ? "#94a3b8" : isFast ? "#22d3ee" : "#5eead4";
      const height = avail <= 0 ? 7 : Math.min(52, 12 + avail * 6);
      const subtitle =
        avail > 0
          ? `충전 가능 ${avail}/${ev.total}기${isFast ? ` · 급속${ev.maxOutputKw ? ` ${ev.maxOutputKw}kW` : ""}` : ""}`
          : `전부 사용 중 (${ev.total}기)`;

      const meta = {
        kind: "ev",
        id: ev.id,
        name: ev.name,
        subtitle,
        accent: color,
      };

      features.push({
        type: "Feature",
        properties: { ...meta, color, base: 0, height },
        geometry: {
          type: "Polygon",
          coordinates: [regularPolygonRing(ev.lat, ev.lng, avail > 0 ? 9.5 : 6.5, 6, 0)],
        },
      });
      if (avail > 0) {
        features.push({
          type: "Feature",
          properties: { ...meta, color: capColor, base: height, height: height + 3.2 },
          geometry: {
            type: "Polygon",
            coordinates: [regularPolygonRing(ev.lat, ev.lng, 11, 6, 0)],
          },
        });
      }
    }
  }

  // 2) 진료중 병원·약국 & 응급실 3D 비콘
  if (input.medicalEnabled) {
    for (const m of input.medicalOpen) {
      if (m.lat == null || m.lng == null) continue;
      const isPharm = m.kind === "pharmacy";
      const color = isPharm ? "#0d9488" : "#e11d48";
      const cap = isPharm ? "#5eead4" : "#fda4af";
      const height = isPharm ? 19 : 26;
      const meta = {
        kind: "medical",
        id: m.id,
        name: m.name,
        subtitle: `${isPharm ? "약국" : "병원"} · 지금 진료중`,
        accent: color,
      };
      features.push({
        type: "Feature",
        properties: { ...meta, color, base: 0, height },
        geometry: {
          type: "Polygon",
          coordinates: [regularPolygonRing(m.lat, m.lng, 8.5, 4)],
        },
      });
      features.push({
        type: "Feature",
        properties: { ...meta, color: cap, base: height, height: height + 2.8 },
        geometry: {
          type: "Polygon",
          coordinates: [regularPolygonRing(m.lat, m.lng, 9.8, 4)],
        },
      });
    }

    for (const er of input.emergencyRooms) {
      if (!Number.isFinite(er.lat) || !Number.isFinite(er.lng)) continue;
      const beds = er.beds ?? 0;
      const color = er.beds == null ? "#64748b" : beds <= 0 ? "#9f1239" : "#e11d48";
      const height = er.beds == null ? 28 : Math.min(58, 26 + Math.max(0, beds) * 2.5);
      const subtitle =
        er.beds == null
          ? "응급실 운영중"
          : beds <= 0
            ? "응급실 포화"
            : `응급실 가용 ${beds}병상`;
      const meta = {
        kind: "emergency",
        id: er.id,
        name: er.name,
        subtitle,
        accent: color,
      };
      features.push({
        type: "Feature",
        properties: { ...meta, color, base: 0, height },
        geometry: {
          type: "Polygon",
          coordinates: [regularPolygonRing(er.lat, er.lng, 12.5, 8, Math.PI / 8)],
        },
      });
      features.push({
        type: "Feature",
        properties: { ...meta, color: "#fef08a", base: height, height: height + 3.5 },
        geometry: {
          type: "Polygon",
          coordinates: [regularPolygonRing(er.lat, er.lng, 14, 8, Math.PI / 8)],
        },
      });
    }
  }

  // 3) 공공도서관 3D 랜드마크 타워 (단독 필터 '도서관' 지원)
  if (input.libraryEnabled) {
    for (const lib of input.libraries) {
      if (lib.lat == null || lib.lng == null) continue;
      const seats = lib.seats ?? 0;
      const height = Math.min(48, 22 + Math.round(seats / 25));
      const subtitle = [
        lib.kind || "공공도서관",
        seats > 0 ? `열람석 ${seats.toLocaleString("ko-KR")}석` : "",
      ]
        .filter(Boolean)
        .join(" · ");
      const meta = {
        kind: "library",
        id: lib.id,
        name: lib.name,
        subtitle,
        accent: "#2563eb",
      };
      features.push({
        type: "Feature",
        properties: { ...meta, color: "#2563eb", base: 0, height },
        geometry: {
          type: "Polygon",
          coordinates: [regularPolygonRing(lib.lat, lib.lng, 11, 4)],
        },
      });
      features.push({
        type: "Feature",
        properties: { ...meta, color: "#93c5fd", base: height, height: height + 3.2 },
        geometry: {
          type: "Polygon",
          coordinates: [regularPolygonRing(lib.lat, lib.lng, 12.5, 4)],
        },
      });
    }
  }

  // 3b) 재난 쉼터 6각 비콘
  if (input.civicEnabled) {
    for (const sh of input.shelters) {
      if (!Number.isFinite(sh.lat) || !Number.isFinite(sh.lng)) continue;
      const cap = sh.capacity ?? 0;
      const height = Math.min(34, 14 + Math.round(cap / 40));
      const kindLabel =
        sh.kind === "cold" ? "한파쉼터" : sh.kind === "quake" ? "지진대피소" : "무더위쉼터";
      const meta = {
        kind: "shelter",
        id: sh.id,
        name: sh.name,
        subtitle: cap > 0 ? `${kindLabel} · 수용 ${cap.toLocaleString("ko-KR")}명` : kindLabel,
        accent: "#0284c7",
      };
      features.push({
        type: "Feature",
        properties: { ...meta, color: "#0284c7", base: 0, height },
        geometry: {
          type: "Polygon",
          coordinates: [regularPolygonRing(sh.lat, sh.lng, 8, 6, 0)],
        },
      });
    }
  }

  // 4) 경기도교통정보센터(GITS) 시내·고속도로 CCTV 3D 관제 타워 (단독 필터 'CCTV' 지원)
  if (input.cctvEnabled && input.cctvs && input.cctvs.length > 0) {
    for (const cam of input.cctvs) {
      if (!Number.isFinite(cam.lat) || !Number.isFinite(cam.lng)) continue;
      const isCity = cam.category === "city";
      const mastColor = isCity ? "#0c4a6e" : "#1e293b";
      const capColor = isCity ? "#38bdf8" : "#22d3ee";
      const height = isCity ? 24 : 26;
      const meta = {
        kind: "cctv",
        id: cam.id,
        name: `${cam.name} CCTV`,
        subtitle: cam.road ? `${cam.road} · 클릭해 실시간 영상 재생` : "클릭해 실시간 도로 영상 재생",
        accent: "#0284c7",
      };
      features.push({
        type: "Feature",
        properties: { ...meta, color: mastColor, base: 0, height },
        geometry: {
          type: "Polygon",
          coordinates: [regularPolygonRing(cam.lat, cam.lng, 7.5, 8, Math.PI / 8)],
        },
      });
      features.push({
        type: "Feature",
        properties: { ...meta, color: capColor, base: height, height: height + 4 },
        geometry: {
          type: "Polygon",
          coordinates: [regularPolygonRing(cam.lat, cam.lng, 9.8, 8, Math.PI / 8)],
        },
      });
    }
  }

  return { type: "FeatureCollection", features };
}
