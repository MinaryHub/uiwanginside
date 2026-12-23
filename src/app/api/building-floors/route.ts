import { after } from "next/server";
import { ok, fail } from "@/lib/fetcher";
import type { BuildingFloorsPayload } from "@/lib/buildingRegister";
import {
  advanceBuildingRegister,
  isSettled,
  readBuildingFloors,
  readRegisterStatus,
} from "@/lib/buildingRegisterJob";

export const dynamic = "force-dynamic";
/** 응답을 보낸 뒤 after() 로 수집을 한 구간 진행한다 */
export const maxDuration = 60;

const EMPTY: BuildingFloorsPayload = {
  release: "",
  count: 0,
  floors: {},
  complete: false,
  updatedAt: "",
};

/** 건축물대장 지상층수·높이. 아직 모으는 중이면 빈 값과 진행 상황을 돌려준다 */
export async function GET() {
  try {
    const result = await readBuildingFloors();
    if (isSettled(result)) return ok(result!, undefined, 6 * 60 * 60);
    const status = await readRegisterStatus();
    after(() => advanceBuildingRegister());
    const notice = status ? (status.error ?? status.stage) : "수집을 시작합니다";
    return ok(result ?? EMPTY, notice, 30, 0);
  } catch (e) {
    console.error("[building-floors]", e);
    return fail(EMPTY, "건축물대장 층수를 불러오지 못했습니다.");
  }
}
