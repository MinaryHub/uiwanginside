import { timedFetch } from "./fetcher";
import { isInsideUiwang } from "./geo";
import { fetchWithSharedCache } from "./sharedCache";
import type { Cctv, CctvStreamPayload } from "./cctvTypes";

/**
 * 경기도교통정보센터(GITS, gits.gg.go.kr) 실시간 CCTV 기본 연동.
 *
 * - 별도 인증키 없이 의왕시 시내 교차로(시청삼거리·기업은행사거리·롯데몰삼거리·
 *   백운로사거리·포일로삼거리 등) + 봉담과천로(309) + 수도권제1순환선·영동선·
 *   안양성남선·수원광명선 CCTV 57대를 통합 제공한다.
 * - AWS/Vercel 클라우드 환경에서도 안정적으로 HTTPS HLS(.m3u8, CORS 허용) 실시간
 *   동영상을 수신할 수 있으며, 15분 공용 L1+L2 캐시로 동시 접속 부하를 흡수한다.
 */

const GITS_LIST_URL = "https://gits.gg.go.kr/web/map/webLoadCCTVData.do";
const GITS_POPUP_BASE = "https://gits.gg.go.kr/web/popup/webCctvPopup.do";
const UA = "Mozilla/5.0 (compatible; UiwangInside/1.0)";

interface RawGitsCam {
  gitsId: string;
  name: string;
  lat: number;
  lng: number;
}

