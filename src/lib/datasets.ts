import type { ModeId } from "./modes";

/**
 * 이 서비스가 보여주는 공공데이터 목록.
 *
 * 화면 곳곳에 흩어져 있는 자료가 어디서 왔고 얼마나 자주 바뀌는지를 한 곳에
 * 모은다. 시민은 숫자를 믿어도 되는지 알 수 있고, 운영자는 어느 키가 무엇을
 * 살리는지 한눈에 본다. 자료를 새로 붙이면 여기에도 한 줄 더한다.
 */
export interface Dataset {
  id: string;
  name: string;
  /** 제공 기관 */
  provider: string;
  /** 원본을 찾아볼 수 있는 곳 */
  link: string;
  /** 얼마나 자주 새로 받는가 */
  refresh: string;
  /** 이 서비스에서 무엇을 보여주는가 */
  shows: string;
  /** 지도에서 바로 볼 수 있는 모드. 없으면 상단 요약줄에서 연다 */
  mode?: ModeId;
  /** 실시간(주기적 조회) 인가, 저장소에 굳혀 둔 스냅샷인가 */
  kind: "live" | "snapshot";
}

export interface DatasetGroup {
  title: string;
  emoji: string;
  items: Dataset[];
}

/**
 * 공공데이터포털은 자료 번호가 개편 때마다 바뀐다. 번호를 박아 두면 언젠가
 * 엉뚱한 자료로 이어지므로, 이름으로 검색한 결과를 연다.
 */
function dataGoKr(keyword: string): string {
  return `https://www.data.go.kr/tcs/dss/selectDataSetList.do?keyword=${encodeURIComponent(keyword)}`;
}

