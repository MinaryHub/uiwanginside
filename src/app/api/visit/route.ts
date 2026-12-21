import { getSql, ensureSchema, hasDb } from "@/lib/db";
import { createTtlCache } from "@/lib/fetcher";

export const dynamic = "force-dynamic";

const BOT =
  /bot|crawler|spider|crawling|linkpreview|slackbot|discordbot|telegrambot|whatsapp|kakaotalk-scrap|facebookexternalhit|slurp|monitor|lighthouse|headless/i;

const DEVICES = ["mobile", "tablet", "desktop"] as const;
type Device = (typeof DEVICES)[number];

/** 동일 방문자·경로 단기 도배 차단 (인스턴스당 경량 쓰로틀) */
const recentVisits = createTtlCache<number>(10_000, 2000);

function isDevice(v: unknown): v is Device {
  return typeof v === "string" && (DEVICES as readonly string[]).includes(v);
}

function clamp(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  return s ? s.slice(0, max) : null;
}

function requestHost(req: Request): string {
  const fwd = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (fwd) return fwd.split(",")[0].trim().replace(/:\d+$/, "").toLowerCase();
  try {
    return new URL(req.url).hostname.toLowerCase();
  } catch {
    return "";
  }
}

function redactStatsPath(rawPath: string | null): string | null {
  if (!rawPath) return null;
  const normalized = rawPath.replace(/^\/+/, "/");
  if (/^\/(?:api\/)?stats(?:\/|$)/i.test(normalized)) return "/stats/[token]";
  return normalized;
}

const NO_CONTENT = { status: 204, headers: { "Cache-Control": "no-store" } } as const;

/**
 * 화면 구석에 보여 줄 방문자 수 (오늘·누적, 서로 다른 방문자 기준).
 *
 * 누구나 부를 수 있는 공개 값이라 개수만 내보낸다. GET 은 짧은 TTL(15초)로 DB 부하를
 * 줄이되, POST 로 새 방문이 기록되면 캐시를 즉시 무효화하고 최신 값을 바로 돌려준다.
 */
type VisitorCount = { today: number; total: number };
/** 집계를 시작하기 전까지의 누적 방문자 — 누적 값은 이 수부터 센다 */
const TOTAL_BASELINE = 2861;
const COUNT_TTL_MS = 15_000;
let countCache: { at: number; value: VisitorCount } | null = null;
let counting: Promise<VisitorCount | null> | null = null;

async function countVisitors(): Promise<VisitorCount | null> {
  try {
    await ensureSchema();
    const sql = getSql();
    // '오늘' 은 한국 시각 자정부터 센다
    const rows = (await sql`
      SELECT
        COUNT(DISTINCT visitor_id) FILTER (
          WHERE at >= (date_trunc('day', now() AT TIME ZONE 'Asia/Seoul') AT TIME ZONE 'Asia/Seoul')
        )::int AS today,
        COUNT(DISTINCT visitor_id)::int AS total
      FROM visits
    `) as { today: number; total: number }[];
    const r = rows[0];
    return {
      today: Number(r?.today ?? 0),
      total: TOTAL_BASELINE + Number(r?.total ?? 0),
    };
  } catch (e) {
    console.error("[visit:count]", e);
    return null;
  }
}

async function refreshVisitorCount(force = false): Promise<VisitorCount | null> {
  if (!force && countCache && Date.now() - countCache.at < COUNT_TTL_MS) {
    return countCache.value;
  }
  if (force) {
    countCache = null;
    const value = await countVisitors();
    if (value) countCache = { at: Date.now(), value };
    return value;
  }
  // 동시에 몰린 요청이 같은 집계를 겹쳐 돌리지 않게 한다
  counting ??= countVisitors().finally(() => {
    counting = null;
  });
  const value = await counting;
  if (value) countCache = { at: Date.now(), value };
  return value ?? countCache?.value ?? null;
}

export async function GET() {
  const headers = {
    "Cache-Control": "public, max-age=15, s-maxage=15, stale-while-revalidate=30",
  };
  if (!hasDb()) return Response.json(null, { headers });

  const value = await refreshVisitorCount(false);
  return Response.json(value, { headers });
}

export async function POST(req: Request) {
  // 통계 때문에 사용자 화면이 멈추면 안 된다. 어떤 실패도 조용히 넘긴다.
  if (!hasDb()) return new Response(null, NO_CONTENT);

  const ua = req.headers.get("user-agent") ?? "";
  if (BOT.test(ua)) return new Response(null, NO_CONTENT);

  // 타 출처에서의 직접 DB 쓰기 남용을 막는다
  const selfHost = requestHost(req);
  const origin = req.headers.get("origin");
  if (origin && selfHost) {
    try {
      const originHost = new URL(origin).hostname.toLowerCase();
      if (originHost !== selfHost) return new Response(null, NO_CONTENT);
    } catch {
      return new Response(null, NO_CONTENT);
    }
  }

  let parsed: unknown;
  try {
    parsed = await req.json();
  } catch {
    return new Response(null, NO_CONTENT);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return new Response(null, NO_CONTENT);
  }
  const body = parsed as Record<string, unknown>;

  const path = redactStatsPath(clamp(body.path, 120));
  const visitorId = clamp(body.visitorId, 64);
  const sessionId = clamp(body.sessionId, 64);
  if (!path || !visitorId || !sessionId) return new Response(null, NO_CONTENT);

  const mode = clamp(body.mode, 20);
  const throttleKey = `${visitorId}|${path}|${mode ?? ""}`;
  if (recentVisits.get(throttleKey)) {
    const cur = await refreshVisitorCount(false);
    return cur
      ? Response.json(cur, { status: 200, headers: { "Cache-Control": "no-store" } })
      : new Response(null, NO_CONTENT);
  }
  recentVisits.set(throttleKey, 1);

  // 리퍼러는 호스트만 남긴다. 리버스 프록시 뒤에서도 자기 도메인을 정확히 제외한다.
  let referrer: string | null = null;
  const raw = clamp(body.referrer, 300);
  if (raw) {
    try {
      const h = new URL(raw).hostname.toLowerCase();
      referrer = h && h !== selfHost ? h.slice(0, 80) : null;
    } catch {
      referrer = null;
    }
  }

  try {
    await ensureSchema();
    const sql = getSql();
    await sql`
      INSERT INTO visits (path, mode, referrer, device, visitor_id, session_id)
      VALUES (${path}, ${mode}, ${referrer},
              ${isDevice(body.device) ? body.device : "unknown"},
              ${visitorId}, ${sessionId})
    `;
    // 방금 기록된 방문이 배지에 즉시 반영되도록 서버 캐시를 무효화하고 최신 값을 응답한다
    const fresh = await refreshVisitorCount(true);
    if (fresh) {
      return Response.json(fresh, {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      });
    }
  } catch (e) {
    console.error("[visit]", e);
  }
  return new Response(null, NO_CONTENT);
}
