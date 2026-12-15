import { ok, fail } from "@/lib/fetcher";
import { fetchUiwangFlights } from "@/lib/flights";
import type { FlightsPayload } from "@/lib/types";

export const dynamic = "force-dynamic";

const CACHE_SEC = 6;
const SWR_SEC = 6;

const EMPTY: FlightsPayload = {
  aircraft: [],
  overheadCount: 0,
  source: "adsb.lol",
  observedAt: 0,
  updatedAt: "",
};

export async function GET() {
  try {
    const payload = await fetchUiwangFlights();
    return ok(payload, undefined, CACHE_SEC, SWR_SEC);
  } catch (e) {
    console.error("[flights]", e);
    return fail(
      EMPTY,
      `의왕 상공 항공기 정보를 불러오지 못했습니다: ${e instanceof Error ? e.message : e}`,
    );
  }
}
