import { ok } from "@/lib/fetcher";
import { fetchUiwangLibraries } from "@/lib/libraries";
import { getOvertureLibraries } from "@/lib/overturePlaces";
import { fetchWithSharedCache } from "@/lib/sharedCache";
import type { LibrariesPayload } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 20;

export async function GET() {
  const ggKey = process.env.GG_DATA_KEY;
  const odcloudKey = process.env.LIBRARY_SERVICE_KEY || process.env.KMA_SERVICE_KEY;

  if (!ggKey && !odcloudKey) {
    return ok(
      getOvertureLibraries(),
      "Overture Maps 의왕 도서관 위치 데이터로 표시 중입니다.",
      3600,
    );
  }

  try {
    const cached = await fetchWithSharedCache<LibrariesPayload>({
      key: "libraries",
      ttlMs: 12 * 3600_000,
      staleMaxMs: 72 * 3600_000,
      failCooldownMs: 120_000,
      fetcher: async () => ({ value: await fetchUiwangLibraries({ ggKey, odcloudKey }) }),
    });
    if (cached.value.libraries.length > 0) {
      return ok(cached.value, cached.notice, cached.stale ? 300 : 3600);
    }
    return ok(
      getOvertureLibraries(),
      "Overture Maps 의왕 도서관 위치 데이터로 표시 중입니다.",
      3600,
    );
  } catch {
    return ok(
      getOvertureLibraries(),
      "도서관 API 미등록으로 Overture Maps 의왕 도서관 위치 데이터를 표시합니다.",
      3600,
    );
  }
}
