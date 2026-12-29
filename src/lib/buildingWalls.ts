import { drawDayFacades, dayFacadeIndex } from "./facades";
import { toX, toY } from "./mapMeters";
import { drawNightFacades, nightFacadeIndex } from "./nightCity";

/**
 * 건물 외벽 — 창 한 줄이 실제 한 층이 되게 그린다.
 *
 * MapLibre 의 벽 무늬(fill-extrusion-pattern)는 크기가 화면 픽셀에 묶여 있어 10층이든
 * 40층이든 창 크기가 같고, 줌에 따라 한 칸이 1.5m~6m 를 오갔다. 여기서는 벽면마다
 * 자료의 층수(f)와 벽 길이로 칸 수를 정해, 창 줄을 세면 그 건물의 층수가 나온다.
 *
 *   세로  층수 f 칸. 한 층 높이 = 건물 높이 ÷ 층수
 *   가로  벽 길이를 창 한 칸(주택 2.8m, 그 밖 3m)이나 아파트 한 세대(6m)로 나눠 반올림 —
 *         모서리에서 창이 잘리지 않는다
 */

/** 외벽 그림 한 장의 칸 수 (가로·세로). facades·nightCity 의 그림이 모두 이 격자를 쓴다 */
export const FACADE_GRID = 8;
/** 텍스처 한 장의 크기(px) — 한 칸 48px */
export const FACADE_TEXTURE_SIZE = 384;

/** ax ay bx by | 높이 층수 칸수 난수 | 낮 그림 번호, 야경 그림 번호 */
export const WALL_STRIDE = 10;

export interface WallGeometry {
  data: Float32Array;
  count: number;
  /** 인스턴스 → 건물 번호 */
  owner: Uint16Array;
}

/** 벽면에서 이만큼 띄워 지도 타일로 단순화된 건물 벽에 묻히지 않게 한다 */
const OFFSET_M = 0.1;
/** 이보다 짧은 벽에는 창을 내지 않는다 */
const MIN_WINDOW_WALL_M = 1.6;

function columns(c: string, length: number): number {
  if (length < MIN_WINDOW_WALL_M) return 0;
  // 아파트 그림은 창 두 칸이 한 세대다
  if (c === "a") return 2 * Math.max(1, Math.round(length / 6));
  return Math.max(1, Math.round(length / (c === "r" || c === "o" ? 2.8 : 3)));
}

/** 건물 번호 순서는 cityLights 의 buildEdges 와 같아야 한다 (지반 고도를 함께 쓴다) */
export function buildWalls(
  footprints: readonly { ring: readonly GeoJSON.Position[]; feature: GeoJSON.Feature; seed: number }[],
): WallGeometry {
  const out: number[] = [];
  const owner: number[] = [];
  footprints.forEach(({ ring, feature, seed }, id) => {
    const p = (feature.properties ?? {}) as { h?: number; f?: number; c?: string };
    const h = Math.max(Number(p.h ?? 9), 5);
    const floors = Math.max(1, Math.round(Number(p.f) || h / 3.1));
    const c = p.c ?? "o";
    const day = dayFacadeIndex(c, h, Number(feature.id ?? 0));
    const night = nightFacadeIndex(c, h);
    const pts = ring.map(([lng, lat]) => [toX(lng), toY(lat)] as const);
    const n = pts.length;
    let area = 0;
    for (let i = 0; i < n; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      area += a[0] * b[1] - b[0] * a[1];
    }
    // y 가 남쪽인 좌표에서 넓이가 양수가 되도록 돌면 진행 방향의 왼쪽(dy, -dx)이 건물 바깥이다
    const flip = area < 0;
    for (let i = 0; i < n; i++) {
      const a = pts[flip ? (i + 1) % n : i];
      const b = pts[flip ? i : (i + 1) % n];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 0.2) continue;
      const dx = ((b[0] - a[0]) / len) * OFFSET_M;
      const dy = ((b[1] - a[1]) / len) * OFFSET_M;
      out.push(
        a[0] + dy - dx, a[1] - dx - dy, b[0] + dy + dx, b[1] - dx + dy,
        h, floors, columns(c, len), seed,
        day, night,
      );
      owner.push(id);
    }
  });
  return { data: new Float32Array(out), count: owner.length, owner: new Uint16Array(owner) };
}

