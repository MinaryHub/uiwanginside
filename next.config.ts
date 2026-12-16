import type { NextConfig } from "next";
import { execSync } from "node:child_process";
import pkg from "./package.json";

/**
 * 화면 구석에 작게 찍을 빌드 버전.
 *
 * 커밋은 도커 빌드 인자(GIT_SHA) → Vercel(VERCEL_GIT_COMMIT_SHA) → 로컬 git
 * 순으로 찾는다. 도커 빌드 컨텍스트에는 .git 이 없어(.dockerignore) git 을
 * 부를 수 없으므로 인자가 먼저다.
 */
function buildSha(): string {
  const fromEnv = process.env.GIT_SHA ?? process.env.VERCEL_GIT_COMMIT_SHA;
  if (fromEnv && fromEnv !== "unknown") return fromEnv.slice(0, 7);
  try {
    return execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] })
      .toString()
      .trim();
  } catch {
    return "dev";
  }
}

const nextConfig: NextConfig = {
  // 클라이언트 번들에 빌드 시점 값으로 박힌다
  env: {
    NEXT_PUBLIC_APP_VERSION: pkg.version,
    NEXT_PUBLIC_BUILD_SHA: buildSha(),
    NEXT_PUBLIC_BUILT_AT: process.env.BUILT_AT && process.env.BUILT_AT !== "unknown"
      ? process.env.BUILT_AT
      : new Date().toISOString(),
  },
  /**
   * 자체 호스팅(라즈베리파이)용 산출물.
   *
   * 실행에 필요한 파일과 의존성만 .next/standalone 에 모아 준다 —
   * node_modules 전체(수백 MB)를 파이로 옮기지 않아도 되고, 컨테이너
   * 이미지도 그만큼 작아진다. `node server.js` 로 그대로 실행된다.
   *
   * Vercel 에서는 끈다. Vercel 은 함수를 스스로 묶으므로 standalone 이
   * 필요 없고, Vercel 의 새 Next.js 어댑터(NEXT_ENABLE_ADAPTER=1)와 함께
   * 쓰면 standalone 복사 단계가 .next/next-server.js.nft.json 을 찾다가
   * ENOENT 로 빌드가 죽는다 (2026-11, Vercel CLI 65.15.0 · Next 16.3.0).
   * Vercel 은 빌드 때 VERCEL=1 을 넣는다. GitHub 의 도커 빌드에는 없다.
   */
  output: process.env.VERCEL ? undefined : "standalone",
  /**
   * 옛 주소(uiwanginside.vercel.app)로 들어온 요청과 이미 쌓인 색인을
   * 정본 도메인으로 넘긴다. 호스트를 정확히 비교하므로 프리뷰 배포
   * (*-git-*.vercel.app)에는 영향이 없다.
   */
  async redirects() {
    return [
      {
        source: "/:path*",
        has: [{ type: "host" as const, value: "uiwanginside.vercel.app" }],
        destination: "https://uiwanginside.minary.studio/:path*",
        permanent: true,
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self)" },
        ],
      },
    ];
  },
};

export default nextConfig;
