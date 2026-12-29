import type { NextConfig } from "next";
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

function appVersion(): string {
  try {
    const raw = readFileSync(path.join(process.cwd(), "package.json"), "utf8");
    const parsed = JSON.parse(raw) as { version?: string };
    return parsed.version?.trim() || "1.0.0";
  } catch {
    return "1.0.0";
  }
}

/**
 * 화면 구석에 작게 찍을 빌드 버전.
 *
 * 커밋은 Vercel(VERCEL_GIT_COMMIT_SHA) → 로컬 git 순으로 찾는다.
 */
function buildSha(): string {
  const fromEnv = process.env.VERCEL_GIT_COMMIT_SHA;
  if (fromEnv) return fromEnv.slice(0, 7);
  try {
    return execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] })
      .toString()
      .trim();
  } catch {
    return "dev";
  }
}

const nextConfig: NextConfig = {
  // 건축물대장 수집이 서버에서 건물 자료를 읽는다 (public 은 기본으로 함수에 담기지 않는다)
  outputFileTracingIncludes: {
    "/api/building-floors": ["./public/geo/uiwang-buildings.json"],
    "/api/vworld-buildings": ["./public/geo/uiwang-buildings.json"],
  },
  // 클라이언트 번들에 빌드 시점 값으로 박힌다
  env: {
    NEXT_PUBLIC_APP_VERSION: appVersion(),
    NEXT_PUBLIC_BUILD_SHA: buildSha(),
    NEXT_PUBLIC_BUILT_AT: new Date().toISOString(),
  },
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
