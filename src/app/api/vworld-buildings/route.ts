import { after } from "next/server";
import { fail, ok } from "@/lib/fetcher";
import {
  advanceVworldBuildings,
  isVworldSettled,
  readVworldStatus,
  readVworldSupplement,
  vworldKey,
  type VworldSupplementPayload,
} from "@/lib/vworldBuildings";

export const dynamic = "force-dynamic";
/** 응답을 보낸 뒤 after() 로 브이월드 타일 수집을 한 구간 진행한다 */
export const maxDuration = 60;

const EMPTY: VworldSupplementPayload = {
  release: "",
  baseCount: 0,
  origin: [126.92, 37.29],
  scale: 100_000,
  buildings: [],
  totalFetched: 0,
  layer: "",
  complete: false,
  updatedAt: "",
};

/** 브이월드 GIS건물통합정보 기반 의왕시 누락 3D 건물 보강 데이터 */
export async function GET() {
  try {
    if (!vworldKey()) {
      return ok(EMPTY, "VWORLD_API_KEY 미설정 — 기본 Overture+OSM 건물만 표시합니다", 3600, 0);
    }
    const result = await readVworldSupplement();
    if (await isVworldSettled(result)) {
      return ok(result!, undefined, 6 * 60 * 60);
    }
    const status = await readVworldStatus();
    after(() => advanceVworldBuildings());
    const notice = status ? (status.error ?? status.stage) : "브이월드 누락 건물 수집을 시작합니다";
    return ok(result ?? EMPTY, notice, 30, 0);
  } catch (e) {
    console.error("[vworld-buildings]", e);
    return fail(EMPTY, "브이월드 건물 보강 데이터를 불러오지 못했습니다.");
  }
}
