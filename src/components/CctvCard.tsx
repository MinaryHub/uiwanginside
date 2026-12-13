"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Icon from "@/components/Icon";
import type { Cctv, CctvStreamPayload } from "@/lib/cctvTypes";
import type { ApiEnvelope } from "@/lib/types";

/**
 * 경기도교통정보센터(GITS) 실시간 도로 CCTV 플레이어 카드.
 *
 * - /api/cctv/stream 에서 서명된 HTTPS HLS(.m3u8) 주소를 받아
 *   Safari/iOS 는 네이티브 <video>, Chrome/Firefox/Android 는 hls.js(동적 로드)로
 *   실시간 동영상을 바로 재생한다.
 * - 특정 카메라 점검 등으로 스트림이 잠시 끊겨도 경기교통정보센터 공식 팝업 및
 *   카카오맵 현장 보기를 1-탭으로 제공한다.
 */
export default function CctvCard({ cctv, onClose }: { cctv: Cctv; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<"loading" | "playing" | "error">("loading");
  const [provider, setProvider] = useState<string>("경기도교통정보센터");
  const [popupUrl, setPopupUrl] = useState<string>(
    cctv.gitsId
      ? `https://gits.gg.go.kr/web/popup/webCctvPopup.do?cctvId=${encodeURIComponent(cctv.gitsId)}`
      : "https://gits.gg.go.kr/web/trafficInfo/webMapInfo.do?opt=3",
  );
  const [errorMsg, setErrorMsg] = useState<string>("");

  const reload = useCallback(() => {
    setState("loading");
    setErrorMsg("");
    setAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    const ctrl = new AbortController();
    let hlsInstance: { destroy: () => void } | null = null;
    const videoEl = videoRef.current;

    const handlePlaying = () => {
      if (!ctrl.signal.aborted) setState("playing");
    };
    const handleVideoError = () => {
      if (!ctrl.signal.aborted) {
        setErrorMsg("카메라 영상이 일시 점검 중이거나 연결이 지연되고 있습니다.");
        setState("error");
      }
    };

    if (videoEl) {
      videoEl.addEventListener("playing", handlePlaying);
      videoEl.addEventListener("loadeddata", handlePlaying);
      videoEl.addEventListener("error", handleVideoError);
    }

    (async () => {
      try {
        const qs =
          attempt > 0
            ? `id=${encodeURIComponent(cctv.id)}&r=${attempt}`
            : `id=${encodeURIComponent(cctv.id)}`;
        const res = await fetch(`/api/cctv/stream?${qs}`, {
          signal: ctrl.signal,
          ...(attempt > 0 ? { cache: "no-store" as const } : {}),
        });
        const env = (await res.json()) as ApiEnvelope<CctvStreamPayload>;
        if (ctrl.signal.aborted) return;

        if (env.data?.popupUrl) setPopupUrl(env.data.popupUrl);
        if (!env.ok || !env.data?.streamUrl) {
          setErrorMsg(env.notice || "실시간 CCTV 스트림을 불러오지 못했습니다.");
          setState("error");
          return;
        }

        if (env.data.provider) setProvider(env.data.provider);
        const video = videoRef.current;
        if (!video) return;

        const streamUrl = env.data.streamUrl;

        if (env.data.format === "mp4") {
          video.src = streamUrl;
          await video.play().catch(() => {});
          return;
        }

        // Chrome / Firefox / Edge / Desktop Safari / Android — hls.js(MSE) 우선.
        // 일부 Chromium 계열은 canPlayType("application/vnd.apple.mpegurl") 에 "maybe" 를
        // 반환하면서도 네이티브 재생이 실패(MEDIA_ERR_SRC_NOT_SUPPORTED)하므로 hls.js 를 먼저 쓴다.
        const HlsMod = await import("hls.js");
        if (ctrl.signal.aborted) return;
        const Hls = HlsMod.default;
        if (Hls.isSupported()) {
          const hls = new Hls({
            lowLatencyMode: true,
            enableWorker: true,
            backBufferLength: 10,
            maxBufferLength: 12,
          });
          hlsInstance = hls;
          let recovered = false;
          hls.on(Hls.Events.MANIFEST_PARSED, () => {
            if (!ctrl.signal.aborted) {
              video.play().catch(() => {});
            }
          });
          hls.on(Hls.Events.ERROR, (_ev, data) => {
            if (!data.fatal || ctrl.signal.aborted) return;
            if (!recovered && data.type === Hls.ErrorTypes.MEDIA_ERROR) {
              recovered = true;
              hls.recoverMediaError();
              return;
            }
            hls.destroy();
            hlsInstance = null;
            setErrorMsg("카메라 실시간 스트림 연결이 끊어졌습니다. 다시 시도해 주세요.");
            setState("error");
          });
          hls.loadSource(streamUrl);
          hls.attachMedia(video);
          return;
        }

        // iOS Safari 등 MSE 미지원 환경은 네이티브 HLS 로 재생
        if (video.canPlayType("application/vnd.apple.mpegurl")) {
          video.src = streamUrl;
          await video.play().catch(() => {});
          return;
        }

        setErrorMsg("이 브라우저에서는 실시간 HLS 영상 재생을 지원하지 않습니다.");
        setState("error");
      } catch {
        if (!ctrl.signal.aborted) {
          setErrorMsg("경기교통정보센터 실시간 영상에 연결하지 못했습니다.");
          setState("error");
        }
      }
    })();

    return () => {
      ctrl.abort();
      if (hlsInstance) {
        hlsInstance.destroy();
        hlsInstance = null;
      }
      if (videoEl) {
        videoEl.removeEventListener("playing", handlePlaying);
        videoEl.removeEventListener("loadeddata", handlePlaying);
        videoEl.removeEventListener("error", handleVideoError);
        videoEl.pause();
        videoEl.removeAttribute("src");
        videoEl.load();
      }
    };
  }, [cctv.id, attempt]);

  const kakaoCctvUrl = `https://map.kakao.com/link/map/${encodeURIComponent(
    `${cctv.road ? `[${cctv.road}] ` : ""}${cctv.name} CCTV`,
  )},${cctv.lat},${cctv.lng}`;

  return (
    <div className="pop-in absolute inset-x-3 bottom-[calc(var(--dock-h)+14px)] z-40 mx-auto max-w-[440px] overflow-hidden rounded-[var(--radius-xl)] border-2 border-[var(--ink)] bg-[var(--surface)] shadow-[var(--shadow-lg)]">
      <div className="flex items-center gap-2 px-3 py-2">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[var(--radius)] bg-sky-500/15 text-sky-600 dark:text-sky-400">
          <Icon name="cctv" size={17} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <p className="truncate text-[length:var(--text-sm)] font-bold">{cctv.name}</p>
            {state === "playing" && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-red-600 px-1.5 py-0.5 text-[9px] font-black tracking-wide text-white">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" aria-hidden />
                LIVE
              </span>
            )}
          </div>
          {cctv.road && (
            <p className="truncate text-[length:var(--text-2xs)] text-[var(--text-muted)]">
              {cctv.road}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={reload}
          aria-label="다시 연결"
          title="다시 연결"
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

      <div className="relative bg-slate-950" style={{ aspectRatio: "16 / 10" }}>
        <video
          ref={videoRef}
          autoPlay
          muted
          playsInline
          controls
          className="h-full w-full object-contain"
        />

        {state === "loading" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/75 text-[length:var(--text-xs)] font-semibold text-white/90">
            <Icon name="cctv" size={24} className="animate-pulse text-sky-400" />
            <span>경기교통정보센터 실시간 영상 연결 중…</span>
          </div>
        )}

        {state === "error" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-950/92 px-4 text-center text-white">
            <Icon name="cctv" size={26} className="text-sky-400" />
            <p className="max-w-[320px] break-keep text-[12px] leading-relaxed text-slate-200">
              {errorMsg || "실시간 CCTV 영상을 불러올 수 없습니다."}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              <a
                href={popupUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="press inline-flex items-center gap-1 rounded-[var(--radius-full)] bg-sky-500 px-3 py-1.5 text-[11px] font-bold text-slate-950 shadow-sm hover:bg-sky-400"
              >
                <span>경기교통 CCTV 원본 보기</span>
                <Icon name="externalLink" size={12} />
              </a>
              <a
                href={kakaoCctvUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="press inline-flex items-center gap-1 rounded-[var(--radius-full)] border border-white/25 bg-white/10 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-white/20"
              >
                <span>카카오맵 위치</span>
                <Icon name="externalLink" size={12} />
              </a>
            </div>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between gap-2 px-3 py-1.5 text-[length:var(--text-2xs)] text-[var(--text-faint)]">
        <span className="truncate">
          {provider.includes("경기도교통정보센터") ? provider : `경기도교통정보센터 · ${provider}`}
        </span>
        <a
          href={popupUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex shrink-0 items-center gap-0.5 font-semibold text-sky-600 hover:underline dark:text-sky-400"
        >
          <span>원본</span>
          <Icon name="externalLink" size={11} />
        </a>
      </div>
    </div>
  );
}
