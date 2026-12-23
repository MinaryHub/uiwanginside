import type {
  CustomLayerInterface,
  CustomRenderMethodInput,
  Map as MlMap,
} from "maplibre-gl";
import type { ResolvedMood, ResolvedQuality } from "./map3d";
import {
  buildWalls,
  createFacadeTexture,
  WALL_FRAG,
  WALL_STRIDE,
  WALL_VERT,
  type WallGeometry,
} from "./buildingWalls";
import { M, ORIGIN_X, ORIGIN_Y, toX, toY } from "./mapMeters";
import { UIWANG_ROADS } from "./uiwang-roads";

/**
 * 미래 도시 빛 레이어 — 지도와 같은 깊이 버퍼를 쓰는 WebGL2 커스텀 레이어.
 *
 * MapLibre 의 fill-extrusion 은 면만 칠할 수 있어 건물 모서리가 배경에 녹아들고,
 * line 레이어는 바닥에 붙어 있어 지붕선을 그릴 수 없고, 벽 무늬는 크기가 화면 픽셀에 묶여
 * 층수를 나타낼 수 없다. 이 레이어가 그 셋을 메운다.
 *
 *   1. 모서리선  지붕 윤곽과 수직 모서리. 낮에는 건축 모형 같은 얇은 흰 선,
 *                밤에는 고층 타워의 크라운 조명, 트윈에서는 도시 전체가 홀로그램 와이어로 선다.
 *   2. 차량 불빛 도로를 달리는 전조등·후미등. 카메라 쪽으로 오면 흰빛, 멀어지면 붉은빛이다.
 *                실시간 교통량이 아니라 연출이다 (소통 정보는 교통상황 필터가 따로 그린다).
 *
 *   3. 항공장애등 58m(약 20층)+ 타워의 지붕 모서리에서 천천히 깜빡이는 붉은 등.
 *   4. 외벽      층수만큼 창 줄을 낸 벽면 (buildingWalls). 낮·노을·야경에 그린다.
 *
 * 선분·벽면마다 인스턴스 하나, 사각형 하나로 그려 전체가 드로우콜 세 번이다.
 */

export const CITY_LIGHTS_LAYER_ID = "uiwang-city-lights";

