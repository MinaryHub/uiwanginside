import { timedFetch, ok, fail, nowISO } from "@/lib/fetcher";
import { fetchWithSharedCache } from "@/lib/sharedCache";
import type { NewsPayload, NewsItem } from "@/lib/types";

export const dynamic = "force-dynamic";

const CACHE_SEC = 300;

function stripTags(s: string) {
  return s
    .replace(/<[^>]*>/g, "")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .trim();
}

function hostOf(link: string) {
  try {
    return new URL(link).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function safeIsoDate(raw?: string): string {
  if (!raw) return nowISO();
  const ts = Date.parse(raw);
  return Number.isFinite(ts) ? new Date(ts).toISOString() : nowISO();
}

const EMPTY: NewsPayload = { items: [], source: "naver", updatedAt: "" };

const NCP_NEWS = "https://naverapihub.apigw.ntruss.com/search/v1/news";
const LEGACY_NEWS = "https://openapi.naver.com/v1/search/news.json";

function isNcpCredential(id: string, secret: string) {
  return secret.length > 20 || id.length === 10;
}

class HttpStatusError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

function decodeXmlEntities(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ");
}

function extractXmlTag(block: string, tag: string): string {
  const m = block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "i"));
  return m ? decodeXmlEntities(m[1]).trim() : "";
}

async function fetchGoogleNewsRss(query: string): Promise<NewsPayload> {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=ko&gl=KR&ceid=KR:ko`;
  const res = await timedFetch(
    url,
    { headers: { "User-Agent": "uiwanginside/1.0 (+https://uiwanginside.minary.studio)" } },
    7_000,
  );
  if (!res.ok) {
    throw new HttpStatusError(res.status, `google-rss ${res.status}`);
  }
  const xml = await res.text();
  const itemMatches = xml.match(/<item\b[\s\S]*?<\/item>/gi) ?? [];
  const items: NewsItem[] = [];
  for (const raw of itemMatches.slice(0, 20)) {
    const rawTitle = stripTags(extractXmlTag(raw, "title"));
    const link = extractXmlTag(raw, "link");
    const pubDate = extractXmlTag(raw, "pubDate");
    const sourceTag = stripTags(extractXmlTag(raw, "source"));
    if (!rawTitle || !link) continue;
    let title = rawTitle;
    let source = sourceTag;
    const dashIdx = rawTitle.lastIndexOf(" - ");
    if (dashIdx > 6) {
      title = rawTitle.slice(0, dashIdx).trim();
      if (!source) source = rawTitle.slice(dashIdx + 3).trim();
    }
    const rawDesc = stripTags(extractXmlTag(raw, "description"));
    const desc = rawDesc && rawDesc !== rawTitle ? rawDesc : "";
    items.push({
      title,
      link,
      description: desc,
      publishedAt: safeIsoDate(pubDate),
      source: source || hostOf(link) || "Google 뉴스",
    });
  }
  return { items, source: "google-rss", updatedAt: nowISO() };
}

export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const rawQuery = (sp.get("q") ?? "의왕시").trim().slice(0, 40) || "의왕시";
  // 의왕 포털 범위로 검색어를 제한해 외부 임의 검색 프록시 남용을 막는다
  const query = rawQuery.includes("의왕") ? rawQuery : `의왕 ${rawQuery}`;

  const id = process.env.NAVER_CLIENT_ID;
  const secret = process.env.NAVER_CLIENT_SECRET;
  const hasNaver = Boolean(id && secret);
  const useNcp = hasNaver && isNcpCredential(id!, secret!);
  const normKey = query.replace(/\s+/g, " ").toLowerCase();
  const isDefault = normKey === "의왕시" || normKey === "의왕";

  try {
    const cached = await fetchWithSharedCache<NewsPayload>({
      key: `news:v2:${normKey}`,
      ttlMs: CACHE_SEC * 1000,
      staleMaxMs: 2 * 3600_000,
      failCooldownMs: 60_000,
      // 기본 의왕시 피드는 모든 방문자가 공통으로 보므로 L2 DB 캐시를 공유한다
      useDb: isDefault,
      fetcher: async () => {
        if (hasNaver) {
          try {
            const url = useNcp
              ? `${NCP_NEWS}?query=${encodeURIComponent(query)}&display=20&sort=date&format=json`
              : `${LEGACY_NEWS}?query=${encodeURIComponent(query)}&display=20&sort=date`;
            const res = await timedFetch(url, {
              headers: useNcp
                ? { "X-NCP-APIGW-API-KEY-ID": id!, "X-NCP-APIGW-API-KEY": secret! }
                : { "X-Naver-Client-Id": id!, "X-Naver-Client-Secret": secret! },
            });
            if (!res.ok) {
              throw new HttpStatusError(
                res.status,
                `naver ${res.status}: ${(await res.text()).slice(0, 140)}`,
              );
            }
            const json = (await res.json()) as {
              items?: {
                title?: string;
                link?: string;
                originallink?: string;
                description?: string;
                pubDate?: string;
              }[];
            };
            const items: NewsItem[] = (json.items ?? []).map((it) => {
              const link = it.originallink || it.link || "";
              return {
                title: stripTags(it.title ?? ""),
                link,
                description: stripTags(it.description ?? ""),
                publishedAt: safeIsoDate(it.pubDate),
                source: hostOf(link),
              };
            });
            if (items.length > 0) {
              return { value: { items, source: "naver", updatedAt: nowISO() } };
            }
          } catch (naverErr) {
            console.warn(
              "[news:naver-fallback]",
              naverErr instanceof Error ? naverErr.message : naverErr,
            );
          }
        }
        // 네이버 키가 없거나 일시 오류인 경우 구글 뉴스 한국어 RSS 로 의왕 실시간 뉴스를 즉시 제공
        const rss = await fetchGoogleNewsRss(query);
        return { value: rss };
      },
    });
    return ok(cached.value, cached.notice, cached.stale ? 60 : CACHE_SEC);
  } catch (e) {
    console.error("[news]", e);
    const status = e instanceof HttpStatusError ? e.status : null;
    const reason =
      status === 401
        ? useNcp
          ? "인증 실패 (NCP 콘솔에서 NAVER API HUB > 검색 이용 신청 확인)"
          : "인증 실패 (Client ID/Secret 확인)"
        : status === 404
          ? "엔드포인트 없음 (검색 API 는 NCP NAVER API HUB 로 이전됨)"
          : "호출 실패";
    return fail(EMPTY, `뉴스 조회 ${reason}`);
  }
}
