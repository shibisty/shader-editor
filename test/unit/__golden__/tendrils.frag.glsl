#version 300 es
precision highp float;
precision highp sampler2D;

in vec2 vUV;
in vec3 vPos;
in vec3 vNormal;
in vec3 vNormalV;
in vec3 vViewDir;

uniform float uTime;
uniform float uLit;
uniform float uSRGB;
uniform mat3 uNormalMat;


out vec4 fragColor;

#define BP_UV vUV
#define BP_POS vPos
#define BP_NORMAL vNormal
#define BP_NORMALV vNormalV
#define BP_VIEWDIR vViewDir
#define BP_UVWT vec4(BP_UV, 0.0, 0.0)
#define BP_VCOLOR vec4(1.0)

float bp_th(float n) {
  return fract(sin(n * 43.1 + 17.3) * 43758.5453);
}

float bp_tendril_growth(float id, float t, vec4 flow, vec3 ph) {
  float phase = fract(t * flow.w + bp_th(id * 3.71));
  float gEnd = ph.x;
  float hEnd = gEnd + ph.y;
  float rEnd = hEnd + ph.z;
  if (phase < gEnd) return smoothstep(0.0, 1.0, phase / gEnd);
  if (phase < hEnd) return 1.0;
  if (phase < rEnd) return 1.0 - smoothstep(0.0, 1.0, (phase - hEnd) / ph.z);
  return 0.0;
}

vec3 bp_tendril_point(float id, float u, float growth, float t, vec4 flow) {
  vec3 seed = vec3(0.15 + bp_th(id * 1.17) * 0.7, 0.02, 0.15 + bp_th(id * 2.31 + 9.1) * 0.7);
  float freq = flow.y * (0.6 + bp_th(id * 4.19) * 0.8);
  float phase = bp_th(id * 5.53) * 6.28318;
  float spd = flow.z * (0.7 + bp_th(id * 7.11) * 0.6);
  float a1 = u * freq + phase + t * spd;
  float a2 = u * freq * 1.2 + phase + t * spd * 0.9;
  float a3 = u * freq * 2.3 + t * spd * 1.7 + bp_th(id * 8.23) * 6.28;
  float a4 = u * freq * 1.9 + t * spd * 1.3 + bp_th(id * 9.17) * 6.28;
  float xOff = flow.x * (sin(a1) + 0.35 * sin(a3)) * u;
  float zOff = flow.x * (cos(a2) + 0.35 * cos(a4)) * u;
  return vec3(seed.x + xOff, seed.y + u * growth * (1.0 - seed.y - 0.01), seed.z + zOff);
}

float bp_ray_sphere(vec3 ro, vec3 rd, vec3 c, float r) {
  vec3 oc = ro - c;
  float b = dot(oc, rd);
  float det = b * b - dot(oc, oc) + r * r;
  if (det < 0.0) return -1.0;
  float t = -b - sqrt(det);
  return t > 0.0 ? t : -1.0;
}

float bp_sphere_shadow(vec3 p, vec3 L, vec3 c, float r, float strength, float soft) {
  vec3 oc = p - c;
  float b = dot(oc, L);
  if (b > 0.0) return 1.0;
  float d = sqrt(max(0.0, dot(oc, oc) - b * b));
  return mix(1.0 - strength, 1.0, smoothstep(r * 0.25, r * (1.0 + 1.2 * soft), d));
}

vec3 bp_tendril_trace(vec3 ro, vec3 rd, vec3 L, float t, vec4 geo, vec4 flow, vec3 ph, vec4 wall, vec2 tsh, vec3 shp,
                      vec3 wallCol, vec3 wallShadowCol, vec3 colA, vec3 colB,
                      out float hitWall, out vec3 wallPos, out vec3 wallN) {
  vec3 inv = 1.0 / rd;
  vec3 tFv = max(-ro * inv, (1.0 - ro) * inv);
  float tFar = min(min(tFv.x, tFv.y), tFv.z);
  vec3 n0;
  if (tFv.x <= tFv.y && tFv.x <= tFv.z) n0 = vec3(-sign(rd.x), 0.0, 0.0);
  else if (tFv.y <= tFv.z) n0 = vec3(0.0, -sign(rd.y), 0.0);
  else n0 = vec3(0.0, 0.0, -sign(rd.z));
  vec3 wp = ro + rd * tFar;

  float tNearest = tFar;
  float hitId = -1.0;
  float hitU = 0.0;
  vec3 hitC = vec3(0.0);
  float shadow = 1.0;
  int count = int(geo.x);
  for (int i = 0; i < 16; i++) {
    if (i >= count) break;
    float fi = float(i);
    float growth = bp_tendril_growth(fi, t, flow, ph);
    if (growth <= 0.002) continue;
    for (int j = 0; j < 28; j++) {
      float u = float(j) / 27.0;
      if (u > growth) break;
      vec3 c = bp_tendril_point(fi, u, growth, t, flow);
      float r = mix(geo.y, geo.z, u);
      float ts = bp_ray_sphere(ro, rd, c, r);
      if (ts > 0.0 && ts < tNearest) {
        tNearest = ts;
        hitId = fi;
        hitU = u;
        hitC = c;
      }
      shadow *= bp_sphere_shadow(wp, L, c, r * shp.z, shp.x, shp.y);
    }
  }

  hitWall = 0.0;
  wallPos = vec3(0.0);
  wallN = vec3(0.0);
  if (hitId >= 0.0) {
    vec3 p = ro + rd * tNearest;
    vec3 n = normalize(p - hitC);
    float diff = max(dot(n, L), 0.0);
    float spec = pow(max(dot(n, normalize(L - rd)), 0.0), 48.0) * tsh.x;
    float rim = pow(1.0 - max(dot(n, -rd), 0.0), 2.5) * tsh.y;
    vec3 tcol = mix(colA, colB, bp_th(hitId * 13.17)) * mix(0.85, 1.1, hitU);
    return tcol * (wall.x * 0.8 + diff) + vec3(spec) + tcol * rim;
  }
  vec3 lit = wallCol * (wall.x + max(dot(n0, L), 0.0) * wall.y);
  vec3 absN = abs(n0);
  vec3 dFaces = min(wp, 1.0 - wp) * (1.0 - absN) + absN;
  float ao = mix(1.0, smoothstep(0.0, 0.15, min(min(dFaces.x, dFaces.y), dFaces.z)), wall.w);
  hitWall = 1.0;
  wallPos = wp;
  wallN = n0;
  return mix(wallShadowCol, lit, shadow) * ao;
}