/** 0~1 고정 난수 — 같은 건물·도로는 늘 같은 색과 박자를 갖는다 */
function hash01(x: number, y: number): number {
  const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

type RGB = readonly [number, number, number];

interface LightLook {
  /** 가산 혼합(발광) 여부. 낮에는 일반 알파 혼합으로 선만 얹는다 */
  glow: boolean;
  roof: number;
  vertical: number;
  /** 이 높이(m)보다 낮은 건물의 선은 서서히 사라진다 */
  minHeight: number;
  /** 선 굵기(px)와 번짐 비율 */
  width: number;
  halo: number;
  colors: readonly [RGB, RGB, RGB];
  /** 수직 모서리를 타고 오르는 빛과 도시를 훑는 파동 */
  pulse: number;
  /** 옥상 항공장애등 밝기 */
  beacon: number;
  traffic: number;
  head: RGB;
  tail: RGB;
}

const LOOKS: Record<ResolvedMood | "xray", LightLook> = {
  day: {
    glow: false,
    roof: 0.85,
    vertical: 0.42,
    minHeight: 5,
    width: 1.15,
    halo: 0,
    colors: [[1, 1, 1], [0.95, 0.985, 1], [0.9, 0.97, 1]],
    pulse: 0,
    beacon: 0,
    traffic: 0,
    head: [1, 1, 1],
    tail: [1, 0.3, 0.3],
  },
  sunset: {
    glow: true,
    roof: 0.34,
    vertical: 0.1,
    minHeight: 30,
    width: 1.3,
    halo: 0.35,
    colors: [[1, 0.8, 0.56], [1, 0.72, 0.5], [0.85, 0.82, 1]],
    pulse: 0,
    beacon: 0.55,
    traffic: 0.6,
    head: [1, 0.93, 0.8],
    tail: [1, 0.26, 0.2],
  },
  night: {
    glow: true,
    roof: 0.72,
    vertical: 0.2,
    minHeight: 34,
    width: 1.5,
    halo: 0.6,
    colors: [[0.3, 0.82, 1], [0.62, 0.72, 1], [1, 0.8, 0.55]],
    pulse: 0,
    beacon: 1,
    traffic: 1,
    head: [1, 0.95, 0.84],
    tail: [1, 0.2, 0.16],
  },
  twin: {
    glow: true,
    roof: 0.8,
    vertical: 0.4,
    minHeight: 3,
    width: 1.35,
    halo: 0.6,
    colors: [[0.13, 0.83, 0.93], [0.22, 0.68, 1], [0.35, 0.95, 0.85]],
    pulse: 1,
    beacon: 0.55,
    traffic: 0.9,
    head: [0.75, 0.98, 1],
    tail: [0.2, 0.62, 1],
  },
  xray: {
    glow: true,
    roof: 0.2,
    vertical: 0.1,
    minHeight: 12,
    width: 1.1,
    halo: 0.2,
    colors: [[0.35, 0.7, 0.95], [0.35, 0.7, 0.95], [0.35, 0.7, 0.95]],
    pulse: 0,
    beacon: 0,
    traffic: 0,
    head: [1, 1, 1],
    tail: [1, 1, 1],
  },
};

export interface CityLightsState {
  mood: ResolvedMood;
  quality: ResolvedQuality;
  xray: boolean;
  buildings: boolean;
  /** 지형을 켜면 건물 지붕을 이만큼 더 올린다 (Map3D 의 terrainLiftM 과 같은 값) */
  liftM: number;
  growFrom: number;
  growTo: number;
  /** Map3D 가 setLight 로 넘기는 값과 같은 방향광 — 외벽 밝기를 다른 건물과 맞춘다 */
  light: { color: string; intensity: number; position: readonly [number, number, number] };
}

/** 창 있는 외벽을 그리는 조건. Map3D 가 옥상 덮개를 켤 때도 같은 조건을 쓴다 */
export function showsWalls(mood: ResolvedMood, quality: ResolvedQuality, xray: boolean): boolean {
  if (xray || mood === "twin") return false;
  return mood === "night" || quality !== "low";
}

/* ── 셰이더 ─────────────────────────────────────────────────── */

/** 두 끝점을 화면 픽셀 두께의 사각형으로 편다. 카메라 뒤로 넘어간 끝은 근평면에서 자른다 */
const VERT_COMMON = `
precision highp float;
in vec2 a_corner;
uniform mat4 u_matrix;
uniform vec2 u_viewport;
uniform float u_centerW;
uniform vec2 u_depth; // 깊이 = u_depth.x + u_depth.y / w
const float NEAR_W = 0.02;

vec4 strip(vec4 ca, vec4 cb, float halfPx, float capPx) {
  float limit = NEAR_W * u_centerW;
  if (ca.w < limit && cb.w < limit) return vec4(2.0, 2.0, 2.0, 1.0);
  if (ca.w < limit) ca = mix(ca, cb, (limit - ca.w) / (cb.w - ca.w));
  if (cb.w < limit) cb = mix(cb, ca, (limit - cb.w) / (ca.w - cb.w));
  vec2 d = (cb.xy / cb.w - ca.xy / ca.w) * u_viewport;
  float len = length(d);
  vec2 dir = len > 0.001 ? d / len : vec2(1.0, 0.0);
  vec2 nrm = vec2(-dir.y, dir.x);
  vec4 p = mix(ca, cb, a_corner.x);
  vec2 off = nrm * a_corner.y * halfPx + dir * (a_corner.x * 2.0 - 1.0) * capPx;
  p.xy += off / u_viewport * 2.0 * p.w;
  return p;
}
/** 카메라까지 거리의 ratio 만큼만 앞으로 당긴 깊이 — 멀어도 뒤쪽 모서리가 지붕을 뚫고 비치지 않는다 */
float pull(float w, float ratio) { return u_depth.x * w + u_depth.y / (1.0 - ratio); }
float nearScale(float w) { return clamp(u_centerW / max(w, 0.0001), 0.45, 1.5); }
float farFade(float w) { return 1.0 - smoothstep(1.5, 3.2, w / u_centerW); }
`;

const EDGE_VERT = `#version 300 es
${VERT_COMMON}
in vec3 a_a;
in vec3 a_b;
in vec3 a_info; // 종류(0 지붕, 1 수직, 2 항공장애등) · 건물 높이 · 난수
in float a_ground;
uniform float u_grow;
uniform float u_lift;
uniform float u_minHeight;
uniform float u_lowFade;
uniform float u_width;
uniform float u_halo;
uniform vec2 u_kindAlpha;
uniform vec3 u_colors[3];
uniform float u_pulse;
uniform float u_time;
uniform float u_beacon;
out vec2 v_px;
out float v_alpha;
out vec3 v_color;
out float v_core;
void main() {
  float h = a_info.y;
  vec3 a = vec3(a_a.xy, a_ground + (a_a.z + u_lift * step(0.5, a_a.z)) * u_grow);
  vec3 b = vec3(a_b.xy, a_ground + (a_b.z + u_lift * step(0.5, a_b.z)) * u_grow);
  vec4 ca = u_matrix * vec4(a, 1.0);
  vec4 cb = u_matrix * vec4(b, 1.0);
  float w = mix(ca.w, cb.w, a_corner.x);
  if (a_info.x > 1.5) {
    float r = clamp(3.4 * nearScale(w), 2.2, 5.0) * u_width;
    gl_Position = strip(ca, cb, r * 3.0, r * 3.0);
    gl_Position.z = pull(gl_Position.w, 0.002);
    float blink = 0.45 + 0.55 * pow(0.5 + 0.5 * sin(u_time * 2.1 + a_info.z * 6.28), 3.0);
    v_alpha = u_beacon * blink * farFade(w);
    v_color = vec3(1.0, 0.2, 0.22);
    v_px = vec2(a_corner.x * 2.0 - 1.0, a_corner.y) * r * 3.0;
    v_core = r * 0.42;
    return;
  }
  float tall = smoothstep(25.0, 90.0, h);
  float core = max(0.8, u_width * nearScale(w) * (1.0 + tall * 0.5));
  float halfPx = core * 0.5 + 0.7 + core * u_halo * 3.6;
  gl_Position = strip(ca, cb, halfPx, 0.3);
  // 벽면과 겹쳐 깜빡이지 않게 카메라 쪽으로 아주 조금 당긴다
  gl_Position.z = pull(gl_Position.w, a_info.x < 0.5 ? 0.0009 : 0.0003);

  float alpha = a_info.x < 0.5 ? u_kindAlpha.x : u_kindAlpha.y;
  alpha *= smoothstep(u_minHeight - 4.0, u_minHeight + 10.0, h);
  alpha *= mix(u_lowFade, 1.0, smoothstep(14.0, 40.0, h));
  alpha *= farFade(w) * (0.72 + 0.28 * tall);
  float t = a_corner.x;
  if (u_pulse > 0.0) {
    if (a_info.x > 0.5) {
      float phase = fract(u_time * 0.16 + a_info.z);
      alpha += u_pulse * 0.7 * exp(-pow((t - phase * 1.4) * 5.0, 2.0)) * u_kindAlpha.y;
      alpha *= 0.35 + 0.65 * t;
    }
    // 도시를 훑는 파동 — 시 중심에서 바깥으로 퍼진다
    float wave = fract(u_time / 11.0) * 8200.0;
    float d = abs(length(mix(a.xy, b.xy, t)) - wave);
    alpha += u_pulse * 0.9 * exp(-d * d / 26000.0) * (1.0 - wave / 8200.0);
  } else if (a_info.x > 0.5) {
    alpha *= 0.25 + 0.75 * t * t;
  }
  v_alpha = alpha;
  v_color = a_info.z < 0.5 ? u_colors[0] : a_info.z < 0.78 ? u_colors[1] : u_colors[2];
  v_px = vec2(0.0, a_corner.y * halfPx);
  v_core = core * 0.5;
}`;

const EDGE_FRAG = `#version 300 es
precision highp float;
in vec2 v_px;
in float v_alpha;
in vec3 v_color;
in float v_core;
uniform float u_halo;
uniform float u_glow;
out vec4 fragColor;
void main() {
  float d = length(v_px);
  float line = 1.0 - smoothstep(v_core - 0.35, v_core + 0.6, d);
  float spread = max(0.001, v_core * u_halo * 3.2);
  float halo = u_halo > 0.0 ? exp(-(d * d) / (spread * spread * 2.0)) * 0.3 : 0.0;
  vec3 rgb = mix(v_color, vec3(1.0), line * 0.35 * u_glow);
  float a = clamp((line + halo) * v_alpha, 0.0, 1.0);
  if (a < 0.004) discard;
  fragColor = vec4(rgb * a, a * (1.0 - u_glow));
}`;

const ROAD_VERT = `#version 300 es
${VERT_COMMON}
in vec4 a_a; // x, y, 지면 고도, 출발점부터의 거리(m)
in vec4 a_b;
in vec3 a_info; // 난수 · 차선 어긋남(m, 진행 방향 오른쪽 +) · 통행량
uniform float u_pxPerM;
uniform float u_intensity;
uniform vec3 u_head;
uniform vec3 u_tail;
out float v_side;
out float v_half;
out float v_along;
out float v_alpha;
out vec3 v_color;
flat out vec2 v_seed;
void main() {
  vec2 d = a_b.xy - a_a.xy;
  vec2 dir = d / max(length(d), 0.001);
  // y 가 남쪽으로 커지는 좌표라 진행 방향의 오른쪽은 (-dy, dx)
  float spread = max(1.0, 0.9 / max(u_pxPerM, 0.001) / 2.4);
  vec2 lane = vec2(-dir.y, dir.x) * a_info.y * min(spread, 3.0);
  vec4 ca = u_matrix * vec4(a_a.xy + lane, a_a.z + 2.2, 1.0);
  vec4 cb = u_matrix * vec4(a_b.xy + lane, a_b.z + 2.2, 1.0);
  float w = mix(ca.w, cb.w, a_corner.x);
  float halfPx = clamp(1.5 * u_pxPerM * nearScale(w), 1.5, 9.0);
  gl_Position = strip(ca, cb, halfPx, 0.0);
  gl_Position.z = pull(gl_Position.w, 0.0012);
  float away = smoothstep(-0.35, 0.35, (cb.w - ca.w) / max(length(d), 0.001) / u_centerW * 600.0);
  v_color = mix(u_head, u_tail, away);
  v_alpha = u_intensity * farFade(w);
  v_side = a_corner.y * halfPx;
  v_half = halfPx;
  v_along = mix(a_a.w, a_b.w, a_corner.x);
  v_seed = a_info.xz;
}`;

const ROAD_FRAG = `#version 300 es
precision highp float;
in float v_side;
in float v_half;
in float v_along;
in float v_alpha;
in vec3 v_color;
flat in vec2 v_seed;
uniform float u_time;
uniform float u_gap;
out vec4 fragColor;
float hash(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
void main() {
  float s = v_along / u_gap - u_time * (0.2 + 0.08 * v_seed.x) + v_seed.x * 97.0;
  float cell = floor(s);
  float f = fract(s);
  float r = hash(cell + v_seed.x * 311.0);
  if (r > v_seed.y) discard;
  // 빛은 진행 방향 앞(f=headAt)이 가장 밝고 뒤로 꼬리를 끈다
  float headAt = 0.55 + 0.4 * hash(cell * 1.7 + 3.1);
  float back = headAt - f;
  float trail = back < 0.0 ? exp(back * 60.0) : exp(-back * 7.5);
  float x = v_side / v_half;
  float a = trail * exp(-x * x * 3.6) * v_alpha;
  if (a < 0.008) discard;
  vec3 rgb = mix(v_color, vec3(1.0), smoothstep(0.75, 1.0, trail) * exp(-x * x * 9.0) * 0.6);
  fragColor = vec4(rgb * a, 0.0);
}`;

/* ── 기하 ─────────────────────────────────────────────────── */

const EDGE_STRIDE = 9; // a.xyz b.xyz kind height seed
const ROAD_STRIDE = 11; // a.xyzs b.xyzs seed lane density

interface EdgeGeometry {
  data: Float32Array;
  count: number;
  /** 인스턴스 → 건물 번호 */
  owner: Uint16Array;
  /** 건물 중심 [lng, lat, …] — fill-extrusion 과 같은 자리의 지형 고도를 쓴다 */
  centers: Float64Array;
  walls: WallGeometry;
}

function buildEdges(fc: GeoJSON.FeatureCollection): EdgeGeometry {
  const out: number[] = [];
  const owner: number[] = [];
  const centers: number[] = [];
  const footprints: Parameters<typeof buildWalls>[0][number][] = [];
  for (const f of fc.features) {
    if (f.geometry.type !== "Polygon") continue;
    const ring = f.geometry.coordinates[0];
    const n = ring.length - 1;
    if (n < 3) continue;
    const h = Math.max(Number(f.properties?.h ?? 9), 5);
    let cx = 0;
    let cy = 0;
    for (let i = 0; i < n; i++) {
      cx += ring[i][0];
      cy += ring[i][1];
    }
    cx /= n;
    cy /= n;
    const id = centers.length / 2;
    centers.push(cx, cy);
    const seed = hash01(cx * 1000, cy * 1000);
    footprints.push({ ring: ring.slice(0, n), feature: f, seed });
    // 벽면에서 12cm 바깥으로 띄워 겹침 깜빡임을 막는다
    const ox = toX(cx);
    const oy = toY(cy);
    const pts = ring.slice(0, n).map(([lng, lat]) => {
      const x = toX(lng);
      const y = toY(lat);
      const d = Math.hypot(x - ox, y - oy) || 1;
      return [x + ((x - ox) / d) * 0.12, y + ((y - oy) / d) * 0.12] as const;
    });
    // 12m 이상은 지붕 난간(buildings3d 의 1.2m 파라펫)이 있으므로 그 위로 올린다
    const top = h + (h >= 12 ? 1.35 : 0.25);
    for (let i = 0; i < n; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.6) continue;
      out.push(a[0], a[1], top, b[0], b[1], top, 0, h, seed);
      owner.push(id);
    }
    if (h >= 58) {
      const [x, y] = pts[0];
      out.push(x, y, top + 1.4, x + 0.05, y, top + 1.4, 2, h, seed);
      owner.push(id);
    }
    if (h < 15) continue;
    for (let i = 0; i < n; i++) {
      const p = pts[(i + n - 1) % n];
      const c = pts[i];
      const q = pts[(i + 1) % n];
      const ux = c[0] - p[0];
      const uy = c[1] - p[1];
      const vx = q[0] - c[0];
      const vy = q[1] - c[1];
      const turn = Math.abs(ux * vy - uy * vx) / (Math.hypot(ux, uy) * Math.hypot(vx, vy) || 1);
      // 거의 일직선인 꼭짓점은 모서리가 아니다
      if (turn < 0.45) continue;
      out.push(c[0], c[1], 0, c[0], c[1], top, 1, h, seed);
      owner.push(id);
    }
  }
  return {
    data: new Float32Array(out),
    count: owner.length,
    owner: new Uint16Array(owner),
    centers: new Float64Array(centers),
    walls: buildWalls(footprints),
  };
}