/** gits.gg.go.kr 의왕시 경계 내 실측 검증 완료 57대 스냅샷 (상류 일시 지연 시 즉시 폴백) */
const FALLBACK_RAW: RawGitsCam[] = [
  { gitsId: "6662", name: "시청삼거리", lat: 37.342958, lng: 126.971261 },
  { gitsId: "6664", name: "기업은행사거리", lat: 37.349325, lng: 126.973502 },
  { gitsId: "6663", name: "골사그네", lat: 37.335313, lng: 126.980194 },
  { gitsId: "6666", name: "모락로삼거리", lat: 37.358969, lng: 126.965536 },
  { gitsId: "6667", name: "엘지아파트삼거리", lat: 37.365733, lng: 126.966858 },
  { gitsId: "7576", name: "롯데몰삼거리", lat: 37.374595, lng: 127.007383 },
  { gitsId: "7575", name: "백운로사거리", lat: 37.373492, lng: 127.003815 },
  { gitsId: "6665", name: "쉼터주유소앞", lat: 37.369775, lng: 127.002179 },
  { gitsId: "6668", name: "포일로삼거리", lat: 37.393041, lng: 126.986591 },
  { gitsId: "6669", name: "청계교삼거리", lat: 37.388802, lng: 126.996847 },
  { gitsId: "6670", name: "학의교사거리", lat: 37.383283, lng: 126.998925 },
  { gitsId: "7577", name: "새터말길삼거리", lat: 37.394427, lng: 127.01593 },
  { gitsId: "6671", name: "성남시경계", lat: 37.39363, lng: 127.036722 },
  { gitsId: "6660", name: "덕성초교삼거리", lat: 37.321377, lng: 126.9576 },
  { gitsId: "6661", name: "부곡IC입구사거리", lat: 37.333038, lng: 126.956636 },
  { gitsId: "7578", name: "철도기술원삼거리", lat: 37.3133, lng: 126.9579 },
  { gitsId: "1696", name: "의왕IC(의왕)", lat: 37.341891, lng: 126.978856 },
  { gitsId: "1591", name: "의왕요금소 상(의왕)", lat: 37.347462, lng: 126.984221 },
  { gitsId: "1592", name: "의왕요금소 하(의왕)", lat: 37.347649, lng: 126.984382 },
  { gitsId: "1600", name: "의왕터널남단", lat: 37.35725, lng: 126.996252 },
  { gitsId: "1601", name: "청계IC", lat: 37.372804, lng: 126.997328 },
  { gitsId: "1693", name: "학의JC남단", lat: 37.38151, lng: 127.000042 },
  { gitsId: "1603", name: "학의JC 남측(의왕)", lat: 37.388942, lng: 127.002201 },
  { gitsId: "1605", name: "학의JC 북측(의왕)", lat: 37.39755, lng: 127.004359 },
  { gitsId: "1590", name: "과천터널", lat: 37.402237, lng: 127.001042 },
  { gitsId: "1589", name: "구터널 입구(과천방향)", lat: 37.402505, lng: 127.001109 },
  { gitsId: "1587", name: "구터널 내(과천방향)", lat: 37.404456, lng: 126.999011 },
  { gitsId: "1586", name: "구터널 내(봉담방향)", lat: 37.404408, lng: 126.998655 },
  { gitsId: "1588", name: "신터널 내(과천방향)", lat: 37.40453, lng: 126.999352 },
  { gitsId: "1585", name: "신터널 내(봉담방향)", lat: 37.404305, lng: 126.998369 },
  { gitsId: "1599", name: "신부곡IC", lat: 37.32879, lng: 126.965842 },
  { gitsId: "1598", name: "삼리교", lat: 37.32116, lng: 126.965712 },
  { gitsId: "1597", name: "월암IC", lat: 37.304852, lng: 126.964087 },
  { gitsId: "6659", name: "월암IC(시내)", lat: 37.303355, lng: 126.960597 },
  { gitsId: "1685", name: "의왕터널입구 3,4차로(서울방면)", lat: 37.361599, lng: 127.000005 },
  { gitsId: "1687", name: "의왕터널입구 1,2차로(서울방면)", lat: 37.361667, lng: 126.999668 },
  { gitsId: "1691", name: "의왕터널입구1,2차로(봉담방면)", lat: 37.364343, lng: 126.999459 },
  { gitsId: "1689", name: "의왕터널입구 3,4차로(봉담방면)", lat: 37.36433, lng: 126.998949 },
  { gitsId: "1688", name: "의왕터널 내 1,2차로(서울방면)", lat: 37.363282, lng: 127.000288 },
  { gitsId: "1686", name: "의왕터널 내 3,4차로(서울방면)", lat: 37.363296, lng: 126.999936 },
  { gitsId: "1692", name: "의왕터널 내 1,2차로(봉담방면)", lat: 37.362423, lng: 126.999224 },
  { gitsId: "1690", name: "의왕터널 내 3,4차로(봉담방면)", lat: 37.362545, lng: 126.998787 },
  { gitsId: "14", name: "청계요금소", lat: 37.39333, lng: 127.02722 },
  { gitsId: "2374", name: "청계터널2", lat: 37.393353, lng: 127.030312 },
  { gitsId: "92215", name: "청계터널3(보행자)", lat: 37.393765, lng: 127.032509 },
  { gitsId: "8487", name: "청계휴게소", lat: 37.392828, lng: 127.022324 },
  { gitsId: "92212", name: "청계휴게소2(보행자)", lat: 37.392567, lng: 127.015732 },
  { gitsId: "537", name: "평촌2", lat: 37.380141, lng: 126.980142 },
  { gitsId: "13", name: "학의JC", lat: 37.384659, lng: 126.99123 },
  { gitsId: "56", name: "부곡IC", lat: 37.323936, lng: 126.960431 },
  { gitsId: "3714", name: "상리교", lat: 37.321434, lng: 126.965591 },
  { gitsId: "5176", name: "광명 구봉산터널", lat: 37.314248, lng: 126.930438 },
  { gitsId: "5177", name: "수원 구봉산터널", lat: 37.314227, lng: 126.930667 },
  { gitsId: "5465", name: "북청계IC", lat: 37.399764, lng: 127.001873 },
  { gitsId: "5466", name: "청계산2-3터널", lat: 37.398544, lng: 127.015611 },
  { gitsId: "5468", name: "청계산3터널(성남)", lat: 37.39881, lng: 127.018495 },
  { gitsId: "5467", name: "청계산3터널(안양)", lat: 37.398852, lng: 127.018065 },
];

const ROAD_PRIORITY: Record<string, number> = {
  "의왕 시내 교차로": 0,
  "봉담과천로 (309)": 1,
  "수도권제1순환선": 2,
  "영동고속도로": 3,
  "안양성남·수원광명선": 4,
};

