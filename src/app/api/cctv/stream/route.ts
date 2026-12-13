import { ok, fail } from "@/lib/fetcher";
import { fetchUiwangGitsCctvs, resolveGitsStream } from "@/lib/gitsCctv";
import type { CctvStreamPayload } from "@/lib/cctvTypes";

export const dynamic = "force-dynamic";

/**
 * 경기도교통정보센터(GITS) 실시간 HLS(.m3u8) CCTV 스트림 주소 조회.
 *
 * - 허용된 의왕시 카메라 목록에 있는 id 만 조회한다 (임의 ID SSRF 방지).
 * - 서명된 HLS 주소는 120분 유효하며, 서버 L1+L2(15분) + CDN(60초) 2중 캐시로
 *   다중 접속 시에도 경기도교통정보센터 호출을 최소화한다.
 */
const CACHE_SEC = 60;

const EMPTY: CctvStreamPayload = {
  id: "",
  name: "",
  road: "",
  streamUrl: "",
  format: "hls",
  provider: "",
  popupUrl: "",
};

export async function GET(req: Request) {
  const id = (new URL(req.url).searchParams.get("id") ?? "").trim();
  if (!id) return fail(EMPTY, "카메라 ID가 없습니다.");

  const cameras = await fetchUiwangGitsCctvs();
  const cam = cameras.find((c) => c.id === id || c.gitsId === id);
  if (!cam) return fail(EMPTY, "의왕시 CCTV 목록에서 해당 카메라를 찾지 못했습니다.");

  try {
    const stream = await resolveGitsStream(cam);
    return ok(stream, undefined, CACHE_SEC, 120);
  } catch (e) {
    console.error("[cctv:stream]", id, e);
    return fail(
      {
        ...EMPTY,
        id: cam.id,
        name: cam.name,
        road: cam.road,
        popupUrl: cam.gitsId
          ? `https://gits.gg.go.kr/web/popup/webCctvPopup.do?cctvId=${encodeURIComponent(cam.gitsId)}`
          : "https://gits.gg.go.kr/web/trafficInfo/webMapInfo.do?opt=3",
      },
      "경기교통정보센터 실시간 영상을 일시적으로 불러오지 못했습니다.",
    );
  }
}