interface RoadGeometry {
  data: Float32Array;
  count: number;
  /** 인스턴스마다 [lngA, latA, lngB, latB] */
  ends: Float64Array;
}

function buildRoads(): RoadGeometry {
  const out: number[] = [];
  const ends: number[] = [];
  const STEP_M = 45;
  for (let r = 0; r < UIWANG_ROADS.length; r++) {
    const road = UIWANG_ROADS[r];
    // 지하 구간의 불빛이 땅 위에 떠다니지 않게 뺀다
    if (/지하|터널/.test(road.name)) continue;
    const small = /길$/.test(road.name);
    const density = road.expressway ? 0.72 : small ? 0.16 : 0.42;
    // 고속도로는 방향마다 선형이 따로 있어 한 방향, 나머지는 양방향 (우측통행)
    const lanes: [offset: number, reverse: boolean][] = road.expressway
      ? [
          [-1.9, false],
          [1.9, false],
        ]
      : [
          [2.4, false],
          [2.4, true],
        ];
    for (let l = 0; l < lanes.length; l++) {
      const [offset, reverse] = lanes[l];
      const path = reverse ? [...road.path].reverse() : road.path;
      const seed = hash01(r + 1, l + 7);
      let along = 0;
      for (let i = 0; i < path.length - 1; i++) {
        const [latA, lngA] = path[i];
        const [latB, lngB] = path[i + 1];
        const len = Math.hypot(toX(lngB) - toX(lngA), toY(latB) - toY(latA));
        if (len < 0.5) continue;
        const parts = Math.max(1, Math.ceil(len / STEP_M));
        for (let k = 0; k < parts; k++) {
          const t0 = k / parts;
          const t1 = (k + 1) / parts;
          const lng0 = lngA + (lngB - lngA) * t0;
          const lat0 = latA + (latB - latA) * t0;
          const lng1 = lngA + (lngB - lngA) * t1;
          const lat1 = latA + (latB - latA) * t1;
          out.push(
            toX(lng0), toY(lat0), 0, along + len * t0,
            toX(lng1), toY(lat1), 0, along + len * t1,
            seed, offset, density,
          );
          ends.push(lng0, lat0, lng1, lat1);
        }
        along += len;
      }
    }
  }
  return {
    data: new Float32Array(out),
    count: ends.length / 4,
    ends: new Float64Array(ends),
  };
}