function classifyGitsCamera(name: string, gitsId: string): {
  road: string;
  category: "city" | "expressway" | "highway";
} {
  if (/사거리|삼거리|골사그네|주유소|시경계/.test(name) || gitsId === "6659") {
    return { road: "의왕 시내 교차로", category: "city" };
  }
  if (/청계요금소|청계터널|청계휴게소|평촌2|^학의JC$/.test(name)) {
    return { road: "수도권제1순환선", category: "highway" };
  }
  if (/^부곡IC$|^상리교$/.test(name)) {
    return { road: "영동고속도로", category: "highway" };
  }
  if (/구봉산터널|청계산|북청계IC/.test(name)) {
    return { road: "안양성남·수원광명선", category: "highway" };
  }
  if (
    /의왕IC|의왕요금소|의왕터널|과천터널|구터널|신터널|신부곡IC|월암IC|삼리교|^청계IC$|학의JC/.test(
      name,
    )
  ) {
    return { road: "봉담과천로 (309)", category: "expressway" };
  }
  return { road: "의왕 시내 교차로", category: "city" };
}

function toCctv(raw: RawGitsCam): Cctv {
  const { road, category } = classifyGitsCamera(raw.name, raw.gitsId);
  const displayName =
    raw.gitsId === "6659" && raw.name === "월암IC" ? "월암IC(시내)" : raw.name;
  return {
    id: `gits:${raw.gitsId}`,
    gitsId: raw.gitsId,
    name: displayName,
    road,
    category,
    lat: raw.lat,
    lng: raw.lng,
  };
}

function sortCameras(list: Cctv[]): Cctv[] {
  return [...list].sort(
    (a, b) =>
      (ROAD_PRIORITY[a.road] ?? 9) - (ROAD_PRIORITY[b.road] ?? 9) ||
      a.name.localeCompare(b.name, "ko"),
  );
}

export const UIWANG_GITS_FALLBACK: Cctv[] = sortCameras(FALLBACK_RAW.map(toCctv));

/** 의왕시 경계 내 경기도교통정보센터(GITS) CCTV 전체 목록 조회 (12시간 공용 캐시 + 정적 폴백) */
export async function fetchUiwangGitsCctvs(): Promise<Cctv[]> {
  try {
    const cached = await fetchWithSharedCache<Cctv[]>({
      key: "gits:uiwang-cctv-list:v1",
      ttlMs: 12 * 3600_000,
      staleMaxMs: 7 * 24 * 3600_000,
      failCooldownMs: 5 * 60_000,
      provider: "gits",
      fetcher: async () => {
        const res = await timedFetch(GITS_LIST_URL, { headers: { "User-Agent": UA } }, 7_000);
        if (!res.ok) throw new Error(`gits list ${res.status}`);
        const text = await res.text();
        const found: Cctv[] = [];
        const seen = new Set<string>();
        for (const row of text.trim().split("@")) {
          const parts = row.trim().split("/");
          if (parts.length < 4) continue;
          const gitsId = parts[0].trim();
          const name = parts[1].trim();
          const lng = Number(parts[2]);
          const lat = Number(parts[3]);
          if (
            !/^\d{1,10}$/.test(gitsId) ||
            !name ||
            !Number.isFinite(lat) ||
            !Number.isFinite(lng)
          ) {
            continue;
          }
          if (seen.has(gitsId) || !isInsideUiwang(lat, lng)) continue;
          seen.add(gitsId);
          found.push(
            toCctv({
              gitsId,
              name,
              lat: Number(lat.toFixed(6)),
              lng: Number(lng.toFixed(6)),
            }),
          );
        }
        if (found.length < 10) throw new Error("gits list too small");
        return { value: sortCameras(found) };
      },
    });
    return cached.value;
  } catch (e) {
    console.warn("[gits:list:fallback]", e instanceof Error ? e.message : e);
    return UIWANG_GITS_FALLBACK;
  }
}

function isAllowedStreamHost(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" && u.protocol !== "http:") return false;
    const h = u.hostname.toLowerCase();
    return (
      h === "gitsview.gg.go.kr" ||
      h.endsWith(".gg.go.kr") ||
      h.endsWith(".ktict.co.kr") ||
      h.endsWith(".its.go.kr")
    );
  } catch {
    return false;
  }
}

interface GitsPopupMeta {
  hlsEp?: string;
  directUrl?: string;
  provider: string;
}

/**
 * 카메라 ID → gitsview HLS 엔드포인트/제공처 매핑을 24시간 공용 캐시로 보관한다.
 * 카메라의 gitsview 엔드포인트 경로는 고정되어 있으므로 팝업 HTML 재요청을 없애
 * 응답 속도와 안정성을 크게 높인다.
 */
