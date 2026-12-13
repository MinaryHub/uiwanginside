"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import useSWR from "swr";
import Icon, { MODE_ICON, PRESET_ICON, type IconName } from "@/components/Icon";
import Logo from "@/components/Logo";
import { swrFetcher } from "@/lib/fetcher";
import { formatDistance } from "@/lib/format";
import { useDebounced } from "@/lib/useDebounced";
import { LANDMARKS } from "@/lib/uiwang";
import type { LandmarkItem } from "@/components/KakaoMap";
import { DONG_BBOX } from "@/lib/dong-boundaries";
import { MODES, type ModeId } from "@/lib/modes";
import { CAMERA_PRESETS, type CameraPreset } from "@/lib/map3d";
import { UIWANG_BUS_ROUTES } from "@/lib/uiwangTransitData";
import { pushRecent } from "@/components/SearchOverlay";
import type { Cctv } from "@/lib/cctvTypes";
import type {
  ApiEnvelope,
  BusPositionsPayload,
  BusStop,
  EmergencyRoom,
  EvStation,
  LibraryItem,
  MedicalPlace,
  Place,
  SearchPayload,
  ShelterItem,
} from "@/lib/types";

const RECENT_KEY = "uiwang.recent";
const RECENT_MAX = 4;

function readRecent(): Place[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    return raw ? (JSON.parse(raw) as Place[]).slice(0, RECENT_MAX) : [];
  } catch {
    return [];
  }
}

type UnifiedHit =
  | {
      kind: "busRoute";
      key: string;
      title: string;
      subtitle: string;
      badge?: string;
      icon: IconName;
      color: string;
      routeId: string;
      routeName: string;
    }
  | {
      kind: "stop";
      key: string;
      title: string;
      subtitle: string;
      badge?: string;
      icon: IconName;
      color: string;
      stop: BusStop;
    }
  | {
      kind: "cctv";
      key: string;
      title: string;
      subtitle: string;
      badge?: string;
      icon: IconName;
      color: string;
      cctv: Cctv;
    }
  | {
      kind: "medical";
      key: string;
      title: string;
      subtitle: string;
      badge?: string;
      icon: IconName;
      color: string;
      place: MedicalPlace;
    }
  | {
      kind: "emergency";
      key: string;
      title: string;
      subtitle: string;
      badge?: string;
      icon: IconName;
      color: string;
      room: EmergencyRoom;
    }
  | {
      kind: "ev";
      key: string;
      title: string;
      subtitle: string;
      badge?: string;
      icon: IconName;
      color: string;
      station: EvStation;
    }
  | {
      kind: "library";
      key: string;
      title: string;
      subtitle: string;
      icon: IconName;
      color: string;
      library: LibraryItem;
    }
  | {
      kind: "shelter";
      key: string;
      title: string;
      subtitle: string;
      icon: IconName;
      color: string;
      shelter: ShelterItem;
    }
  | {
      kind: "dong";
      key: string;
      title: string;
      subtitle: string;
      icon: IconName;
      color: string;
      dongName: string;
    }
  | {
      kind: "landmark";
      key: string;
      title: string;
      subtitle: string;
      icon: IconName;
      color: string;
      landmark: LandmarkItem;
    }
  | {
      kind: "place";
      key: string;
      title: string;
      subtitle: string;
      badge?: string;
      icon: IconName;
      color: string;
      place: Place;
    };

const DONG_NAMES = Object.keys(DONG_BBOX);
const ROUTE_CAT_LABEL: Record<string, string> = {
  city: "시내버스",
  village: "마을버스",
  express: "광역·직행버스",
  airport: "공항버스",
};
const ROUTE_CAT_COLOR: Record<string, string> = {
  city: "#1c7ed6",
  village: "#16a34a",
  express: "#dc2626",
  airport: "#d97706",
};

/**
 * 지도 좌상단에 항상 떠 있는 통합 검색 + 전체 메뉴 허브.
 *
 * - 별도 하단 8칸 도크나 시점 바 없이, 검색창 하나에서 의왕시의 모든 정보
 *   (버스 107개 노선 · 정류소 422곳 · 경기 CCTV 57대 · 진료중 병원/약국 · 응급실 ·
 *   전기차 충전소 · 도서관 · 쉼터 · 행정동 · 명소 · 카카오 장소)를 즉시 찾고
 *   지도로 바로 날아가 상세 카드를 연다.
 * - 검색창을 누르거나 메뉴 버튼을 누르면 8개 상세 정보 시트와 6개 지역 바로가기가
 *   한 번에 펼쳐진다.
 */
