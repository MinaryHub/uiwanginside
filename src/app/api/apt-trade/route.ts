import { fail, ok, nowISO } from "@/lib/fetcher";
import { queryBuildingAptTrades } from "@/lib/aptTrade";
import type { AptTradePayload } from "@/lib/types";

export const dynamic = "force-dynamic";

const EMPTY: AptTradePayload = {
  matchedAptName: null,
  trades: [],
  configured: false,
  subscribed: false,
  updatedAt: "",
};

export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const name = (sp.get("name") ?? "").trim();
  const lotAddress = (sp.get("lot") ?? "").trim();
  const dong = (sp.get("dong") ?? "").trim();

  if (!name && !lotAddress) {
    return ok({ ...EMPTY, updatedAt: nowISO() }, undefined, 3600);
  }

  try {
    const payload = await queryBuildingAptTrades({ name, lotAddress, dong });
    const notice = !payload.configured
      ? "APT_TRADE_SERVICE_KEY 미설정"
      : !payload.subscribed
        ? "data.go.kr '국토교통부_아파트 매매 실거래가 상세 자료' 활용신청 시 단지별 실거래가가 자동 표시됩니다."
        : undefined;
    return ok(payload, notice, payload.subscribed ? 3600 : 300);
  } catch (e) {
    return fail(
      { ...EMPTY, configured: true, updatedAt: nowISO() },
      e instanceof Error ? e.message : "아파트 실거래가 조회 실패",
    );
  }
}
