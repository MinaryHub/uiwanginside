export interface Cctv {
  /** 카메라 고유 id (경기교통정보센터 기본 연동 시 "gits:<gitsId>") */
  id: string;
  /** 카메라 이름 ("시청삼거리", "청계요금소") */
  name: string;
  /** 노선·구역 ("의왕 시내 교차로", "봉담과천로 (309)", "수도권제1순환선") */
  road: string;
  lat: number;
  lng: number;
  /** 경기도교통정보센터(GITS) 카메라 ID */
  gitsId?: string;
  /** 시내 교차로 / 도시고속(309) / 고속도로 구분 */
  category?: "city" | "expressway" | "highway";
}

export interface CctvPayload {
  cameras: Cctv[];
  source?: "gits" | "its";
  updatedAt: string;
}

export interface CctvStreamPayload {
  id: string;
  name: string;
  road: string;
  streamUrl: string;
  format: "hls" | "mp4";
  provider: string;
  popupUrl: string;
}