vec3 bp_tendril_room(vec3 ro, vec3 rd, vec3 L, float t, vec4 geo, vec4 flow, vec3 ph, vec4 wall, vec2 tsh, vec3 shp,
                     vec3 wallCol, vec3 wallShadowCol, vec3 colA, vec3 colB) {
  float hw;
  vec3 wp;
  vec3 wn;
  vec3 col = bp_tendril_trace(ro, rd, L, t, geo, flow, ph, wall, tsh, shp, wallCol, wallShadowCol, colA, colB, hw, wp, wn);
  if (hw > 0.5 && wall.z > 0.0) {
    float hw2;
    vec3 wp2;
    vec3 wn2;
    vec3 refl = bp_tendril_trace(wp + wn * 0.001, reflect(rd, wn), L, t, geo, flow, ph, wall, tsh, shp, wallCol, wallShadowCol, colA, colB, hw2, wp2, wn2);
    col = mix(col, refl, wall.z);
  }
  return col;
}

vec3 bp_normal_out = vec3(0.0, 0.0, 1.0); // object-space normal chosen by the graph

vec4 bp_surface() {
  // uv · Texture Coordinate
  vec3 v_uv_UV = vec3(BP_UV, 0.0);
  // cam · Camera Ray
  vec2 t0_vp = vec2(0.5, 0.5);
  float t1_focal = 2.0;
  vec3 v_cam_Origin = vec3(t0_vp, -t1_focal);
  vec3 v_cam_Direction = normalize(vec3(v_uv_UV.xy - t0_vp, t1_focal));
  // light · Light Direction
  float t2_az = -0.35;
  float t3_el = 0.55;
  vec3 v_light_Direction = normalize(vec3(t2_az, t3_el, -sqrt(max(0.1, 1.0 - t2_az * t2_az - t3_el * t3_el))));
  // time · Time
  float v_time_Time = uTime;
  // speed · TIME × speed
  float v_speed_Value = (v_time_Time * 0.6);
  // room · Tendril Room
  vec3 t4_room = bp_tendril_room(v_cam_Origin, normalize(v_cam_Direction), normalize(v_light_Direction), v_speed_Value, vec4(6.0, 0.04, 0.012, 0.0), vec4(0.18, 3.0, 1.0, 0.08), vec3(0.4, 0.15, 0.3), vec4(0.38, 0.95, 0.0, 0.45), vec2(0.4, 0.25), vec3(0.75, 0.6, 1.1), vec3(0.8, 0.81, 0.84), vec3(0.1, 0.1, 0.12), vec3(0.65, 0.95, 0.75), vec3(0.95, 0.55, 0.85));
  vec3 v_room_Color = t4_room;
  // border · Frame Border
  vec2 t5_uv = v_uv_UV.xy;
  float t6_w = 0.02;
  float t7_edge = t6_w > 0.0 ? 1.0 - smoothstep(t6_w * 0.6, t6_w, min(min(t5_uv.x, 1.0 - t5_uv.x), min(t5_uv.y, 1.0 - t5_uv.y))) : 0.0;
  vec3 v_border_Color = mix(v_room_Color, vec3(1.0, 1.0, 1.0) * 1.0, t7_edge);
  // tone · Tone Map
  vec3 t8_tm = max(v_border_Color, vec3(0.0));
  vec3 v_tone_Color = (t8_tm / (1.0 + t8_tm * 0.12));
  // out · Material Output
  bp_normal_out = normalize(BP_NORMAL);
  return vec4(v_tone_Color, clamp(1.0, 0.0, 1.0));
}

void main() {
  vec4 s = bp_surface();
  vec3 col = s.rgb;
  if (uLit > 0.5) {
    vec3 L = normalize(vec3(0.5, 0.8, 0.6));
    col *= 0.35 + 0.65 * max(dot(normalize(uNormalMat * bp_normal_out), L), 0.0);
  }
  if (uSRGB > 0.5) col = pow(max(col, vec3(0.0)), vec3(1.0 / 2.2));
  fragColor = vec4(col, s.a);
}
