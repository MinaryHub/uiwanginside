export const dynamic = "force-dynamic";

/**
 * 지금 도는 것이 어느 버전·커밋인지 — 화면 구석 배지와 같은 값.
 *
 * 값은 next.config.ts 가 빌드 때 박는다 (Vercel 의 VERCEL_GIT_COMMIT_SHA).
 * 커밋 해시만 내보낸다. 그것만으로는 저장소에 닿을 수 없고, 무엇이 도는지
 * 아는 것이 숨기는 것보다 쓸모 있다.
 */
export function GET() {
  return Response.json(
    {
      version: process.env.NEXT_PUBLIC_APP_VERSION ?? "unknown",
      sha: process.env.NEXT_PUBLIC_BUILD_SHA ?? "unknown",
      builtAt: process.env.NEXT_PUBLIC_BUILT_AT ?? "unknown",
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