export const DATASET_GROUPS: DatasetGroup[] = [
  {
    title: "날씨 · 환경",
    emoji: "🌤️",
    items: [
      {
        id: "kma-forecast",
        name: "단기예보 · 초단기실황",
        provider: "기상청",
        link: dataGoKr("기상청_단기예보 조회서비스"),
        refresh: "10분",
        shows: "현재 기온·습도·바람·강수와 시간대별 예보",
        mode: "weather",
        kind: "live",
      },
      {
        id: "kma-alerts",
        name: "기상특보",
        provider: "기상청",
        link: dataGoKr("기상청_기상특보 조회서비스"),
        refresh: "10분",
        shows: "의왕시에 발효 중인 특보",
        mode: "weather",
        kind: "live",
      },
      {
        id: "airkorea",
        name: "대기오염정보 (측정소별 실시간)",
        provider: "한국환경공단 에어코리아",
        link: dataGoKr("한국환경공단_에어코리아_대기오염정보"),
        refresh: "10분",
        shows: "미세먼지·초미세먼지·오존·통합대기지수",
        mode: "weather",
        kind: "live",
      },
      {
        id: "airkorea-forecast",
        name: "대기질 예보통보 (경기남부)",
        provider: "한국환경공단 에어코리아",
        link: dataGoKr("한국환경공단_에어코리아_대기오염정보"),
        refresh: "하루 4번 발표",
        shows: "오늘·내일 미세먼지·초미세먼지 예보 등급",
        mode: "weather",
        kind: "live",
      },
      {
        id: "shelters",
        name: "무더위 · 한파 쉼터",
        provider: "행정안전부 재난안전데이터공유플랫폼",
        link: "https://www.safetydata.go.kr",
        refresh: "6시간",
        shows: "의왕시 무더위쉼터·한파쉼터·지진옥외대피장소 위치와 수용인원",
        mode: "weather",
        kind: "live",
      },
    ],
  },
  {
    title: "교통",
    emoji: "🚌",
    items: [
      {
        id: "gbis-arrival",
        name: "경기도 버스도착정보",
        provider: "경기도",
        link: dataGoKr("경기도_버스도착정보 조회"),
        refresh: "30초",
        shows: "정류소별 버스 도착 예정 시간·혼잡도·저상",
        mode: "transit",
        kind: "live",
      },
      {
        id: "gbis-location",
        name: "경기도 버스위치정보",
        provider: "경기도",
        link: dataGoKr("경기도_버스위치정보 조회"),
        refresh: "16초",
        shows: "지도 위 운행 중인 버스 위치",
        mode: "transit",
        kind: "live",
      },
      {
        id: "gbis-route",
        name: "경기도 버스노선정보",
        provider: "경기도",
        link: dataGoKr("경기도_버스노선 조회"),
        refresh: "하루",
        shows: "운행 버스의 실제 도로 주행 경로선",
        mode: "transit",
        kind: "live",
      },
      {
        id: "tago-location",
        name: "TAGO 버스위치 · 노선정보",
        provider: "국토교통부",
        link: dataGoKr("국토교통부_(TAGO)_버스위치정보"),
        refresh: "16초 (보조)",
        shows: "GBIS 위치 좌표 보완용 실시간 GPS 위치",
        mode: "transit",
        kind: "live",
      },
      {
        id: "gg-stations",
        name: "버스정류소 현황",
        provider: "경기데이터드림",
        link: "https://data.gg.go.kr",
        refresh: "하루",
        shows: "의왕시 정류소 위치와 번호",
        mode: "transit",
        kind: "live",
      },
      {
        id: "its-events",
        name: "돌발상황 · 소통정보",
        provider: "국토교통부 국가교통정보센터(ITS)",
        link: "https://www.its.go.kr/opendata/",
        refresh: "5분 (DB 캐시)",
        shows: "사고·공사·통제와 도로 구간별 속도",
        mode: "transit",
        kind: "live",
      },
      {
        id: "its-cctv",
        name: "도로 CCTV 영상",
        provider: "국토교통부 국가교통정보센터(ITS)",
        link: "https://www.its.go.kr/opendata/",
        refresh: "10초 (영상 요청 시)",
        shows: "의왕시 구간 고속도로 CCTV 15대",
        mode: "transit",
        kind: "live",
      },
      {
        id: "keco-ev",
        name: "전기자동차 충전소 정보",
        provider: "한국환경공단",
        link: dataGoKr("한국환경공단_전기자동차 충전소 정보"),
        refresh: "3분",
        shows: "의왕시 전기차 충전소별 실시간 충전 가능 기기·급속/완속·무료주차",
        mode: "transit",
        kind: "live",
      },
      {
        id: "seoul-subway",
        name: "수도권 전철 실시간 도착정보 (1호선 의왕역)",
        provider: "서울 열린데이터광장",
        link: "https://data.seoul.go.kr/dataList/OA-12764/F/1/datasetView.do",
        refresh: "30초",
        shows: "의왕역 1호선 상행(서울·구로)·하행(수원·천안) 실시간 열차 도착",
        mode: "transit",
        kind: "live",
      },
      {
        id: "std-parking",
        name: "전국주차장정보표준데이터",
        provider: "행정안전부",
        link: dataGoKr("전국주차장정보표준데이터"),
        refresh: "스냅샷",
        shows: "공영 주차장 54곳의 요금·면수·운영시간",
        mode: "transit",
        kind: "snapshot",
      },
      {
        id: "future-rail-3d",
        name: "의왕 미래 광역철도망 (GTX-C · 인동선 · 월판선)",
        provider: "국토교통부 · 국가철도공단 · OpenStreetMap",
        link: "https://www.kr.or.kr",
        refresh: "스냅샷 (2026-12)",
        shows: "GTX-C 의왕역, 동탄인덕원선(계원예대·오전·의왕시청), 월곶~판교선(청계백운호수) 실측 선형·개통 현황",
        mode: "transit",
        kind: "snapshot",
      },
      {
        id: "underpasses-xray",
        name: "의왕 지하차도 · 도로 터널 · 보행 지하보도 (지하 투시 X-Ray)",
        provider: "OpenFreeMap/OSM · 경기도교통정보센터(GITS) · 기상청",
        link: "https://gits.gg.go.kr",
        refresh: "실시간 CCTV·기상 연계",
        shows: "지하차도 5 · 도로 터널 7 · 보행 지하보도 3의 3D 입·출구, 통과높이 제한, 우천 시 침수 주의 및 터널 CCTV 연계",
        mode: "transit",
        kind: "live",
      },
    ],
  },
  {
    title: "의료",
    emoji: "🏥",
    items: [
      {
        id: "nmc-er",
        name: "응급의료기관 정보 · 실시간 가용병상",
        provider: "국립중앙의료원",
        link: dataGoKr("국립중앙의료원_전국 응급의료기관 정보 조회 서비스"),
        refresh: "1분",
        shows: "의왕 근처 15km 응급실의 남은 병상·CT·MRI·전화번호",
        mode: "medical",
        kind: "live",
      },
      {
        id: "nmc-hospital",
        name: "전국 병·의원 찾기 서비스",
        provider: "국립중앙의료원",
        link: dataGoKr("국립중앙의료원_전국 병·의원 찾기 서비스"),
        refresh: "10분",
        shows: "지금 진료 중인 병·의원과 요일별 진료시간",
        mode: "medical",
        kind: "live",
      },
      {
        id: "nmc-pharmacy",
        name: "전국 약국 정보 조회 서비스",
        provider: "국립중앙의료원",
        link: dataGoKr("국립중앙의료원_전국 약국 정보 조회 서비스"),
        refresh: "10분",
        shows: "지금 문 연 약국과 심야(20시+)·일요일·공휴일 운영시간",
        mode: "medical",
        kind: "live",
      },
      {
        id: "gg-aed",
        name: "자동심장충격기(AED) 현황",
        provider: "경기데이터드림 · 의왕시",
        link: "https://data.gg.go.kr",
        refresh: "12시간",
        shows: "의왕시 관내 자동심장충격기(AED) 약 196곳 설치 위치·층수·24시간/휴일 개방 여부",
        mode: "medical",
        kind: "live",
      },
    ],
  },
  {
    title: "생활 · 육아 · 정착",
    emoji: "🏘️",
    items: [
      {
        id: "gg-childcare",
        name: "어린이집 · 유치원 · 시립 장난감도서관 · 다함께돌봄",
        provider: "경기데이터드림 · 의왕시육아종합지원센터",
        link: "https://data.gg.go.kr",
        refresh: "12시간",
        shows: "의왕시 현행 어린이집·유치원(설립유형·정원·통학차량) 및 시립 장난감도서관 5곳·초등돌봄 거점",
        mode: "life",
        kind: "live",
      },
      {
        id: "std-kiosks",
        name: "전국무인민원발급기표준데이터 (의왕시 18개소)",
        provider: "행정안전부 · 의왕시청",
        link: dataGoKr("전국무인민원발급기표준데이터"),
        refresh: "스냅샷 (2026-11)",
        shows: "의왕시청·내손2동 24시간, 의왕역 심야 및 휴일 운영 등 관내 무인민원발급기 18곳 전체",
        mode: "life",
        kind: "snapshot",
      },
      {
        id: "molit-apt-trade",
        name: "국토교통부_아파트 매매 실거래가 상세 자료",
        provider: "국토교통부",
        link: "https://rt.molit.go.kr",
        refresh: "24시간",
        shows: "3D 공동주택 건물 클릭 시 최근 매매 실거래가(전용면적·층·거래일) 및 시세 연동",
        kind: "live",
      },
      {
        id: "gg-local-currency",
        name: "지역화폐 가맹점 현황 (의왕사랑상품권)",
        provider: "경기데이터드림",
        link: "https://data.gg.go.kr/portal/data/service/selectServicePage.do?infId=3NPA52LBMO36CQEQ1G3629524670",
        refresh: "6시간",
        shows: "의왕사랑상품권 사용 가능 음식점·카페·마트·병의원 가맹점",
        mode: "life",
        kind: "live",
      },
      {
        id: "gg-libraries",
        name: "경기도 공공도서관 · 의왕시 관내 도서관 현황",
        provider: "경기데이터드림 · 경기도 의왕시",
        link: dataGoKr("경기도 의왕시_관내 도서관"),
        refresh: "12시간",
        shows: "의왕시 공공도서관 운영시간·휴관일·열람좌석·장서수",
        mode: "life",
        kind: "live",
      },
      {
        id: "std-parks",
        name: "전국도시공원정보표준데이터",
        provider: "행정안전부",
        link: dataGoKr("전국도시공원정보표준데이터"),
        refresh: "스냅샷",
        shows: "의왕시 도시공원 62곳",
        mode: "life",
        kind: "snapshot",
      },
      {
        id: "std-toilets",
        name: "전국공중화장실표준데이터",
        provider: "행정안전부",
        link: dataGoKr("전국공중화장실표준데이터"),
        refresh: "스냅샷",
        shows: "공중화장실 126곳 (개방시간·기저귀교환대·장애인화장실·비상벨)",
        mode: "life",
        kind: "snapshot",
      },
      {
        id: "std-cctv",
        name: "전국CCTV표준데이터",
        provider: "행정안전부",
        link: dataGoKr("전국CCTV표준데이터"),
        refresh: "스냅샷",
        shows: "방범·단속 CCTV 787곳",
        mode: "life",
        kind: "snapshot",
      },
      {
        id: "neis",
        name: "학교기본정보 · 급식식단정보",
        provider: "교육부 나이스(NEIS)",
        link: "https://open.neis.go.kr",
        refresh: "장소를 열 때",
        shows: "학교 학급 수와 오늘·다음 급식 (학생 수는 학교알리미 링크)",
        mode: "life",
        kind: "live",
      },
      {
        id: "waste",
        name: "생활쓰레기 배출 안내",
        provider: "의왕시청",
        link: "https://www.uiwang.go.kr/UWKORENV0301",
        refresh: "스냅샷",
        shows: "종류별 배출 방법과 시간",
        mode: "waste",
        kind: "snapshot",
      },
    ],
  },
  {
    title: "산업",
    emoji: "🏭",
    items: [
      {
        id: "factories",
        name: "경기도 의왕시_공장 현황",
        provider: "경기도 의왕시",
        link: "https://www.data.go.kr/data/15126591/fileData.do",
        refresh: "하루 (공공 API)",
        shows: "등록 공장의 업종·종업원 수 — 동별·업종별 제조업 분포",
        mode: "dong",
        kind: "live",
      },
    ],
  },
  {
    title: "인구 · 행정 · 문화",
    emoji: "📊",
    items: [
      {
        id: "population",
        name: "주민등록 인구통계 · 일반현황",
        provider: "행정안전부 · 의왕시청",
        link: "https://jumin.mois.go.kr",
        refresh: "스냅샷 (2026-06)",
        shows: "행정동별 인구·세대수·인구밀도 및 동별 생활 인프라 비교",
        mode: "dong",
        kind: "snapshot",
      },
      {
        id: "gg-events",
        name: "경기도 문화행사 현황",
        provider: "경기데이터드림",
        link: "https://data.gg.go.kr",
        refresh: "10분",
        shows: "의왕시 문화행사·공연·전시 일정과 장소",
        mode: "news",
        kind: "live",
      },
      {
        id: "building-register",
        name: "국토교통부_건축HUB_건축물대장정보 서비스",
        provider: "국토교통부",
        link: dataGoKr("건축HUB 건축물대장정보"),
        refresh: "30일",
        shows: "3D 건물의 지상·지하 층수, 높이, 사용승인 연도",
        kind: "live",
      },
      {
        id: "vworld-buildings",
        name: "브이월드 GIS건물통합정보·도로명주소 건물 2D 데이터 API",
        provider: "국토교통부 브이월드",
        link: "https://www.vworld.kr",
        refresh: "30일",
        shows: "Overture·OSM에 누락된 의왕시 신축·미등재 3D 건물 도형·실측 높이·층수 자동 보강",
        kind: "live",
      },
      {
        id: "uiwang-dev-zones",
        name: "의왕시 주요 지역개발 · 공공주택지구 현황",
        provider: "국토교통부 · LH · 의왕시청",
        link: "https://www.uiwang.go.kr",
        refresh: "스냅샷 (2026-12)",
        shows: "의왕·군포·안산 3기 신도시, 오전·왕곡, 고천·월암·초평·청계2, 백운밸리, 포일2·의왕테크노파크 추진 현황",
        mode: "dong",
        kind: "snapshot",
      },
    ],
  },
];

/**
 * 공공데이터는 아니지만 함께 쓰는 자료.
 * 섞어 적으면 어느 것이 공식 자료인지 흐려지므로 따로 둔다.
 */
export const OTHER_SOURCES: { name: string; use: string }[] = [
  { name: "카카오맵", use: "지도 화면" },
  { name: "OpenStreetMap 지도 (ODbL)", use: "카카오맵을 못 불러올 때 대신 그리는 지도" },
  { name: "카카오 로컬", use: "음식점·마트 등 장소 검색 및 공장 주소 좌표 변환" },
  { name: "OpenStreetMap (ODbL)", use: "시·행정동 경계, 도로·미래철도·등산/호수 탐방로 형상, 정류소·장소 폴백" },
  { name: "Copernicus / SRTM DEM", use: "청계산·모락산·백운산·바라산 3D 지형 및 등산·산책로 고도 단면도" },
  { name: "네이버 뉴스 검색", use: "의왕 관련 최신 뉴스 제목" },
  { name: "위키백과", use: "행정동별 면적 보조 참고" },
];