async function resolveGitsPopupMeta(gitsId: string, popupUrl: string): Promise<GitsPopupMeta> {
  const cached = await fetchWithSharedCache<GitsPopupMeta>({
    key: `gits:popup:${gitsId}`,
    ttlMs: 24 * 3600_000,
    staleMaxMs: 7 * 24 * 3600_000,
    failCooldownMs: 5_000,
    fetcher: async () => {
      const popupRes = await timedFetch(
        popupUrl,
        { headers: { "User-Agent": UA, Referer: "https://gits.gg.go.kr/" } },
        12_000,
      );
      if (!popupRes.ok) throw new Error(`gits popup ${popupRes.status}`);
      const html = await popupRes.text();

      const provMatch = html.match(/<span>([^<]{2,40}제공[^<]{0,20})<\/span>/);
      const provider = provMatch ? provMatch[1].trim() : "경기도교통정보센터 제공";

      const hlsMatch = html.match(/(?:https?:)?\/\/gitsview\.gg\.go\.kr\/[^"'\s<>]+!hls/);
      const hlsEp = hlsMatch
        ? hlsMatch[0].startsWith("//")
          ? `https:${hlsMatch[0]}`
          : hlsMatch[0]
        : undefined;

      const vidMatch = html.match(/var\s+videoUrl\s*=\s*["']([^"']+)["']/);
      const directUrl = vidMatch ? vidMatch[1].replace(/^http:/, "https:") : undefined;

      if (!hlsEp && !directUrl) {
        throw new Error("경기 CCTV 스트림 엔드포인트를 찾지 못했습니다.");
      }
      return { value: { hlsEp, directUrl, provider } };
    },
  });
  return cached.value;
}

/**
 * 경기도교통정보센터(GITS) 카메라 ID 의 실시간 HLS(.m3u8) 스트림 주소를 해석한다.
 * 발급된 서명 URL 은 약 120분 유효하므로 15분 공용 L1+L2 캐시로 다중 접속을 병합한다.
 */
export async function resolveGitsStream(cam: Cctv): Promise<CctvStreamPayload> {
  const gitsId = cam.gitsId;
  if (!gitsId || !/^\d{1,10}$/.test(gitsId)) {
    throw new Error("유효한 경기 CCTV ID가 아닙니다.");
  }

  const popupUrl = `${GITS_POPUP_BASE}?cctvId=${encodeURIComponent(gitsId)}`;

  const cached = await fetchWithSharedCache<CctvStreamPayload>({
    key: `gits:stream:${gitsId}`,
    ttlMs: 15 * 60_000,
    staleMaxMs: 90 * 60_000,
    failCooldownMs: 5_000,
    fetcher: async () => {
      const meta = await resolveGitsPopupMeta(gitsId, popupUrl);

      // 1) HLS(.m3u8) 서명 스트림 주소 조회
      if (meta.hlsEp) {
        const m3u8Res = await timedFetch(
          meta.hlsEp,
          { headers: { "User-Agent": UA, Referer: "https://gits.gg.go.kr/" } },
          12_000,
        );
        if (!m3u8Res.ok) throw new Error(`gits hls ${m3u8Res.status}`);
        let streamUrl = (await m3u8Res.text()).trim();
        if (streamUrl.startsWith("http://cctvsec.ktict.co.kr")) {
          streamUrl = streamUrl.replace(/^http:\/\//, "https://");
        }
        if (isAllowedStreamHost(streamUrl) && streamUrl.includes(".m3u8")) {
          return {
            value: {
              id: cam.id,
              name: cam.name,
              road: cam.road,
              streamUrl,
              format: "hls",
              provider: meta.provider,
              popupUrl,
            },
          };
        }
      }

      // 2) 보조: 직접 videoUrl(MP4/HLS)
      if (meta.directUrl && isAllowedStreamHost(meta.directUrl)) {
        return {
          value: {
            id: cam.id,
            name: cam.name,
            road: cam.road,
            streamUrl: meta.directUrl,
            format: meta.directUrl.includes(".m3u8") ? "hls" : "mp4",
            provider: meta.provider,
            popupUrl,
          },
        };
      }

      throw new Error("경기 CCTV 스트림 주소를 찾지 못했습니다.");
    },
  });

  return cached.value;
}
