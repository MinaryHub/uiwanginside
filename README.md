<div align="center">

<img src="./screenshots/feature-graphic.png" alt="의왕 인사이드 대표 배너" width="100%" />

# 의왕 인사이드 (Uiwang Inside)

**경기도 의왕시의 모든 공공데이터와 도시 풍경을 입체 3D 지도 한 장에**

회원가입·로그인·광고 없이 누구나 열람할 수 있는 의왕시 실시간 3D 스마트시티 공공데이터 지도입니다.  
화면의 모든 수치와 상태는 공공기관이 공개한 실시간 API와 공식 통계에서 옵니다.

**[바로 접속하기 — uiwanginside.minary.studio](https://uiwanginside.minary.studio)** · **[앱 등록용 스크린샷 안내](./screenshots/README.md)** · **[공공데이터 출처 (`/opendata`)](https://uiwanginside.minary.studio/opendata)** · **[연동 진단 (`/status`)](https://uiwanginside.minary.studio/status)**

</div>

---

## 화면 미리보기

### 데스크톱 (`1440 × 900`)

| 낮 3D 조감도 · 실시간 뉴스·상태바 | 내손·포일 3D 건축물 · 태양 그림자 | 야경 달빛 · 달 위상 · 날씨/천문 |
| :---: | :---: | :---: |
| ![낮 3D 조감도](./screenshots/desktop/01-overview-day.png) | ![3D 건축물과 태양 그림자](./screenshots/desktop/02-buildings-3d-day.png) | ![야경 날씨 및 천문 패널](./screenshots/desktop/03-night-moon-weather.png) |

| 디지털 트윈 3D · 도로 소통 빛줄기 | 의왕 정보 · 연도별 변화 추이 |
| :---: | :---: |
| ![디지털 트윈 3D](./screenshots/desktop/04-digital-twin.png) | ![의왕 정보 및 변화 추이](./screenshots/desktop/05-city-info-history.png) |

### 모바일 (`Android 1080 × 1920` / `iOS 1290 × 2796`)

<table>
  <tr>
    <td align="center"><img src="./screenshots/mobile-play/01-home-3d.png" alt="모바일 첫 화면" width="180" /><br /><sub><b>첫 화면 · 뉴스</b></sub></td>
    <td align="center"><img src="./screenshots/mobile-play/02-map-night.png" alt="야경 3D 의왕시" width="180" /><br /><sub><b>야경 · 달 위상</b></sub></td>
    <td align="center"><img src="./screenshots/mobile-play/03-weather-detail.png" alt="날씨·습도·천문" width="180" /><br /><sub><b>날씨 · 습도 · 해/달</b></sub></td>
    <td align="center"><img src="./screenshots/mobile-play/04-digital-twin.png" alt="디지털 트윈 3D" width="180" /><br /><sub><b>디지털 트윈</b></sub></td>
    <td align="center"><img src="./screenshots/mobile-play/05-city-info.png" alt="의왕의 변화" width="180" /><br /><sub><b>의왕의 변화</b></sub></td>
  </tr>
</table>

> Google Play Store(`1080×1920`, `1024×500`) 및 Apple App Store iPhone 6.7"(`1290×2796`) 제출용 전체 24-bit RGB PNG 세트는 [`screenshots/`](./screenshots/README.md) 폴더에서 관리합니다.

---

## 주요 기능

### 1. 3D WebGL 스마트시티 지도 (`MapLibre GL v6`)
- **의왕 전역 정밀 3D 건축물 & 모던 외장**: Overture Maps 기반 건물 형상·층수·실제 높이에 모서리 라운딩(`fill-extrusion-rounded-corner-distance`)을 적용하고, **낮·노을**에는 포슬린 화이트·쿨 스톤·유리 커튼월 외벽과 에코 쿨루프를, **야경**에는 창문 불빛·가로등·호수 수변 산책로 조명을 입힙니다. 창 한 줄이 그 건물의 한 층이라 창 줄 수가 건물 카드의 층수와 같습니다(`src/lib/buildingWalls.ts`). 층수는 **국토교통부 건축물대장**의 지상층수를 쓰고(`/api/building-floors`), 대장과 이어지지 않은 건물만 Overture(OSM) 기록이나 추정값을 씁니다. 지도에 걸친 이웃 시(안양·군포·수원 등) 건물은 그 시의 대장을 받습니다.
- **3D 공원 수목 · 호수 윤슬 · 위계형 도로**: 의왕시 62개 공원·백운/왕송호수·학의천/안양천에 3D 입체 수관과 태양 방향 수목 그림자를 배치하고, 호수 연안 수심선·수면 윤슬(해/달 반사 광택)·고속/간선도로 중앙선 대비로 세련된 스마트시티 경관을 구현합니다.
- **미래 도시 빛 레이어 (`cityLights`)**: 3D 건물과 깊이를 공유하는 WebGL2 커스텀 레이어로 지붕선·수직 모서리(낮 흰 모형선 / 야경 타워 크라운 / 트윈 홀로그램 와이어), 도로를 달리는 전조등·후미등, 20층+ 타워 옥상 항공장애등을 그립니다. 차량 불빛과 옥상 태양광·정원은 **실측 자료가 아닌 연출**이며, `절전` 화질에서는 빛 레이어를 끄고 '동작 줄이기' 설정에서는 움직임을 멈춥니다.
- **디지털 트윈 모드**: 청록빛 발광 건축 매스와 100m 바닥 격자, 도시를 훑는 파동, 간선도로·실시간 소통 빛줄기가 흐르는 디지털 트윈 뷰를 지원합니다.
- **조명 연동 HUD**: 야경·디지털 트윈·지하 투시에서는 패널·버튼·지도 글자가 어두운 유리 테마로 자동 전환됩니다.
- **청계산·모락산·백운산 입체 지형**: SRTM 3D 고도(DEM)와 실시간 태양 방위·고도 연동 산악 음영(Hillshade), 태양 고도 연속 보간 대기 원근감으로 의왕시의 지형과 경계를 또렷이 보여줍니다. (이동 범위는 의왕시 및 인접 시 생활권 내부로 유지되며, **2D 평면 지도(카카오맵 / OpenStreetMap 폴백)**로 언제든 전환할 수 있습니다.)

### 2. 실시간 기상 · 대기 · 해와 달 천문 동기화
- **의왕시 전용 기상 캔버스**: 기상청 실황·예보를 기반으로 의왕시 398개 경계선 **내부에만** 구름·구름 그림자·풍향/풍속 유선(스트림라인)·비·눈을 그립니다.
- **기온·습도·바람·대기 통합 확인**: 우상단 요약바와 모바일 상단 칩에 실시간 기온·상대습도(`💧`)·풍향/풍속·미세먼지 등급을 상시 표시하며, 날씨 패널에서는 **상대습도 원형 게이지(쾌적도·이슬점)**, **풍향 컴퍼스**, **시간별 예상 습도·강수확률**, **산행·산책 / 호수 노을 / 별·달 관측 실시간 지수**를 제공합니다.
- **해(태양) & 달 실시간 시각화 · 물리 그림자**: 외부 API 없이 의왕시 좌표(`37.3448°N, 126.9683°E`) 기준 태양·달 방위각·고도각을 계산해 5,826개 3D 건축물 높이 비례 투사 그림자(`H / tan(alt)` · 부드러운 반음영 · 접지 그림자 · 기상 운량 감쇠), `combined` 고도 연동 산악 음영, 3D 차량·항공기·구름 그림자를 일조 방향에 실시간 동기화하며, 구면 명암 경계선·지구조·달의 바다 음영을 그린 **정밀 달 위상 디스크**와 은은한 달빛 대기 번짐을 표시합니다(일출·남중·일몰·월출·월몰 카드 포함).

### 3. 실시간 대중교통 · 미래 철도망 3D · 상공 항공기 · 도로 소통
- **의왕 107개 노선 3D 버스**: 경기도 GBIS·국토교통부 TAGO·정류소 도착정보 허브 3중 복원 체계와 내장된 OSM 도로 선형·탄성 속도 제어 물리로 실제 도로를 따라 부드럽게 달리는 버스를 3D로 표시합니다.
- **1호선 의왕역 3D 열차 & 미래 광역철도망 3D**: 상·하행 실시간 열차와 함께 공사 중인 **GTX-C(의왕역)** · **동탄인덕원선(계원예대·오전·의왕시청)** · **월곶~판교선(청계백운호수)** 실측 노선과 역사를 3D로 겹쳐 보며 착공·개통 목표·환승·통근 단축 효과를 바로 확인합니다.
- **의왕 지역 개발지구 3D 시각화 (`지역개발` 필터)**: **의왕·군포·안산 3기 신도시**, **오전·왕곡·고천·월암·초평·청계2 공공주택지구**, **백운밸리**, **포일2 첨단산업·의왕테크노파크** 9개 핵심 개발지구의 구역 폴리곤·면적·세대수·4단계 추진 현황·연계 광역철도를 3D 지도에서 확인합니다.
- **의왕 4대 산 · 2대 호수 3D 등산·산책로**: 청계산·모락산·백운산·바라산 등산로와 백운·왕송호수 생태탐방로를 3D 지형 위에 표시하고, 코스 클릭 시 **실측 DEM 고도 단면도**, **정상 추정기온**, **실시간 산행·산책 적합도** 및 일몰 카운트다운을 안내합니다.
- **의왕 상공 실시간 항공기**: 공개 ADS-B 피드(`adsb.lol` · `adsb.fi`)로 의왕 상공 통과 및 김포·인천 접근 항로의 항공기 고도·속도·항적을 3D 아이콘으로 표시합니다.
- **도로 소통·돌발·CCTV·충전소**: 국토교통부 ITS 실시간 교통량·사고/공사·고속도로 CCTV 영상 스트리밍과 한국환경공단 전기차 충전소 잔여 기기를 지도에서 바로 확인합니다.

### 4. 생활 · 의료 · 인구 변화 · 지역 뉴스
- **의료·안전**: 근처 응급실 실시간 가용병상, 지금 문 연 병원·약국 및 요일별 진료시간, 계절 쉼터를 안내합니다.
- **생활·교육·지역화폐**: 음식점·카페·마트·관공서·공공도서관·공원·공중화장실·방범 CCTV·학교 기본정보/급식(NEIS)·쓰레기 배출 안내·의왕사랑상품권 가맹점을 한 번에 찾습니다. (장소 점은 시 전체 조감도에서 카테고리별 클러스터로 묶이고 확대할수록 점 → 핀 → 이름표 순으로 드러납니다.)
- **의왕 정보 & 의왕의 변화**: 2008~2025년 연도별 인구·세대·연령대·동별·산업 추이 그래프 및 행정 연혁(`HistoryPanel`), 6개 행정동 7종 생활 인프라 비교, 등록 공장 분포를 확인합니다.
- **뉴스·생활소식**: 네이버 지역 뉴스 및 경기데이터드림·의왕시 문화행사/모집 소식을 기본 사이드 패널에서 바로 읽을 수 있습니다.

### 5. 탐색 편의 기능
- **통합 검색 & 명소 바로가기**: 버스 노선·정류소·미래철도·지역개발·등산로·CCTV·병원·충전소·장소 검색 및 `의왕 전체 / 백운호수 / 내손·포일 / 고천·시청 / 왕송호수 / 모락산` 카메라 프리셋 이동
- **키보드 3D 네비게이션**: `W / A / S / D`(한글 자판 `ㅈ / ㅁ / ㄴ / ㅇ` 호환) 평행 이동, `Shift` 고속 이동, `Q / E` 시점 회전
- **시점·필터·URL 공유**: `0° / 42° / 52° / 62°` 시점 전환, 정북 정렬, 13종 다중 필터 바(초기 화면은 `대중교통`만 활성화), 현재 화면 상태 URL 공유

---

## 공공데이터 출처 및 갱신 주기

전체 데이터 목록과 제공 기관은 서비스 내 **`/opendata`** (`src/lib/datasets.ts`), 20종 외부 API·DB 실시간 점검 상태는 **`/status`** (`/api/health`)에서 확인할 수 있습니다.

| 분야 | 제공 데이터 | 주요 출처 | 클라이언트 갱신 주기 |
| --- | --- | --- | --- |
| **기상 · 대기** | 초단기실황(기온·습도·풍향/풍속)·단기예보·기상특보·미세먼지/예보·쉼터 | 기상청, 에어코리아, 행정안전부 SafetyData | 10분 (특보·대기 동일) |
| **버스 · 철도** | 107개 노선 버스 위치(3중 폴백)·정류소 도착정보·1호선 의왕역 실시간 도착 | 경기도 GBIS, 국토부 TAGO, 경기데이터드림, 서울 열린데이터광장 | 버스 위치 15초 · 도착/열차 30초 |
| **항공 · 도로** | 의왕 상공 항공기(ADS-B), 고속도로 소통·돌발·CCTV, 전기차 충전소, 주차장 | adsb.lol / adsb.fi, 국토부 ITS, 한국환경공단, 행안부 | 항공기 10초 · 교통/응급 90초 · EV 3분 |
| **의료** | 응급실 실시간 가용병상, 진료 중인 병·의원 및 약국·요일별 운영시간 | 국립중앙의료원 (NMC) | 응급 90초 · 병의원 10분 |
| **생활 · 교육** | 음식점·카페·마트·도서관·의왕사랑상품권·학교/급식·공원·화장실·방범CCTV | 카카오 로컬, 경기데이터드림, 나이스(NEIS), 행안부, OSM, Overture | 6~12시간 / 스냅샷 |
| **소식 · 통계** | 지역 뉴스, 시정·문화행사 공지, 연도별 인구·산업 변화, 의왕시 공장 현황 | 네이버 검색, 경기데이터드림, 행안부 주민등록통계, ODCloud (`15126591`) | 뉴스·공지 5분 · 통계 스냅샷 |

---

## 기술 스택

- **프레임워크**: Next.js 16.3 (`App Router`, Turbopack), React 19, TypeScript 5
- **스타일링**: Tailwind CSS v4, Pretendard 가변 서브셋 폰트, 글래스모피즘 디자인 토큰(`src/app/globals.css`)
- **지도 · 시각화**: MapLibre GL v6 (WebGL 3D, SRTM DEM, 커스텀 GeoJSON/Canvas 레이어), Kakao Maps SDK + Leaflet/OSM (2D 모드 및 폴백), Custom SVG 차트
- **데이터 패칭 · 캐시**: SWR (전역 중복 억제·탭 숨김 시 자동 중지), Neon Serverless Postgres (`shared_cache`, 교통·CCTV·공장 좌표·방문 통계)
- **배포**: Vercel (`vercel.json` — 서울 리전 `icn1`)

---

## 빠른 시작

```bash
npm install
cp .env.example .env.local   # 필요한 API 키 입력 (아래 참고)
npm run dev                  # http://localhost:3000
```

> **API 키가 없어도 앱을 바로 실행하고 탐색할 수 있습니다.**  
> 3D 지도(OpenFreeMap + 내장 Overture 3D 건물·107개 버스 노선), 실시간 해·달 천문 계산, 의왕 상공 항공기(ADS-B), OpenStreetMap 기반 장소 폴백 및 의왕 인구·변화 통계는 별도 키 없이 동작하며, 키가 비어 있는 영역은 가짜 데이터 대신 연동 안내를 표시합니다.

### 주요 스크립트

```bash
npm run dev              # 개발 서버 실행 (Turbopack)
npm run build            # 프로덕션 빌드
npm run lint             # ESLint 검사
npm run verify:geo       # 의왕시·6개 행정동 경계 및 인구 데이터 무결성 검증
npm run history:fetch    # 의왕시 연도별 통계 스냅샷 갱신
npm run factories:fetch  # 의왕시 공장 현황 수집 및 지오코딩
npm run roads:fetch      # 의왕 주요 도로·선형 데이터 갱신
npm run cctv:fetch       # 의왕시 방범 CCTV 스냅샷 갱신
```

---

## 환경변수 (`.env.example`)

| 환경변수 | 발급처 | 용도 |
| --- | --- | --- |
| `KMA_SERVICE_KEY` | [data.go.kr](https://www.data.go.kr) (기상청 단기예보·특보) | 날씨·습도·바람 및 다른 data.go.kr 키의 기본 폴백 |
| `AIRKOREA_SERVICE_KEY` | data.go.kr (에어코리아 대기오염정보) | 미세먼지·초미세먼지·대기 예보 (미입력 시 `KMA_SERVICE_KEY` 재사용) |
| `EMERGENCY_SERVICE_KEY` | data.go.kr (국립중앙의료원) | 응급실 병상·진료 중인 병원·약국 (미입력 시 폴백) |
| `FACTORY_SERVICE_KEY` | data.go.kr (경기도 의왕시 공장 현황 `15126591`) | 제조업 현황·공장 마커 (미입력 시 폴백) |
| `EV_CHARGER_SERVICE_KEY` | data.go.kr (한국환경공단 충전소 정보) | 전기차 충전소 실시간 상태 (미입력 시 폴백) |
| `LIBRARY_SERVICE_KEY` | data.go.kr (전국도서관표준데이터) | 공공도서관 폴백 (미입력 시 폴백) |
| `BUILDING_SERVICE_KEY` | data.go.kr (국토교통부 건축HUB 건축물대장정보) | 3D 건물 실제 층수·높이 (미입력 시 `KMA_SERVICE_KEY` 재사용, `KAKAO_REST_KEY`·`DATABASE_URL` 필요) |
| `GBIS_SERVICE_KEY` | data.go.kr (경기도 버스도착·위치·노선) | 버스 도착·실시간 위치·경로 |
| `TAGO_SERVICE_KEY` | data.go.kr (국토교통부 TAGO 버스위치) | 버스 위치 2차 보조 (미입력 시 `GBIS_SERVICE_KEY` 재사용) |
| `GG_DATA_KEY` | [data.gg.go.kr](https://data.gg.go.kr) | 버스정류소·도서관·문화행사·의왕사랑상품권 |
| `SEOUL_SUBWAY_KEY` | [data.seoul.go.kr](https://data.seoul.go.kr) | 1호선 의왕역 실시간 열차 도착정보 |
| `SAFETY_DATA_KEY` | [safetydata.go.kr](https://www.safetydata.go.kr) (`DSSP-IF-10941`) | 한파·무더위·지진 쉼터 |
| `ITS_API_KEY` | [openapi.its.go.kr](https://openapi.its.go.kr) | 도로 돌발·소통정보·고속도로 CCTV 영상 |
| `NEIS_API_KEY` | [open.neis.go.kr](https://open.neis.go.kr) | 학교 기본정보·학급 수·급식 |
| `NAVER_CLIENT_ID` / `NAVER_CLIENT_SECRET` | [developers.naver.com](https://developers.naver.com) | 의왕 지역 뉴스·시정/모집 소식 검색 |
| `NEXT_PUBLIC_KAKAO_JS_KEY` / `KAKAO_REST_KEY` | [developers.kakao.com](https://developers.kakao.com) | 2D 카카오맵(미입력 시 Leaflet/OSM) · 카카오 장소 검색 |
| `DATABASE_URL` | [neon.tech](https://neon.tech) Postgres | 공용 응답 캐시(`shared_cache`), 교통·CCTV·공장 좌표 캐시, 방문자 수 |
| `STATS_TOKEN` | 임의 문자열 (선택) | 비공개 접속 통계 페이지(`/stats/<토큰>`) 활성화 |
| `PUBLIC_URL` | (선택, 기본 `https://uiwanginside.minary.studio`) | 정본 URL (`canonical`, `og:url`, `sitemap`) 재정의 |

모든 외부 공공 API는 **서버 Route Handler(`src/app/api/*`)** 에서만 호출되며, 클라이언트 번들에 시크릿이 노출되지 않습니다.

---

## 프로젝트 구조

```text
uiwanginside/
├─ screenshots/                # 스토어 등록용 스크린샷 세트(Desktop · Play · iOS · Feature Graphic)
├─ public/
│  ├─ geo/                     # 의왕 Overture 3D 건물 · 107개 노선 OSM 도로 선형 GeoJSON
│  └─ maplibre-gl-worker.mjs   # Next.js 번들 호환 MapLibre 워커
├─ scripts/                    # 지리 검증(verify-geo) 및 정적 공공데이터 수집 스크립트
└─ src/
   ├─ app/
   │  ├─ page.tsx              # SSR 초기 대중교통 캐시 프리로드 진입점
   │  ├─ layout.tsx            # SEO(OG/JSON-LD) · PWA 매니페스트 · 뷰포트 설정
   │  ├─ globals.css           # 스마트시티 글래스 토큰 · Pretendard 타이포그래피
   │  ├─ opendata/             # 공공데이터 출처·갱신주기 안내 페이지
   │  ├─ status/               # 20종 외부 API·DB 연동 상태 실시간 진단 페이지
   │  ├─ stats/[token]/        # 비공개 접속 통계 페이지
   │  └─ api/                  # 28개 공공데이터 프록시·캐시·수집 Route Handlers
   ├─ components/
   │  ├─ Dashboard.tsx         # 통합 검색·필터·시트·사이드카드·폴링 오케스트레이션
   │  ├─ Map3D.tsx             # MapLibre 3D 도시·차량/항공기 60fps·실시간 해/달 광원·WASD
   │  ├─ UiwangWeatherOverlay.tsx # 의왕 경계 클리핑 구름·바람·비/눈·달 위상·햇살 캔버스
   │  ├─ KakaoMap.tsx          # 2D 카카오맵 & OpenStreetMap 폴백
   │  ├─ UnifiedSearchBar.tsx  # 통합 검색 · 카메라 프리셋
   │  ├─ QuickLayerBar.tsx     # 10종 다중 필터 & 동 3D 지표 전환
   │  ├─ LayerControl3D.tsx    # 3D/2D · 레이어 · 조명(낮/노을/야경/트윈) · 화질 설정
   │  ├─ SummaryStrip.tsx      # 우상단 실시간 기온·습도·풍향·항공기·대기·사고 요약바
   │  ├─ charts/TrendCharts.tsx # 연도별 추이 SVG 라인·컬럼 차트
   │  └─ panels/               # 날씨·공기·의료·교통·의왕의 변화·인구·뉴스 등 20개 정보 패널
   └─ lib/                     # 천문(astronomy), 외벽(facades), 야경(nightCity), 빛 레이어(cityLights), 버스물리(busCalibration),
                               # 비행기(flights), 습도/바람, 공용 DB 캐시(sharedCache) 등 핵심 모듈
```

---

## 배포 (Vercel)

[`vercel.json`](./vercel.json) 에 서울 리전(`icn1`)이 지정되어 있으며, Vercel 연동 `main` 브랜치 푸시 시 자동 빌드·운영 배포됩니다.  
[`next.config.ts`](./next.config.ts) 는 옛 주소(`uiwanginside.vercel.app`) 유입을 정본 도메인(`https://uiwanginside.minary.studio`)으로 영구 리다이렉트합니다.

```bash
npx vercel            # 프리뷰 배포
npx vercel --prod     # 프로덕션 배포
```
