import { ok, fail } from "@/lib/fetcher";
import { fetchSchool, type SchoolFacts } from "@/lib/neis";
import { fetchWithSharedCache } from "@/lib/sharedCache";

export const dynamic = "force-dynamic";

const CACHE_SEC = 60 * 60;

export async function GET(req: Request) {
  const name = (new URL(req.url).searchParams.get("name") ?? "").trim().slice(0, 40);
  if (!name) return ok({ school: null as SchoolFacts | null }, undefined, CACHE_SEC);

  const norm = name.replace(/\s+/g, "").toLowerCase();
  try {
    const cached = await fetchWithSharedCache<SchoolFacts | null>({
      key: `neis:school:${norm}`,
      ttlMs: 12 * 3600_000,
      staleMaxMs: 72 * 3600_000,
      failCooldownMs: 60_000,
      provider: "neis",
      fetcher: async () => ({ value: await fetchSchool(name) }),
    });
    return ok(
      { school: cached.value },
      cached.value ? cached.notice : "나이스에서 이 학교를 찾지 못했습니다.",
      CACHE_SEC,
    );
  } catch (e) {
    console.error("[school]", e);
    return fail(
      { school: null as SchoolFacts | null },
      `학교 정보 조회 실패: ${e instanceof Error ? e.message : e}`,
    );
  }
}
