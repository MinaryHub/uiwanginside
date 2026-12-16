/**
 * 사이트 정본(canonical) 주소.
 *
 * canonical·og:url·robots·sitemap 이 모두 이 값을 쓴다. 프리뷰 배포의
 * 임시 주소(VERCEL_URL)가 여기 섞이면 검색엔진에 잘못된 정본을 알려주게
 * 되므로, Vercel 환경변수는 의도적으로 참조하지 않는다.
 *
 * 다른 도메인으로 옮길 때는 PUBLIC_URL 로 덮어쓴다.
 */
export const SITE_URL = (
  process.env.PUBLIC_URL || "https://uiwanginside.minary.studio"
).replace(/\/+$/, "");
