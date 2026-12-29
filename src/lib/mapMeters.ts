/**
 * WebGL 커스텀 레이어가 쓰는 좌표 — 의왕 한가운데 기준점에서부터의 미터(동쪽 +x, 남쪽 +y).
 * 메르카토르 0~1 좌표는 float32 로 옮기면 1m 넘게 어긋나지만, 이렇게 두면 cm 정밀도를 지킨다.
 */
const RAD = Math.PI / 180;
const EARTH_CIRCUMFERENCE = 40_075_016.686;
const ORIGIN_LNG = 126.985;
const ORIGIN_LAT = 37.355;

function mercY(lat: number): number {
  return (180 - (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + (lat * RAD) / 2))) / 360;
}

/** 기준점의 메르카토르 좌표 */
export const ORIGIN_X = (ORIGIN_LNG + 180) / 360;
export const ORIGIN_Y = mercY(ORIGIN_LAT);
/** 1m 의 메르카토르 길이 */
export const M = 1 / (EARTH_CIRCUMFERENCE * Math.cos(ORIGIN_LAT * RAD));

export const toX = (lng: number) => ((lng + 180) / 360 - ORIGIN_X) / M;
export const toY = (lat: number) => (mercY(lat) - ORIGIN_Y) / M;