/* ── WebGL ─────────────────────────────────────────────────── */

type GL = WebGL2RenderingContext;

function compile(gl: GL, vert: string, frag: string): WebGLProgram | null {
  const program = gl.createProgram();
  if (!program) return null;
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vert],
    [gl.FRAGMENT_SHADER, frag],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      console.warn("[cityLights] 셰이더 컴파일 실패:", gl.getShaderInfoLog(shader));
      return null;
    }
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn("[cityLights] 셰이더 링크 실패:", gl.getProgramInfoLog(program));
    return null;
  }
  return program;
}

interface Pass {
  program: WebGLProgram;
  vao: WebGLVertexArrayObject;
  buffers: WebGLBuffer[];
  uniforms: Map<string, WebGLUniformLocation | null>;
}

const TWEEN_MS = 700;

/** MapLibre 와 같은 방식으로 광원의 구면 좌표를 벡터로 바꾼다 */
function lightVector([r, azimuth, polar]: readonly [number, number, number]): RGB {
  const a = ((azimuth + 90) * Math.PI) / 180;
  const p = (polar * Math.PI) / 180;
  return [r * Math.cos(a) * Math.sin(p), r * Math.sin(a) * Math.sin(p), r * Math.cos(p)];
}

/** "#rrggbb" → 0~1 */
function hexToRgb(hex: string): RGB {
  const v = /^#[0-9a-f]{6}$/i.test(hex) ? parseInt(hex.slice(1), 16) : 0xffffff;
  return [(v >> 16) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
}

export class CityLightsLayer implements CustomLayerInterface {
  readonly id = CITY_LIGHTS_LAYER_ID;
  readonly type = "custom" as const;
  readonly renderingMode = "3d" as const;

  private map: MlMap | null = null;
  private gl: GL | null = null;
  private edges: EdgeGeometry | null = null;
  private roads: RoadGeometry | null = null;
  private ground: Float32Array | null = null;
  private edgePass: Pass | null = null;
  private roadPass: Pass | null = null;
  private wallPass: Pass | null = null;
  private wallGround: Float32Array | null = null;
  private facades: { day?: WebGLTexture | null; night?: WebGLTexture | null } = {};
  private groundTimer: number | null = null;
  private frameTimer: number | null = null;
  /** 지형이 켜졌는데 고도를 아직 못 받았으면 선이 땅속에 뜬다 — 받을 때까지 그리지 않는다 */
  private groundReady = false;
  private reducedMotion = false;
  private startedAt = 0;
  /** 조명 모드를 바꾼 시각 — 새 빛이 서서히 켜진다 */
  private switchedAt = -TWEEN_MS;
  private state: CityLightsState | null = null;
  private readonly matrix = new Float32Array(16);
  private readonly depth: [number, number] = [0, 0];

  onAdd(map: MlMap, gl: GL): void {
    this.map = map;
    this.gl = gl;
    this.startedAt = performance.now();
    this.reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    this.roads ??= buildRoads();
    this.facades = {};
    this.createPasses();
    map.on("sourcedata", this.onSourceData);
    map.on("terrain", this.queueGround);
    map.on("moveend", this.queueGround);
    document.addEventListener("visibilitychange", this.onVisibility);
    this.queueGround();
  }

  onRemove(map: MlMap, gl: GL): void {
    map.off("sourcedata", this.onSourceData);
    map.off("terrain", this.queueGround);
    map.off("moveend", this.queueGround);
    document.removeEventListener("visibilitychange", this.onVisibility);
    if (this.groundTimer != null) window.clearTimeout(this.groundTimer);
    if (this.frameTimer != null) window.clearTimeout(this.frameTimer);
    this.groundTimer = this.frameTimer = null;
    this.destroyPass(gl, this.edgePass);
    this.destroyPass(gl, this.roadPass);
    this.destroyPass(gl, this.wallPass);
    this.edgePass = this.roadPass = this.wallPass = null;
    for (const t of Object.values(this.facades)) if (t) gl.deleteTexture(t);
    this.facades = {};
    this.map = null;
    this.gl = null;
  }

  setBuildings(fc: GeoJSON.FeatureCollection): void {
    this.edges = buildEdges(fc);
    this.ground = new Float32Array(this.edges.count);
    this.wallGround = new Float32Array(this.edges.walls.count);
    if (this.gl) {
      this.destroyPass(this.gl, this.edgePass);
      this.destroyPass(this.gl, this.wallPass);
      this.edgePass = this.createEdgePass(this.gl);
      this.wallPass = this.createWallPass(this.gl);
    }
    this.queueGround();
    this.map?.triggerRepaint();
  }

  setState(next: CityLightsState): void {
    const prev = this.state;
    if (!prev || prev.mood !== next.mood || prev.xray !== next.xray) {
      this.switchedAt = performance.now();
    }
    this.state = next;
    this.map?.triggerRepaint();
  }

  render(gl: WebGLRenderingContext | GL, args: CustomRenderMethodInput): void {
    const map = this.map;
    const state = this.state;
    if (!map || !state) return;
    const walls = showsWalls(state.mood, state.quality, state.xray);
    if (state.quality === "low" && !walls) return;
    const gl2 = gl as GL;
    const look = LOOKS[state.xray ? "xray" : state.mood];
    const now = performance.now();
    const fadeIn = this.reducedMotion ? 1 : Math.min(1, (now - this.switchedAt) / TWEEN_MS);
    const time = this.reducedMotion ? 4 : (now - this.startedAt) / 1000;
    const zoom = map.getZoom();
    const pxPerM = (512 * 2 ** zoom) * M * map.getPixelRatio();
    const centerW = this.updateMatrix(args.defaultProjectionData.mainMatrix, map);

    gl2.enable(gl2.BLEND);
    gl2.blendEquation(gl2.FUNC_ADD);
    gl2.blendFunc(gl2.ONE, gl2.ONE_MINUS_SRC_ALPHA);
    gl2.enable(gl2.DEPTH_TEST);
    gl2.depthMask(false);
    gl2.disable(gl2.CULL_FACE);

    const shared = (pass: Pass) => {
      gl2.useProgram(pass.program);
      const u = pass.uniforms;
      gl2.uniformMatrix4fv(u.get("u_matrix")!, false, this.matrix);
      gl2.uniform2f(u.get("u_viewport")!, gl2.drawingBufferWidth, gl2.drawingBufferHeight);
      gl2.uniform1f(u.get("u_centerW")!, centerW);
      gl2.uniform2f(u.get("u_depth")!, this.depth[0], this.depth[1]);
      gl2.uniform1f(u.get("u_time")!, time);
      gl2.bindVertexArray(pass.vao);
      return u;
    };

    const grow = Math.min(1, Math.max(0, (zoom - state.growFrom) / (state.growTo - state.growFrom)));
    if (walls && state.buildings && this.groundReady && grow > 0.02) {
      this.drawWalls(gl2, state, grow, fadeIn);
    }
    if (state.quality === "low") {
      gl2.depthMask(true);
      if (fadeIn < 1) map.triggerRepaint();
      return;
    }

    if (this.roadPass && this.roads && look.traffic > 0) {
      const u = shared(this.roadPass);
      gl2.uniform1f(u.get("u_pxPerM")!, pxPerM);
      gl2.uniform1f(u.get("u_intensity")!, look.traffic * fadeIn);
      gl2.uniform3fv(u.get("u_head")!, look.head);
      gl2.uniform3fv(u.get("u_tail")!, look.tail);
      // 멀리서 볼수록 간격을 두 배씩 벌려 화면에서 비슷한 밀도를 유지한다
      const gap = 52 * 2 ** Math.min(4, Math.max(0, Math.round(16.2 - zoom)));
      gl2.uniform1f(u.get("u_gap")!, gap);
      gl2.drawArraysInstanced(gl2.TRIANGLE_STRIP, 0, 4, this.roads.count);
    }

    if (this.edgePass && this.edges && state.buildings && this.groundReady) {
      const u = shared(this.edgePass);
      // 전경에서는 선이 뭉쳐 하얗게 뜨므로 옅게, 동네로 들어올수록 또렷하게
      const zoomFade = 0.3 + 0.7 * Math.min(1, Math.max(0, (zoom - 12.6) / 2.4));
      const a = fadeIn * zoomFade;
      gl2.uniform1f(u.get("u_grow")!, grow);
      gl2.uniform1f(u.get("u_lift")!, state.liftM);
      gl2.uniform1f(u.get("u_minHeight")!, look.minHeight);
      gl2.uniform1f(u.get("u_lowFade")!, Math.min(1, Math.max(0.06, (zoom - 13.6) / 1.6)));
      gl2.uniform1f(u.get("u_width")!, look.width * map.getPixelRatio());
      gl2.uniform1f(u.get("u_halo")!, look.halo);
      gl2.uniform1f(u.get("u_glow")!, look.glow ? 1 : 0);
      gl2.uniform2f(u.get("u_kindAlpha")!, look.roof * a, look.vertical * a);
      gl2.uniform3fv(u.get("u_colors[0]")!, look.colors.flat());
      gl2.uniform1f(u.get("u_pulse")!, look.pulse * a);
      gl2.uniform1f(u.get("u_beacon")!, look.beacon * fadeIn);
      gl2.drawArraysInstanced(gl2.TRIANGLE_STRIP, 0, 4, this.edges.count);
    }
    gl2.bindVertexArray(null);
    gl2.depthMask(true);

    if (fadeIn < 1) map.triggerRepaint();
    else if (look.traffic > 0 || look.pulse > 0 || look.beacon > 0) this.queueFrame();
  }

  /* 내부 */

  private drawWalls(gl: GL, state: CityLightsState, grow: number, alpha: number): void {
    const pass = this.wallPass;
    if (!pass || !this.edges) return;
    const key = state.mood === "night" ? "night" : "day";
    if (this.facades[key] === undefined) this.facades[key] = createFacadeTexture(gl, key === "night");
    const texture = this.facades[key];
    if (!texture) return;
    gl.useProgram(pass.program);
    const u = pass.uniforms;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
    gl.uniform1i(u.get("u_facades")!, 0);
    gl.uniformMatrix4fv(u.get("u_matrix")!, false, this.matrix);
    gl.uniform2f(u.get("u_depth")!, this.depth[0], this.depth[1]);
    gl.uniform1f(u.get("u_grow")!, grow);
    gl.uniform1f(u.get("u_lift")!, state.liftM);
    // 지형을 켜면 MapLibre 도 건물 바닥을 10m 아래까지 내려 비탈의 틈을 막는다
    gl.uniform1f(u.get("u_skirt")!, this.map?.getTerrain() ? 10 : 0);
    gl.uniform1f(u.get("u_night")!, key === "night" ? 1 : 0);
    gl.uniform1f(u.get("u_alpha")!, alpha);
    gl.uniform3fv(u.get("u_lightPos")!, lightVector(state.light.position));
    gl.uniform3fv(u.get("u_lightColor")!, hexToRgb(state.light.color));
    gl.uniform1f(u.get("u_lightIntensity")!, state.light.intensity);
    // 뒷벽이 지붕 가장자리로 비치지 않게 카메라를 향한 벽만 그린다
    gl.enable(gl.CULL_FACE);
    gl.frontFace(gl.CCW);
    gl.cullFace(gl.BACK);
    gl.bindVertexArray(pass.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.edges.walls.count);
    gl.disable(gl.CULL_FACE);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
  }

  /** 지도 행렬에 기준점 이동·미터 배율을 배정밀도로 곱해 둔다. 화면 중심의 w 를 돌려준다 */
  private updateMatrix(m: ArrayLike<number>, map: MlMap): number {
    const out = this.matrix;
    for (let r = 0; r < 4; r++) {
      out[r] = m[r] * M;
      out[4 + r] = m[4 + r] * M;
      out[8 + r] = m[8 + r] * M;
      out[12 + r] = m[r] * ORIGIN_X + m[4 + r] * ORIGIN_Y + m[12 + r];
    }
    // 원근 투영에서 z 는 w 의 일차식(z = A·w + B)이다. 가장 큰 열로 A 를, 상수 열로 B 를 구한다
    const j = [0, 1, 2].reduce((best, k) =>
      Math.abs(out[k * 4 + 3]) > Math.abs(out[best * 4 + 3]) ? k : best,
    );
    const a = out[j * 4 + 2] / out[j * 4 + 3];
    this.depth[0] = a;
    this.depth[1] = out[14] - a * out[15];
    const c = map.getCenter();
    const cz = map.getCameraTargetElevation?.() ?? 0;
    const w = out[3] * toX(c.lng) + out[7] * toY(c.lat) + out[11] * cz + out[15];
    return Math.max(w, 1e-6);
  }

  /** 움직이는 빛은 초당 30장(표준 화질 20장)이면 충분하다. 매 프레임 그리지 않아 배터리를 아낀다 */
  private queueFrame(): void {
    if (this.reducedMotion || this.frameTimer != null || document.hidden) return;
    const interval = this.state?.quality === "high" ? 33 : 50;
    this.frameTimer = window.setTimeout(() => {
      this.frameTimer = null;
      this.map?.triggerRepaint();
    }, interval);
  }

  private readonly onVisibility = () => {
    if (!document.hidden) this.map?.triggerRepaint();
  };

  private readonly onSourceData = (e: { sourceId?: string; tile?: unknown }) => {
    if (e.sourceId === "terrain-dem" && e.tile) this.queueGround();
  };

  private readonly queueGround = () => {
    if (this.groundTimer != null) return;
    this.groundTimer = window.setTimeout(() => {
      this.groundTimer = null;
      this.refreshGround();
    }, 350);
  };

  /** 지형이 켜져 있으면 건물·도로의 바닥 고도를 다시 재서 GPU 로 올린다 */
  private refreshGround(): void {
    const map = this.map;
    const gl = this.gl;
    if (!map || !gl) return;
    const terrainOn = !!map.getTerrain();
    const at = (lng: number, lat: number) =>
      terrainOn ? (map.queryTerrainElevation([lng, lat]) ?? 0) : 0;
    let changed = false;

    if (this.edges) {
      const { centers, owner, walls } = this.edges;
      const perBuilding = new Float32Array(centers.length / 2);
      for (let i = 0; i < perBuilding.length; i++) {
        perBuilding[i] = at(centers[i * 2], centers[i * 2 + 1]);
      }
      this.groundReady = !terrainOn || perBuilding.some((z) => z !== 0);
      const sync = (pass: Pass | null, ground: Float32Array | null, owners: Uint16Array) => {
        if (!pass || !ground) return;
        let dirty = false;
        for (let i = 0; i < ground.length; i++) {
          const z = perBuilding[owners[i]];
          if (Math.abs(z - ground[i]) > 0.05) {
            ground[i] = z;
            dirty = true;
          }
        }
        if (!dirty) return;
        gl.bindBuffer(gl.ARRAY_BUFFER, pass.buffers[2]);
        gl.bufferData(gl.ARRAY_BUFFER, ground, gl.DYNAMIC_DRAW);
        changed = true;
      };
      sync(this.edgePass, this.ground, owner);
      sync(this.wallPass, this.wallGround, walls.owner);
    }
    if (this.roads && this.roadPass) {
      const { data, ends, count } = this.roads;
      let dirty = false;
      for (let i = 0; i < count; i++) {
        const za = at(ends[i * 4], ends[i * 4 + 1]);
        const zb = at(ends[i * 4 + 2], ends[i * 4 + 3]);
        const o = i * ROAD_STRIDE;
        if (Math.abs(za - data[o + 2]) > 0.05 || Math.abs(zb - data[o + 6]) > 0.05) {
          data[o + 2] = za;
          data[o + 6] = zb;
          dirty = true;
        }
      }
      if (dirty) {
        gl.bindBuffer(gl.ARRAY_BUFFER, this.roadPass.buffers[1]);
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
        changed = true;
      }
    }
    if (changed) {
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
      map.triggerRepaint();
    }
  }

  private createPasses(): void {
    const gl = this.gl;
    if (!gl) return;
    this.edgePass = this.createEdgePass(gl);
    this.roadPass = this.createRoadPass(gl);
    this.wallPass = this.createWallPass(gl);
  }

  private createWallPass(gl: GL): Pass | null {
    if (!this.edges || !this.wallGround) return null;
    const S = WALL_STRIDE * 4;
    return this.createPass(gl, WALL_VERT, WALL_FRAG, [
      { data: this.edges.walls.data, attrs: [["a_wall", 4, S, 0], ["a_dim", 4, S, 16], ["a_style", 2, S, 32]] },
      { data: this.wallGround, attrs: [["a_ground", 1, 4, 0]] },
    ]);
  }

  private createEdgePass(gl: GL): Pass | null {
    if (!this.edges || !this.ground) return null;
    const S = EDGE_STRIDE * 4;
    return this.createPass(gl, EDGE_VERT, EDGE_FRAG, [
      { data: this.edges.data, attrs: [["a_a", 3, S, 0], ["a_b", 3, S, 12], ["a_info", 3, S, 24]] },
      { data: this.ground, attrs: [["a_ground", 1, 4, 0]] },
    ]);
  }

  private createRoadPass(gl: GL): Pass | null {
    if (!this.roads) return null;
    const S = ROAD_STRIDE * 4;
    return this.createPass(gl, ROAD_VERT, ROAD_FRAG, [
      { data: this.roads.data, attrs: [["a_a", 4, S, 0], ["a_b", 4, S, 16], ["a_info", 3, S, 32]] },
    ]);
  }

  private createPass(
    gl: GL,
    vert: string,
    frag: string,
    streams: { data: Float32Array; attrs: [name: string, size: number, stride: number, offset: number][] }[],
  ): Pass | null {
    const program = compile(gl, vert, frag);
    const vao = gl.createVertexArray();
    if (!program || !vao) return null;
    gl.bindVertexArray(vao);
    const buffers: WebGLBuffer[] = [];
    const upload = (data: Float32Array) => {
      const buffer = gl.createBuffer()!;
      buffers.push(buffer);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    };
    upload(new Float32Array([0, -1, 0, 1, 1, -1, 1, 1]));
    const corner = gl.getAttribLocation(program, "a_corner");
    gl.enableVertexAttribArray(corner);
    gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 8, 0);
    for (const s of streams) {
      upload(s.data);
      for (const [name, size, stride, offset] of s.attrs) {
        const loc = gl.getAttribLocation(program, name);
        if (loc < 0) continue;
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, offset);
        gl.vertexAttribDivisor(loc, 1);
      }
    }
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);

    const uniforms = new Map<string, WebGLUniformLocation | null>();
    const total = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < total; i++) {
      const info = gl.getActiveUniform(program, i);
      if (info) uniforms.set(info.name, gl.getUniformLocation(program, info.name));
    }
    return { program, vao, buffers, uniforms };
  }

  private destroyPass(gl: GL, pass: Pass | null): void {
    if (!pass) return;
    for (const b of pass.buffers) gl.deleteBuffer(b);
    gl.deleteVertexArray(pass.vao);
    gl.deleteProgram(pass.program);
  }
}
