"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Icon from "@/components/Icon";
import type { Cctv } from "@/lib/cctvTypes";

/**
 * 도로 CCTV 한 대.
 *
 * 원본 정지영상은 http 로만 열려 서버가 중계한다.
 * 국가교통정보센터(ITS)가 클라우드 서버(Vercel) 접속을 일시 차단해 직접
 * 이미지를 받지 못하는 경우에도, 사용자가 한국 네트워크 브라우저에서 즉시
 * 현장 영상을 볼 수 있도록 공식 CCTV 뷰어 바로가기를 함께 제공한다.
 */
const REFRESH_MS = 10_000;

export default function CctvCard({ cctv, onClose }: { cctv: Cctv; onClose: () => void }) {
  /** 주소를 바꿔야 다시 받아온다 */
  const [stamp, setStamp] = useState(() => Date.now());
  const [shownSrc, setShownSrc] = useState<string | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const [reason, setReason] = useState<string>("");
  const [live, setLive] = useState(() => (typeof document === "undefined" ? true : !document.hidden));
  const objectUrlRef = useRef<string | null>(null);

  const reload = useCallback(() => {
    setState("loading");
    setStamp(Date.now());
  }, []);

  // 언마운트 시 ObjectURL 메모리 해제
  useEffect(() => {
    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
    };
  }, []);

  // 화면을 보고 있지 않으면 받아올 이유가 없다. 다시 돌아오면 재개한다.
  useEffect(() => {
    const onVis = () => {
      const visible = !document.hidden;
      setLive(visible);
      if (visible) setStamp(Date.now());
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  useEffect(() => {
    if (!live || state === "error") return;
    const t = setInterval(() => setStamp(Date.now()), REFRESH_MS);
    return () => clearInterval(t);
  }, [live, state]);

  // 다음 프레임을 미리 받아온 뒤 바꿔치기해 10초마다 검게 깜빡이는 현상을 없앤다
  useEffect(() => {
    const ctrl = new AbortController();
    const nextUrl = `/api/cctv/image?id=${encodeURIComponent(cctv.id)}&t=${stamp}`;

    (async () => {
      try {
        const res = await fetch(nextUrl, { signal: ctrl.signal, cache: "no-store" });
        if (!res.ok) {
          const hdrReason = res.headers.get("x-cctv-reason") ?? "";
          if (!ctrl.signal.aborted) {
            setReason(hdrReason);
            setState("error");
          }
          return;
        }
        const blob = await res.blob();
        if (ctrl.signal.aborted) return;
        const objUrl = URL.createObjectURL(blob);
        const prev = objectUrlRef.current;
        objectUrlRef.current = objUrl;
        setShownSrc(objUrl);
        setReason("");
        setState("ok");
        if (prev) URL.revokeObjectURL(prev);
      } catch {
        if (!ctrl.signal.aborted) {
          setReason("network");
          setState("error");
        }
      }
    })();

    return () => {
      ctrl.abort();
    };
  }, [cctv.id, stamp]);

  const kakaoCctvUrl = `https://map.kakao.com/link/map/${encodeURIComponent(
    `${cctv.road ? `[${cctv.road}] ` : ""}${cctv.name} CCTV`,
  )},${cctv.lat},${cctv.lng}`;
  const gitsCctvUrl = "https://gits.gg.go.kr/web/trafficInfo/webMapInfo.do?opt=3";
  const itsMapUrl = "https://www.its.go.kr/map/traffic";

  const errorMessage =
    reason === "its-blocked"
      ? "국가교통정보센터(ITS)가 클라우드 서버 접속을 일시 제한해 앱 내 직접 수신이 지연되고 있습니다."
      : reason === "missing-key"
        ? "ITS 인증키가 설정되지 않아 직접 영상을 불러올 수 없습니다."
        : "지금은 CCTV 정지영상을 직접 불러올 수 없습니다.";

  return (
    <div className="pop-in absolute inset-x-3 bottom-[calc(var(--dock-h)+14px)] z-40 mx-auto max-w-[440px] overflow-hidden rounded-[var(--radius-xl)] border-2 border-[var(--ink)] bg-[var(--surface)] shadow-[var(--shadow-lg)]">
      <div className="flex items-center gap-2 px-3 py-2">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[var(--radius)] bg-sky-500/15 text-sky-600 dark:text-sky-400">
          <Icon name="cctv" size={17} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[length:var(--text-sm)] font-bold">{cctv.name}</p>
          {cctv.road && (
            <p className="truncate text-[length:var(--text-2xs)] text-[var(--text-muted)]">
              {cctv.road}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={reload}
          aria-label="지금 다시 받기"
          title="지금 다시 받기"
          className="press grid h-11 w-11 shrink-0 place-items-center rounded-[var(--radius-full)] text-[var(--text-muted)] transition hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
        >
          <Icon name="refresh" size={18} />
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="닫기"
          className="press grid h-11 w-11 shrink-0 place-items-center rounded-[var(--radius-full)] text-[var(--text-muted)] transition hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
        >
          <Icon name="close" size={18} />
        </button>
      </div>

      <div className="relative bg-slate-950" style={{ aspectRatio: "3 / 2" }}>
        {shownSrc && (
          <>
            {/* 서버가 중계하는 Blob URL이라 next/image 최적화 대상이 아니다 */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={shownSrc}
              alt={`${cctv.name} 도로 상황`}
              className="h-full w-full object-contain"
            />
          </>
        )}
        {state === "loading" && (
          <div
            className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-[length:var(--text-xs)] font-semibold text-white/90"
            style={shownSrc ? { background: "rgba(0,0,0,0.45)" } : undefined}
          >
            <Icon name="cctv" size={24} className="animate-pulse text-sky-400" />
            <span>실시간 영상 연결 중…</span>
          </div>
        )}
        {state === "error" && (
          <div
            className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-4 text-center text-white"
            style={{ background: shownSrc ? "rgba(15,23,42,0.82)" : "rgba(15,23,42,0.96)" }}
          >
            <Icon name="cctv" size={26} className="text-sky-400" />
            <p className="max-w-[320px] break-keep text-[12px] leading-relaxed text-slate-200">
              {errorMessage}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              <a
                href={kakaoCctvUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="press inline-flex items-center gap-1 rounded-[var(--radius-full)] bg-sky-500 px-3 py-1.5 text-[11px] font-bold text-slate-950 shadow-sm hover:bg-sky-400"
              >
                <span>카카오맵 현장 CCTV</span>
                <Icon name="externalLink" size={12} />
              </a>
              <a
                href={gitsCctvUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="press inline-flex items-center gap-1 rounded-[var(--radius-full)] border border-white/25 bg-white/10 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-white/20"
              >
                <span>경기교통 CCTV</span>
                <Icon name="externalLink" size={12} />
              </a>
              <a
                href={itsMapUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="press inline-flex items-center gap-1 rounded-[var(--radius-full)] border border-white/25 bg-white/10 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-white/20"
              >
                <span>ITS 바로가기</span>
                <Icon name="externalLink" size={12} />
              </a>
            </div>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between gap-2 px-3 py-1.5 text-[length:var(--text-2xs)] text-[var(--text-faint)]">
        <span>
          {state === "ok"
            ? `${REFRESH_MS / 1000}초마다 자동 갱신 · 국가교통정보센터 정지영상`
            : "모바일·PC 브라우저에서 위 공식 뷰어로 실시간 CCTV 확인 가능"}
        </span>
      </div>
    </div>
  );
}