export default function UnifiedSearchBar({
  center,
  is3d,
  activeMode,
  liveBusRoutes,
  busStops,
  cctvs,
  medicalPlaces,
  emergencyRooms,
  evStations,
  libraries,
  shelters,
  onResetHome,
  onOpenMode,
  onSelectPreset,
  onTrackBus,
  onSelectStop,
  onSelectCctv,
  onSelectMedical,
  onSelectEmergency,
  onSelectEv,
  onSelectLibrary,
  onSelectShelter,
  onSelectDong,
  onSelectLandmark,
  onPickPlace,
}: {
  center: { lat: number; lng: number };
  is3d: boolean;
  activeMode: ModeId | null;
  liveBusRoutes: BusPositionsPayload[];
  busStops: BusStop[];
  cctvs: Cctv[];
  medicalPlaces: MedicalPlace[];
  emergencyRooms: EmergencyRoom[];
  evStations: EvStation[];
  libraries: LibraryItem[];
  shelters: ShelterItem[];
  onResetHome: () => void;
  onOpenMode: (id: ModeId) => void;
  onSelectPreset: (preset: CameraPreset) => void;
  onTrackBus: (routeId: string, routeName: string) => void;
  onSelectStop: (stop: BusStop) => void;
  onSelectCctv: (cctv: Cctv) => void;
  onSelectMedical: (place: MedicalPlace) => void;
  onSelectEmergency: (room: EmergencyRoom) => void;
  onSelectEv: (station: EvStation) => void;
  onSelectLibrary: (library: LibraryItem) => void;
  onSelectShelter: (shelter: ShelterItem) => void;
  onSelectDong: (name: string) => void;
  onSelectLandmark: (landmark: LandmarkItem) => void;
  onPickPlace: (place: Place) => void;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);
  const [recent, setRecent] = useState<Place[]>([]);
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const openPanel = useCallback(() => {
    setRecent(readRecent());
    setOpen(true);
  }, []);

  // 바깥 클릭 또는 Escape 로 깔끔히 접기
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        inputRef.current?.blur();
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const trimmed = q.trim();
  const dq = useDebounced(trimmed, 280);
  const remoteSearch = useSWR<ApiEnvelope<SearchPayload>>(
    open && dq.length >= 2
      ? `/api/search?q=${encodeURIComponent(dq)}&lat=${center.lat.toFixed(3)}&lng=${center.lng.toFixed(3)}`
      : null,
    swrFetcher,
    { keepPreviousData: true, revalidateOnFocus: false, dedupingInterval: 60_000 },
  );

  // 실시간 운행 중인 버스 대수 맵
  const liveCountByRouteId = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of liveBusRoutes) {
      if (r.positions.length > 0) m.set(r.routeId, r.positions.length);
    }
    return m;
  }, [liveBusRoutes]);

  // 0ms 로컬 통합 검색 + 카카오 장소 병합
  const hits = useMemo<UnifiedHit[]>(() => {
    if (!trimmed) return [];
    const ql = trimmed.toLowerCase();
    const out: UnifiedHit[] = [];

    // 1. 버스 노선 (1글자 숫자 검색부터 즉시 매칭: "1-1", "05", "G3900", "마을")
    const routeMatches = UIWANG_BUS_ROUTES.filter((r) => {
      const nl = r.name.toLowerCase();
      const cat = ROUTE_CAT_LABEL[r.category] ?? "";
      return (
        nl.includes(ql) ||
        (ql === "버스" && (liveCountByRouteId.get(r.id) ?? 0) > 0) ||
        cat.toLowerCase().includes(ql)
      );
    })
      .sort((a, b) => {
        const aExact = a.name.toLowerCase() === ql ? 0 : a.name.toLowerCase().startsWith(ql) ? 1 : 2;
        const bExact = b.name.toLowerCase() === ql ? 0 : b.name.toLowerCase().startsWith(ql) ? 1 : 2;
        if (aExact !== bExact) return aExact - bExact;
        return (liveCountByRouteId.get(b.id) ?? 0) - (liveCountByRouteId.get(a.id) ?? 0);
      })
      .slice(0, 6);

    for (const r of routeMatches) {
      const liveCnt = liveCountByRouteId.get(r.id) ?? 0;
      out.push({
        kind: "busRoute",
        key: `route:${r.id}`,
        title: `${r.name}번 버스`,
        subtitle: ROUTE_CAT_LABEL[r.category] ?? "버스 노선",
        badge: liveCnt > 0 ? `${liveCnt}대 운행` : "경로 보기",
        icon: "bus",
        color: ROUTE_CAT_COLOR[r.category] ?? "#1c7ed6",
        routeId: r.id,
        routeName: r.name,
      });
    }

    // 2. 경기 실시간 CCTV (57대)
    const cctvMatches = cctvs
      .filter(
        (c) =>
          ql === "cctv" ||
          ql === "씨씨티비" ||
          c.name.toLowerCase().includes(ql) ||
          c.road.toLowerCase().includes(ql),
      )
      .slice(0, 5);
    for (const c of cctvMatches) {
      out.push({
        kind: "cctv",
        key: `cctv:${c.id}`,
        title: c.name,
        subtitle: `${c.road} · 실시간 영상`,
        badge: "LIVE",
        icon: "cctv",
        color: "#0284c7",
        cctv: c,
      });
    }

    // 3. 의왕 6개 행정동 & 대표 명소
    for (const d of DONG_NAMES) {
      if (d.includes(trimmed)) {
        out.push({
          kind: "dong",
          key: `dong:${d}`,
          title: d,
          subtitle: "의왕시 행정동 · 인구·생활 정보",
          icon: "mapHome",
          color: "#6d28d9",
          dongName: d,
        });
      }
    }
    for (const lm of LANDMARKS) {
      if (lm.name.toLowerCase().includes(ql) || lm.desc.toLowerCase().includes(ql)) {
        out.push({
          kind: "landmark",
          key: `lm:${lm.name}`,
          title: lm.name,
          subtitle: lm.desc,
          icon: "landmark",
          color: "#7c3aed",
          landmark: lm,
        });
      }
    }

    // 4. 버스 정류소 (422곳)
    if (trimmed.length >= 2) {
      const stopMatches = busStops
        .filter(
          (s) =>
            s.name.toLowerCase().includes(ql) ||
            (s.mobileNo && s.mobileNo.includes(trimmed)),
        )
        .slice(0, 5);
      for (const s of stopMatches) {
        out.push({
          kind: "stop",
          key: `stop:${s.stationId}`,
          title: s.name,
          subtitle: s.routes?.length
            ? `정류소 ${s.mobileNo || ""} · ${s.routes.slice(0, 4).join(", ")}`
            : `버스 정류소 ${s.mobileNo || ""}`,
          badge: "정류소",
          icon: "bus",
          color: "#0284c7",
          stop: s,
        });
      }
    }

    // 5. 응급실 & 진료중 병원·약국
    if (trimmed.length >= 2) {
      for (const er of emergencyRooms) {
        if (
          ql.includes("응급") ||
          er.name.toLowerCase().includes(ql) ||
          er.address.toLowerCase().includes(ql)
        ) {
          out.push({
            kind: "emergency",
            key: `er:${er.id}`,
            title: er.name,
            subtitle: er.address || "응급실",
            badge: er.beds != null ? `${er.beds}병상` : "응급실",
            icon: "medical",
            color: "#dc2626",
            room: er,
          });
        }
      }
      const medMatches = medicalPlaces
        .filter(
          (m) =>
            m.lat != null &&
            m.lng != null &&
            (ql.includes("병원") ||
              ql.includes("약국") ||
              m.name.toLowerCase().includes(ql) ||
              m.address.toLowerCase().includes(ql)),
        )
        .slice(0, 4);
      for (const m of medMatches) {
        out.push({
          kind: "medical",
          key: `med:${m.id}`,
          title: m.name,
          subtitle: m.address || (m.kind === "pharmacy" ? "약국" : "병·의원"),
          badge: m.openNow ? "진료중" : undefined,
          icon: "medical",
          color: m.kind === "pharmacy" ? "#16a34a" : "#e03131",
          place: m,
        });
      }
    }

    // 6. 전기차 충전소 · 도서관 · 쉼터
    if (trimmed.length >= 2) {
      const evMatches = evStations
        .filter(
          (e) =>
            ql.includes("충전") ||
            ql === "ev" ||
            e.name.toLowerCase().includes(ql) ||
            e.address.toLowerCase().includes(ql),
        )
        .slice(0, 3);
      for (const e of evMatches) {
        out.push({
          kind: "ev",
          key: `ev:${e.id}`,
          title: e.name,
          subtitle: e.address || "전기차 충전소",
          badge: e.available > 0 ? `${e.available}기 가능` : "사용중",
          icon: "zap",
          color: "#16a34a",
          station: e,
        });
      }

      const libMatches = libraries
        .filter(
          (l) =>
            l.lat != null &&
            l.lng != null &&
            (ql.includes("도서관") || l.name.toLowerCase().includes(ql)),
        )
        .slice(0, 3);
      for (const l of libMatches) {
        out.push({
          kind: "library",
          key: `lib:${l.id}`,
          title: l.name,
          subtitle: l.address || "공공도서관",
          icon: "landmark",
          color: "#7c3aed",
          library: l,
        });
      }

      const shelterMatches = shelters
        .filter(
          (s) =>
            ql.includes("쉼터") ||
            ql.includes("대피") ||
            s.name.toLowerCase().includes(ql),
        )
        .slice(0, 3);
      for (const s of shelterMatches) {
        out.push({
          kind: "shelter",
          key: `sh:${s.id}`,
          title: s.name,
          subtitle: s.address || "의왕시 쉼터",
          icon: "shield",
          color: "#2563eb",
          shelter: s,
        });
      }
    }

    // 7. 카카오 의왕시 장소 검색 결과
    const remotePlaces = remoteSearch.data?.data.places ?? [];
    for (const p of remotePlaces.slice(0, 6)) {
      out.push({
        kind: "place",
        key: `place:${p.id}`,
        title: p.name,
        subtitle: p.roadAddress || p.address || p.categoryName,
        badge: formatDistance(p.distance) || undefined,
        icon: "map",
        color: "#c84600",
        place: p,
      });
    }

    return out.slice(0, 14);
  }, [
    trimmed,
    liveCountByRouteId,
    cctvs,
    busStops,
    emergencyRooms,
    medicalPlaces,
    evStations,
    libraries,
    shelters,
    remoteSearch.data,
  ]);

  const safeIdx = hits.length > 0 ? Math.min(activeIdx, hits.length - 1) : -1;

  const activateHit = useCallback(
    (hit: UnifiedHit) => {
      switch (hit.kind) {
        case "busRoute":
          onTrackBus(hit.routeId, hit.routeName);
          break;
        case "stop":
          onSelectStop(hit.stop);
          break;
        case "cctv":
          onSelectCctv(hit.cctv);
          break;
        case "medical":
          onSelectMedical(hit.place);
          break;
        case "emergency":
          onSelectEmergency(hit.room);
          break;
        case "ev":
          onSelectEv(hit.station);
          break;
        case "library":
          onSelectLibrary(hit.library);
          break;
        case "shelter":
          onSelectShelter(hit.shelter);
          break;
        case "dong":
          onSelectDong(hit.dongName);
          break;
        case "landmark":
          onSelectLandmark(hit.landmark);
          break;
        case "place":
          pushRecent(hit.place);
          onPickPlace(hit.place);
          break;
      }
      setOpen(false);
      inputRef.current?.blur();
    },
    [
      onTrackBus,
      onSelectStop,
      onSelectCctv,
      onSelectMedical,
      onSelectEmergency,
      onSelectEv,
      onSelectLibrary,
      onSelectShelter,
      onSelectDong,
      onSelectLandmark,
      onPickPlace,
    ],
  );

  return (
    <div
      ref={wrapRef}
      className="pointer-events-auto relative min-w-0 flex-1 sm:w-[396px] sm:flex-none sm:shrink-0"
    >
      {/* 메인 통합 검색 바 */}
      <div className="glass flex h-11 items-center gap-1.5 rounded-[var(--radius-full)] pl-1.5 pr-1.5 focus-within:ring-2 focus-within:ring-[var(--brand)] sm:h-12">
        <button
          type="button"
          onClick={() => {
            setQ("");
            setOpen(false);
            onResetHome();
          }}
          title="의왕 3D 처음 화면으로"
          className="flex shrink-0 items-center gap-1 rounded-[var(--radius-full)] py-0.5 pl-0.5 pr-1 transition hover:bg-[var(--surface-2)]"
        >
          <Logo size={28} />
          <span className="hidden text-[13.5px] font-extrabold tracking-tight sm:inline">의왕</span>
          <span className="rounded-full border border-[var(--ink)] bg-[var(--brand-2)] px-1 py-0.5 text-[9.5px] font-black leading-none text-[#23201c]">
            {is3d ? "3D" : "2D"}
          </span>
        </button>

        <span className="h-5 w-[1.5px] shrink-0 rounded-full bg-[var(--border)]" aria-hidden />

        <span className="shrink-0 text-[var(--text-muted)]" aria-hidden>
          <Icon name="search" size={16} />
        </span>

        <input
          ref={inputRef}
          value={q}
          type="text"
          role="searchbox"
          inputMode="search"
          enterKeyHint="search"
          aria-label="의왕시 통합 검색 (버스·정류소·CCTV·병원·장소)"
          placeholder="버스·정류소·CCTV·병원·장소 검색"
          onFocus={openPanel}
          onChange={(e) => {
            setQ(e.target.value);
            setActiveIdx(0);
            if (!open) openPanel();
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" && hits.length > 0) {
              e.preventDefault();
              setActiveIdx((i) => (i + 1) % hits.length);
            } else if (e.key === "ArrowUp" && hits.length > 0) {
              e.preventDefault();
              setActiveIdx((i) => (i - 1 + hits.length) % hits.length);
            } else if (e.key === "Enter" && safeIdx >= 0 && hits[safeIdx]) {
              e.preventDefault();
              activateHit(hits[safeIdx]);
            }
          }}
          className="min-w-0 flex-1 bg-transparent text-[14.5px] font-medium text-[var(--text)] placeholder:text-[var(--text-faint)] outline-none"
        />

        {q && (
          <button
            type="button"
            onClick={() => {
              setQ("");
              setActiveIdx(0);
              inputRef.current?.focus();
            }}
            aria-label="검색어 지우기"
            className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-2)]"
          >
            <Icon name="close" size={14} />
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            if (open && !trimmed) {
              setOpen(false);
            } else {
              setQ("");
              openPanel();
            }
          }}
          aria-expanded={open}
          aria-label="전체 정보 메뉴 열기"
          title="전체 정보 메뉴 · 지역 바로가기"
          className={`press flex h-8 shrink-0 items-center gap-1 rounded-[var(--radius-full)] px-2.5 text-[11.5px] font-extrabold transition ${
            open || activeMode
              ? "border border-[var(--ink)] bg-[var(--brand-2)] text-[#23201c]"
              : "bg-[var(--surface-2)] text-[var(--text)] hover:bg-[var(--surface-3)]"
          }`}
        >
          <Icon name="layers" size={14} />
          <span>메뉴</span>
        </button>
      </div>

      {/* 통합 검색 결과 / 빠른 탐색 드롭다운 */}
      {open && (
        <div className="glass pop-in thin-scroll absolute inset-x-0 top-[calc(100%+6px)] z-50 max-h-[min(70dvh,520px)] overflow-y-auto overscroll-contain rounded-[var(--radius-xl)] p-2.5">
          {trimmed ? (
            hits.length > 0 ? (
              <div className="space-y-0.5">
                <p className="px-2 pb-1 text-[11px] font-extrabold text-[var(--text-faint)]">
                  통합 검색 결과 {hits.length}건
                  {remoteSearch.isLoading ? " · 장소 조회 중…" : ""}
                </p>
                {hits.map((h, i) => (
                  <button
                    key={h.key}
                    type="button"
                    onClick={() => activateHit(h)}
                    className={`flex w-full items-center gap-2.5 rounded-[var(--radius)] px-2.5 py-2 text-left transition ${
                      i === safeIdx ? "bg-[var(--surface-2)]" : "hover:bg-[var(--surface-2)]"
                    }`}
                  >
                    <span
                      className="grid h-8 w-8 shrink-0 place-items-center rounded-xl"
                      style={{ background: `${h.color}18`, color: h.color }}
                      aria-hidden
                    >
                      <Icon name={h.icon} size={16} strokeWidth={2.1} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-bold text-[var(--text)]">
                        {h.title}
                      </span>
                      <span className="block truncate text-[11.5px] text-[var(--text-muted)]">
                        {h.subtitle}
                      </span>
                    </span>
                    {"badge" in h && h.badge && (
                      <span
                        className="shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-extrabold"
                        style={
                          h.badge === "LIVE"
                            ? { background: "#dc2626", color: "#ffffff" }
                            : { background: "var(--surface-3)", color: "var(--text)" }
                        }
                      >
                        {h.badge}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            ) : remoteSearch.isLoading ? (
              <p className="px-3 py-4 text-center text-[13px] font-semibold text-[var(--text-muted)]">
                의왕시 전체 정보에서 찾는 중…
              </p>
            ) : (
              <p className="px-3 py-4 text-center text-[13px] font-semibold text-[var(--text-muted)]">
                &ldquo;{trimmed}&rdquo; 에 맞는 버스·정류소·CCTV·장소가 없습니다.
              </p>
            )
          ) : (
            <div className="space-y-3 p-0.5">
              {/* 1. 상세 정보 패널 1-탭 열기 */}
              <div>
                <p className="mb-1.5 px-1 text-[11px] font-extrabold text-[var(--text-faint)]">
                  의왕 정보 자세히 보기
                </p>
                <div className="grid grid-cols-4 gap-1.5">
                  {MODES.map((m) => {
                    const spec = MODE_ICON[m.id];
                    const on = activeMode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          onOpenMode(m.id);
                          setOpen(false);
                        }}
                        className={`press flex flex-col items-center justify-center gap-1 rounded-[var(--radius)] border px-1 py-2 text-center transition ${
                          on
                            ? "border-[var(--ink)] text-[#23201c] shadow-[var(--shadow-sm)]"
                            : "border-[var(--border)] bg-[var(--surface-2)]/60 hover:border-[var(--ink)]"
                        }`}
                        style={on ? { background: m.tint } : undefined}
                      >
                        <span
                          className="grid h-7 w-7 place-items-center rounded-lg"
                          style={{
                            color: on ? "#23201c" : spec.color,
                            background: on ? "rgba(255,255,255,0.72)" : `${spec.color}18`,
                          }}
                          aria-hidden
                        >
                          <Icon name={spec.name} size={16} strokeWidth={2} />
                        </span>
                        <span className="whitespace-nowrap text-[11px] font-extrabold leading-none">
                          {m.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. 주요 지역 1-탭 이동 */}
              <div>
                <p className="mb-1.5 px-1 text-[11px] font-extrabold text-[var(--text-faint)]">
                  지역 빠른 이동
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {CAMERA_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        onSelectPreset(preset);
                        setOpen(false);
                      }}
                      className="press inline-flex items-center gap-1 rounded-[var(--radius-full)] border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1 text-[11.5px] font-bold text-[var(--text)] hover:border-[var(--ink)]"
                    >
                      <Icon
                        name={PRESET_ICON[preset.id] ?? "map"}
                        size={13}
                        className="text-[var(--brand)]"
                      />
                      <span>{preset.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* 3. 최근 본 곳 */}
              {recent.length > 0 && (
                <div>
                  <p className="mb-1 px-1 text-[11px] font-extrabold text-[var(--text-faint)]">
                    최근 본 곳
                  </p>
                  <div className="space-y-0.5">
                    {recent.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          onPickPlace(p);
                          setOpen(false);
                        }}
                        className="flex w-full items-center gap-2 rounded-[var(--radius)] px-2 py-1.5 text-left text-[12.5px] hover:bg-[var(--surface-2)]"
                      >
                        <Icon name="map" size={14} className="shrink-0 text-[var(--brand)]" />
                        <span className="truncate font-bold">{p.name}</span>
                        <span className="ml-auto truncate text-[11px] text-[var(--text-faint)]">
                          {p.roadAddress || p.address}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <p className="px-1 text-[11px] text-[var(--text-faint)]">
                지도 위 버스·정류소·CCTV·병원·건물을 직접 눌러 바로 조회할 수 있습니다.
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
