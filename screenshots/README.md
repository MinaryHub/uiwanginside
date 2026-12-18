# 앱 등록용 스크린샷 (`screenshots/`)

`https://uiwanginside.minary.studio` 실제 운영 화면을 주요 앱 스토어 및 웹 플랫폼 제출 규격에 맞게 촬영·정제한 이미지 세트입니다.  
모든 PNG 파일은 Apple App Store Connect·Google Play Console 호환을 위해 **알파 채널이 없는 24-bit RGB PNG**로 저장되어 있습니다.

## 폴더별 규격 안내

| 경로 | 해상도 | 비율 | 형식 | 주요 사용처 |
| --- | --- | --- | --- | --- |
| [`feature-graphic.png`](./feature-graphic.png) | `1024 × 500` | `2.05:1` | 24-bit RGB PNG | Google Play 스토어 대표 그래픽 · 소셜 배너 |
| [`desktop/`](./desktop) | `1440 × 900` | `16:10` | 24-bit RGB PNG | Mac App Store · Chrome 웹 스토어 · PWA `wide` · README |
| [`mobile-play/`](./mobile-play) | `1080 × 1920` | `9:16` | 24-bit RGB PNG | Google Play Store · Android (TWA/APK) · PWA `narrow` |
| [`mobile-ios/`](./mobile-ios) | `1290 × 2796` | `9:19.5` | 24-bit RGB PNG | Apple App Store Connect (iPhone 6.7" 디스플레이) |

---

## 파일 목록 및 화면 설명

### 1. 대표 그래픽
- **`feature-graphic.png`** (`1024×500`) — 의왕시 디지털 트윈 3D 배경 위에 브랜드 로고·핵심 기능 요약과 실제 모바일 주/야간 화면 목업을 배치한 스토어 대표 배너

### 2. 데스크톱 (`desktop/`, `1440×900`)
| 파일명 | 화면 내용 |
| --- | --- |
| [`01-overview-day.png`](./desktop/01-overview-day.png) | 낮 3D 조감도, 실시간 뉴스 패널, 상단 기온·습도·풍향·항공기·미세먼지·사고 요약바, 10종 다중 필터 |
| [`02-buildings-3d-day.png`](./desktop/02-buildings-3d-day.png) | 내손·포일 3D 건축물(용도별 외벽)과 실시간 태양 일조 2단 건물 그림자·버스 주행 |
| [`03-night-moon-weather.png`](./desktop/03-night-moon-weather.png) | 야경 3D 도시 불빛·달 위상/달빛 오버레이 + 날씨·상대습도 게이지·풍향 컴퍼스·해/달 천문 패널 |
| [`04-digital-twin.png`](./desktop/04-digital-twin.png) | 디지털 트윈 모드 3D 의왕시 전경 및 간선도로 실시간 소통 빛줄기 |
| [`05-city-info-history.png`](./desktop/05-city-info-history.png) | 의왕 정보(연도별 인구·세대 변화 차트, 6개 행정동 3D 인프라·공장 분포 비교) |

### 3. Google Play · Android (`mobile-play/`, `1080×1920`)
### 4. Apple App Store iOS 6.7" (`mobile-ios/`, `1290×2796`)
| 파일명 | 화면 내용 |
| --- | --- |
| `01-home-3d.png` | 모바일 첫 화면 — 낮 3D 의왕시 조감도, 상단 통합 검색·날씨/습도 칩, 뉴스 반시트 |
| `02-map-night.png` | 야경 3D 의왕시 전체 화면 — 1호선 의왕역·실시간 버스·달 위상·도시 야간 불빛 |
| `03-weather-detail.png` | 날씨·공기 확장 시트 — 실시간 기온, 상대습도 원형 게이지(이슬점·쾌적도), 풍향 컴퍼스, 해/달 천문 카드, 시간별 습도·강수 예보 |
| `04-digital-twin.png` | 디지털 트윈 3D 전체 화면 — 발광 건물 매스와 실시간 도로 소통 흐름 |
| `05-city-info.png` | 의왕 정보 확장 시트 — 2008~2025 인구 추이 그래프 및 동별 생활 인프라 비교 |

---

## 미리보기

| 낮 3D 조감도 (Desktop) | 야경 · 달빛 · 날씨/천문 (Desktop) | 디지털 트윈 (Desktop) |
| :---: | :---: | :---: |
| ![낮 3D 조감도](./desktop/01-overview-day.png) | ![야경 날씨 패널](./desktop/03-night-moon-weather.png) | ![디지털 트윈](./desktop/04-digital-twin.png) |

| 첫 화면 (Android) | 야경 지도 (Android) | 날씨·습도·천문 (Android) |
| :---: | :---: | :---: |
| ![모바일 첫 화면](./mobile-play/01-home-3d.png) | ![모바일 야경](./mobile-play/02-map-night.png) | ![모바일 날씨 상세](./mobile-play/03-weather-detail.png) |
