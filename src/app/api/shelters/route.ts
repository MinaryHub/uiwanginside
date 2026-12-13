import { ok, fail } from "@/lib/fetcher";
import { fetchUiwangShelters } from "@/lib/shelters";
import { fetchWithSharedCache } from "@/lib/sharedCache";
import type { SheltersPayload } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 20;

const EMPTY = (): SheltersPayload => ({
  shelters: [],
  source: "mois",
  updatedAt: new Date().toISOString(),
});

export async function GET() {
  const safetyKey = process.env.SAFETY_DATA_KEY;

  if (!safetyKey) {
    return fail(
      EMPTY(),
      "SAFETY_DATA_KEY 가 설정되지 않았습니다. 쉼터 데이터는 재난안전데이터공유플랫폼(safetydata.go.kr)에서만 제공되므로, 그곳에서 인증키를 발급받아 등록해 주세요.",
    );
  }

  try {
    const cached = await fetchWithSharedCache<SheltersPayload>({
      key: "shelters",
      ttlMs: 6 * 3600_000,
      staleMaxMs: 48 * 3600_000,
      failCooldownMs: 120_000,
      fetcher: async () => ({ value: await fetchUiwangShelters({ safetyKey }) }),
    });
    return ok(cached.value, cached.notice, cached.stale ? 300 : 3600);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return fail(EMPTY(), `무더위·한파 쉼터 조회 실패: ${message}`);
  }
}