/** MapLibre fill-extrusion 과 같은 방향광·수직 그라데이션을 계산해 주변 건물과 밝기를 맞춘다 */
export const WALL_VERT = `#version 300 es
precision highp float;
in vec2 a_corner;
in vec4 a_wall;
in vec4 a_dim; // 높이 · 층수 · 가로 칸 수 · 난수
in vec2 a_style; // 낮 · 야경 그림 번호
in float a_ground;
uniform mat4 u_matrix;
uniform vec2 u_depth;
uniform float u_grow;
uniform float u_lift;
uniform float u_skirt;
uniform float u_night;
uniform vec3 u_lightPos;
uniform vec3 u_lightColor;
uniform float u_lightIntensity;
out vec2 v_cell;
out vec3 v_light;
flat out float v_cols;
flat out float v_seed;
flat out float v_layer;
void main() {
  float up = a_corner.y * 0.5 + 0.5;
  float top = (a_dim.x + u_lift) * u_grow;
  float z = mix(-u_skirt, top, up);
  gl_Position = u_matrix * vec4(mix(a_wall.xy, a_wall.zw, a_corner.x), a_ground + z, 1.0);
  gl_Position.z = u_depth.x * gl_Position.w + u_depth.y / (1.0 - 0.0006);
  v_cell = vec2(a_corner.x * a_dim.z, z / top * a_dim.y);
  v_cols = a_dim.z;
  v_seed = a_dim.w;
  v_layer = u_night > 0.5 ? a_style.y : a_style.x;

  vec2 d = normalize(a_wall.zw - a_wall.xy);
  // MapLibre 의 광원 벡터는 바깥 법선과 부호가 반대다
  float lit = clamp(dot(vec2(-d.y, d.x), u_lightPos.xy), 0.0, 1.0);
  lit = mix(1.0 - u_lightIntensity, max(0.5 + u_lightIntensity, 1.0), lit);
  lit *= clamp(up * sqrt(top / 150.0), mix(0.7, 0.98, 1.0 - u_lightIntensity), 1.0);
  v_light = clamp(lit * u_lightColor, 0.3 * (1.0 - u_lightColor), vec3(1.0));
}`;

export const WALL_FRAG = `#version 300 es
precision highp float;
precision highp sampler2DArray;
in vec2 v_cell;
in vec3 v_light;
flat in float v_cols;
flat in float v_seed;
flat in float v_layer;
uniform sampler2DArray u_facades;
uniform float u_alpha;
uniform float u_night;
out vec4 fragColor;
const float GRID = ${FACADE_GRID}.0;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  // 그림은 위에서 아래로 그려져 있고 층은 아래에서 위로 센다
  vec2 cell = vec2(v_cell.x, -v_cell.y);
  vec2 gx = dFdx(cell) / GRID * 0.75;
  vec2 gy = dFdy(cell) / GRID * 0.75;
  // 짧은 벽과 지면 아래로 드러난 기단에는 창을 내지 않는다 — 칸 가장자리의 벽만 읽는다
  if (v_cols < 0.5 || v_cell.y < 0.0) { cell.x = 0.03; gx.x = 0.0; gy.x = 0.0; }
  // 여덟 층마다 같은 창이 되풀이되지 않게 덩어리마다 그림을 층 단위로 밀어 쓴다
  vec2 block = floor(cell / GRID);
  vec2 shift = vec2(2.0 * floor(v_seed * 4.0), floor(hash(block + v_seed * 61.0) * GRID));
  vec3 rgb = textureGrad(u_facades, vec3((cell + shift) / GRID, v_layer), gx, gy).rgb;
  // 켜진 창은 스스로 빛난다 — 달빛 음영을 받지 않고, 멀어서 벽과 섞여도 어두워지지 않게 돋운다
  float lamp = u_night * smoothstep(0.2, 0.55, max(rgb.r, max(rgb.g, rgb.b)));
  rgb *= mix(v_light, vec3(1.35), lamp);
  fragColor = vec4(min(rgb, vec3(1.0)), 1.0) * u_alpha;
}`;

/** 외벽 그림을 텍스처 배열 한 장으로 올린다. 렌더 도중에만 부른다 (MapLibre 가 GL 상태를 되돌린다) */
export function createFacadeTexture(
  gl: WebGL2RenderingContext,
  night: boolean,
): WebGLTexture | null {
  const layers = night ? drawNightFacades(FACADE_TEXTURE_SIZE) : drawDayFacades(FACADE_TEXTURE_SIZE);
  const texture = gl.createTexture();
  if (!texture || layers.length === 0) return null;
  const size = FACADE_TEXTURE_SIZE;
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.floor(Math.log2(size)) + 1, gl.RGBA8, size, size, layers.length);
  layers.forEach((img, i) => {
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, size, size, 1, gl.RGBA, gl.UNSIGNED_BYTE, img.data);
  });
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
  const aniso = gl.getExtension("EXT_texture_filter_anisotropic");
  if (aniso) gl.texParameterf(gl.TEXTURE_2D_ARRAY, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
  return texture;
}
