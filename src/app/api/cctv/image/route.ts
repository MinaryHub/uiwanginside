import { after } from "next/server";
import { timedFetch } from "@/lib/fetcher";
import { resolveCctvUrl } from "@/lib/cctv";

export const dynamic = "force-dynamic";

const ALLOWED_IMAGE_TYPES = /^image\/(jpeg|jpg|png|webp|gif)(;|$)/i;

function errResp(body: string, status: number, reason: string) {
  return new Response(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Cctv-Reason": reason,
    },
  });
}

/**
 * CCTV 정지영상 중계.
 *
 * 원본은 http 로만 열려 https 페이지에서 브라우저가 막는다. 서버가
 * 대신 받아 넘긴다.
 *
 * 받는 것은 id 뿐이다. 주소를 받아 그대로 열어주면 남의 서버를 우리
 * 이름으로 두드리는 통로가 된다. id 는 우리 목록에 있어야만 하고,
 * 없으면 404 다.
 */
export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return errResp("id required", 400, "bad-request");

  try {
    const { url, reason } = await resolveCctvUrl(id, (work) => after(work));
    if (!url) {
      if (reason === "not-found") return errResp("not found", 404, "not-found");
      return errResp(reason, 503, reason);
    }

    const res = await timedFetch(url, { redirect: "error" }, 8_000);
    if (!res.ok || !res.body) return errResp("upstream error", 502, "upstream-error");

    const type = res.headers.get("content-type") ?? "";
    // SVG 등 실행 가능한 형식을 차단하고 래스터 이미지만 허용한다
    if (!ALLOWED_IMAGE_TYPES.test(type)) return errResp("not an image", 502, "upstream-error");

    return new Response(res.body, {
      headers: {
        "Content-Type": type,
        "X-Content-Type-Options": "nosniff",
        // 몇 초 사이 여러 사람이 같은 카메라를 봐도 원본은 한 번만 두드린다
        "Cache-Control": "public, max-age=0, s-maxage=10, stale-while-revalidate=20",
      },
    });
  } catch (e) {
    console.error("[cctv:image]", e);
    return errResp("fetch failed", 502, "upstream-error");
  }
}
