import { ok, nowISO } from "@/lib/fetcher";
import { fetchUiwangGitsCctvs } from "@/lib/gitsCctv";
import type { CctvPayload } from "@/lib/cctvTypes";

export const dynamic = "force-dynamic";

/** 경기도교통정보센터(GITS) 의왕시 전체 도로 CCTV (시내 교차로·봉담과천로·고속도로 57대) */
const CACHE_SEC = 6 * 60 * 60;

export async function GET() {
  const cameras = await fetchUiwangGitsCctvs();
  return ok(
    { cameras, source: "gits", updatedAt: nowISO() } satisfies CctvPayload,
    undefined,
    CACHE_SEC,
  );
}
