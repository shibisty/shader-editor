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

float bp_spl_h(float n) {
  return fract(sin(n * 91.345 + 3.17) * 47453.5453);
}

float bp_spl_map(vec3 p, float u, vec4 shp, vec2 sim) {
  float S = shp.x;
  float d = 1e5;
  float rd = S * 0.22;
  if (u < 0.2) {
    float k = clamp(u / 0.18, 0.0, 1.0);
    vec3 q = p - vec3(0.0, rd + (1.0 - k * k) * S * 5.0, 0.0);
    q.y /= 1.0 + 0.3 * k;
    d = (length(q) - rd) * 0.8;
  }
  float s = (u - 0.18) / 0.82;
  if (s <= 0.0) return d;
  float R = S * (0.3 + 0.7 * sqrt(s));
  float Hc = shp.y * S * smoothstep(0.0, 0.1, s) * (1.0 - smoothstep(0.4, 0.85, s));
  float rxz = length(p.xz);
  if (Hc > 0.0005) {
    float a = atan(p.z, p.x);
    float N = max(shp.z, 3.0);
    float cell = floor(a / 6.2831853 * N + 0.5);
    float jit = bp_spl_h(cell + 17.0);
    float spk = pow(0.5 + 0.5 * cos(a * N), 6.0) * smoothstep(0.03, 0.3, s) * (0.5 + jit);
    float top = Hc * (0.7 + 0.65 * spk);
    float yn = clamp(p.y / Hc, 0.0, 1.0);
    float wob = sim.y * S * 0.025 * sin(a * 17.0 + p.y / S * 9.0 + s * 14.0) * sin(a * 7.0 - p.y / S * 6.0 + jit);
    float wallR = R + max(p.y, 0.0) * 0.5 + wob;
    float th = S * 0.055 * (1.0 - 0.65 * yn) + 0.0015;
    float crown = max(abs(rxz - wallR) - th, p.y - top);
    float tor = length(vec2(rxz - R * 1.02, p.y - S * 0.02)) - S * 0.08 * (1.0 - smoothstep(0.45, 1.0, s));
    float k = S * 0.04;
    float hh = clamp(0.5 + 0.5 * (tor - crown) / k, 0.0, 1.0);
    crown = mix(tor, crown, hh) - k * hh * (1.0 - hh);
    // a bead of water gathering at the tip of the nearest spike
    float ac = cell / N * 6.2831853;
    float topc = Hc * (0.7 + 0.65 * smoothstep(0.03, 0.3, s) * (0.5 + jit));
    vec3 tip = vec3(cos(ac) * (R + topc * 0.5), topc + S * 0.02, sin(ac) * (R + topc * 0.5));
    float br = S * 0.05 * smoothstep(0.12, 0.3, s) * (1.0 - smoothstep(0.55, 0.8, s)) * (0.6 + 0.8 * jit);
    if (br > 0.0005) {
      float bead = length(p - tip) - br;
      float kb = S * 0.03;
      float hb = clamp(0.5 + 0.5 * (bead - crown) / kb, 0.0, 1.0);
      crown = mix(bead, crown, hb) - kb * hb * (1.0 - hb);
    }
    d = min(d, crown);
  }
  // droplets thrown from the spike tips: ballistic, shrinking
  for (int i = 0; i < 32; i++) {
    float fi = float(i);
    if (fi >= shp.w) break;
    float h1 = bp_spl_h(fi * 1.7 + 0.3);
    float h2 = bp_spl_h(fi * 2.9 + 1.1);
    float h3 = bp_spl_h(fi * 4.3 + 2.2);
    float sl = 0.1 + 0.25 * h1;
    if (s < sl) continue;
    float tau = (s - sl) * 2.2;
    float ang = (fi + h2 * 0.6) / max(shp.w, 1.0) * 6.2831853;
    float hl = shp.y * S * (0.9 + 0.4 * h3);
    float rl = S * (0.3 + 0.7 * sqrt(sl)) + hl * 0.5;
    float rad = rl + S * (0.5 + 1.1 * h3) * tau;
    float y = hl + S * (1.2 + 1.8 * h2) * tau - S * 6.0 * tau * tau;
    float r = S * (0.03 + 0.04 * h3) * (1.0 - 0.25 * min(tau, 1.0));
    if (y < -r) continue;
    d = min(d, length(p - vec3(cos(ang) * rad, y, sin(ang) * rad)) - r);
  }
  return d;
}

vec3 bp_spl_normal(vec3 p, float u, vec4 shp, vec2 sim) {
  vec2 e = vec2(0.0007, 0.0);
  return normalize(vec3(
    bp_spl_map(p + e.xyy, u, shp, sim) - bp_spl_map(p - e.xyy, u, shp, sim),
    bp_spl_map(p + e.yxy, u, shp, sim) - bp_spl_map(p - e.yxy, u, shp, sim),
    bp_spl_map(p + e.yyx, u, shp, sim) - bp_spl_map(p - e.yyx, u, shp, sim)));
}

float bp_spl_march(vec3 ro, vec3 rd, float tmax, float u, vec4 shp, vec2 sim, int steps) {
  float t = 0.0;
  for (int i = 0; i < 110; i++) {
    if (i >= steps) break;
    float d = bp_spl_map(ro + rd * t, u, shp, sim);
    if (d < 0.0004 + 0.0004 * t) return t;
    t += d;
    if (t > tmax) break;
  }
  return -1.0;
}

vec3 bp_spl_env(vec3 dir, vec3 L, vec3 sky, vec3 lightCol) {
  float l = max(dot(dir, L), 0.0);
  // dim studio: haze toward the horizon, a key light on one side, a backlight behind the scene,
  // a strip light overhead and a softbox on the other side: curved water picks them up as streaks
  vec3 c = sky * (0.35 + 1.1 * pow(1.0 - abs(dir.y), 4.0));
  c += lightCol * (pow(l, 4.0) * 0.18 + pow(l, 30.0) * 0.7 + pow(l, 500.0) * 8.0);
  vec3 back = normalize(vec3(0.45, 0.35, 1.0));
  c += lightCol * pow(max(dot(dir, back), 0.0), 14.0) * 0.3;
  c += lightCol * smoothstep(0.8, 0.97, dir.y) * 1.4;
  c += lightCol * smoothstep(0.75, 0.9, -dir.x) * smoothstep(-0.1, 0.3, dir.y) * 0.3;
  return c;
}

vec2 bp_spl_ripple(vec2 xz, float u, vec4 shp, vec2 sim) {
  float s = (u - 0.18) / 0.82;
  if (s <= 0.0) return vec2(0.0);
  float S = shp.x;
  float r = length(xz) + 1e-5;
  vec2 g = vec2(0.0);
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    float front = S * (0.4 + 2.6 * s) - fk * S * 0.35;
    float w = S * 0.22;
    float env = exp(-pow((r - front) / w, 2.0)) * (1.0 - s) * sim.x * 0.06;
    g += xz / r * env * cos((r - front) / S * 18.0) * (1.0 - fk * 0.25);
  }
  return g;
}

/** Wet stone: dark, grainy, glinting, mirror-like at grazing angles. */
vec3 bp_spl_stone(vec3 p, vec3 rd, vec3 L, float u, vec4 shp, vec2 sim, vec3 groundCol, vec3 sky, vec3 lightCol, out vec3 n, out float F) {
  vec2 g = bp_spl_ripple(p.xz, u, shp, sim);
  vec2 cell = floor(p.xz * 700.0);
  float grain = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
  float blot = fract(sin(dot(floor(p.xz * 45.0), vec2(39.3, 11.7))) * 15731.743);
  // grains tilt the normal a little: they glint
  vec2 jit = (vec2(grain, fract(grain * 7.13)) - 0.5) * 0.08;
  n = normalize(vec3(-g.x, 1.0, -g.y)); // the mirror stays clean; only the glints use the grain
  vec3 gn = normalize(vec3(-g.x + jit.x, 1.0, -g.y + jit.y));
  vec3 base = groundCol * (0.5 + 0.7 * grain * grain + 0.35 * blot);
  vec3 col = base * (0.3 + 0.7 * max(dot(n, L), 0.0));
  col += lightCol * pow(max(dot(reflect(rd, gn), L), 0.0), 80.0) * 1.5 * step(0.85, grain);
  F = clamp(0.03 + 0.97 * pow(1.0 - max(dot(n, -rd), 0.0), 5.0), 0.0, 1.0) * 0.75 + 0.1;
  return col;
}

/** Fine ripples on the water sheet (shading only): they break the highlights up. */
vec3 bp_spl_bump(vec3 p, vec3 n, float detail) {
  vec3 b = vec3(sin(p.y * 140.0 + p.x * 60.0), sin(p.x * 120.0 - p.z * 80.0), sin(p.z * 130.0 + p.y * 70.0));
  b += 0.5 * vec3(sin(p.z * 310.0 - p.y * 90.0), sin(p.y * 280.0 + p.z * 110.0), sin(p.x * 290.0 + p.y * 150.0));
  return normalize(n + b * 0.06 * detail);
}

/** What is seen along rd from p when there is no more water: the wet stone (with its mirror) or the studio. */
vec3 bp_spl_behind(vec3 p, vec3 rd, vec3 L, float u, vec4 shp, vec2 sim, vec3 groundCol, vec3 sky, vec3 lightCol) {
  if (rd.y >= -1e-4) return bp_spl_env(rd, L, sky, lightCol);
  vec3 gp = p - rd * (p.y / rd.y);
  vec3 gn;
  float gF;
  vec3 stone = bp_spl_stone(gp, rd, L, u, shp, sim, groundCol, sky, lightCol, gn, gF);
  return mix(stone, bp_spl_env(reflect(rd, gn), L, sky, lightCol), gF);
}

/** A water surface at p (normal n) seen along rd, with behind = what shows through it. */
vec3 bp_spl_surface(vec3 n, vec3 rd, vec3 behind, vec3 L, vec3 tint, vec3 sky, vec3 lightCol) {
  float ndv = max(dot(n, -rd), 0.0);
  float F = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);
  vec3 rr = reflect(rd, n);
  vec3 col = mix(tint * behind, bp_spl_env(rr, L, sky, lightCol), F);
  col += tint * (0.015 + 0.1 * pow(1.0 - ndv, 3.0)) * lightCol;
  col += lightCol * (pow(max(dot(rr, L), 0.0), 350.0) * 12.0 + pow(max(dot(rr, L), 0.0), 40.0) * 0.6 + pow(max(rr.y, 0.0), 60.0) * 1.5);
  return col;
}

/** Water hit at p: look through the thin sheet (it bends the view a little) to the far wall of the crown or the stone. */
vec3 bp_spl_water(vec3 p, vec3 n, vec3 rd, vec3 L, float u, vec4 shp, vec2 sim, vec3 tint, vec3 groundCol, vec3 sky, vec3 lightCol, bool deep) {
  vec3 nb = bp_spl_bump(p, n, sim.y);
  vec3 tr = refract(rd, nb, 0.75);
  vec3 dir = dot(tr, tr) < 0.5 ? rd : normalize(mix(rd, tr, 0.35));
  vec3 start = p - n * shp.x * 0.14; // past the sheet
  vec3 behind;
  float tb = deep ? bp_spl_march(start, dir, 2.0, u, shp, sim, 60) : -1.0;
  if (tb > 0.0) {
    vec3 q = start + dir * tb;
    vec3 nq = bp_spl_bump(q, bp_spl_normal(q, u, shp, sim), sim.y);
    vec3 tq = refract(dir, nq, 0.75);
    behind = bp_spl_surface(nq, dir, bp_spl_behind(q, dot(tq, tq) < 0.5 ? dir : tq, L, u, shp, sim, groundCol, sky, lightCol), L, tint, sky, lightCol);
  } else {
    behind = bp_spl_behind(start, dir, L, u, shp, sim, groundCol, sky, lightCol);
  }
  return bp_spl_surface(nb, rd, behind, L, tint, sky, lightCol);
}

vec3 bp_splash(vec3 ro, vec3 rd, vec3 L, float time, vec3 center, vec4 shp, vec3 sim, vec3 tint, vec3 groundCol, vec3 sky, vec3 lightCol) {
  vec2 sm = sim.yz;
  float u = fract(time / max(sim.x, 0.1));
  vec3 o = ro - center;
  float tg = rd.y < -1e-4 ? -o.y / rd.y : 1e5;
  float th = bp_spl_march(o, rd, min(tg, 12.0), u, shp, sm, 110);
  if (th > 0.0) {
    vec3 p = o + rd * th;
    return bp_spl_water(p, bp_spl_normal(p, u, shp, sm), rd, L, u, shp, sm, tint, groundCol, sky, lightCol, true);
  }
  if (tg > 1e4) return bp_spl_env(rd, L, sky, lightCol);
  vec3 p = o + rd * tg;
  vec3 n;
  float F;
  vec3 col = bp_spl_stone(p, rd, L, u, shp, sm, groundCol, sky, lightCol, n, F);
  vec3 rr = reflect(rd, n);
  vec3 refl = bp_spl_env(rr, L, sky, lightCol);
  if (length(p.xz) < shp.x * 6.0) {
    // the splash mirrored in the wet surface
    float tw = bp_spl_march(p + n * 0.002, rr, 3.0, u, shp, sm, 60);
    if (tw > 0.0) {
      vec3 q = p + n * 0.002 + rr * tw;
      refl = bp_spl_water(q, bp_spl_normal(q, u, shp, sm), rr, L, u, shp, sm, tint, groundCol, sky, lightCol, false);
    }
  }
  col = mix(col, refl, F);
  // distance haze, as with a shallow depth of field
  return mix(col, bp_spl_env(rd, L, sky, lightCol), smoothstep(2.0, 9.0, tg) * 0.5);
}

vec3 bp_normal_out = vec3(0.0, 0.0, 1.0); // object-space normal chosen by the graph

vec4 bp_surface() {
  // uv · Texture Coordinate
  vec3 v_uv_UV = vec3(BP_UV, 0.0);
  // cam · Camera Ray
  vec2 t0_vp = vec2(0.5, 0.68);
  float t1_focal = 2.6;
  vec3 v_cam_Origin = vec3(t0_vp, -t1_focal);
  vec3 v_cam_Direction = normalize(vec3(v_uv_UV.xy - t0_vp, t1_focal));
  // light · Light Direction
  float t2_az = 0.45;
  float t3_el = 0.62;
  vec3 v_light_Direction = normalize(vec3(t2_az, t3_el, -sqrt(max(0.1, 1.0 - t2_az * t2_az - t3_el * t3_el))));
  // time · Time
  float v_time_Time = uTime;
  // splash · Water Splash
  vec3 t4_splash = bp_splash(v_cam_Origin, normalize(v_cam_Direction), normalize(v_light_Direction), v_time_Time, vec3(0.5, 0.18, 1.1), vec4(0.25, 1.3, 16.0, 22.0), vec3(2.6, 1.0, 1.0), vec3(0.7913, 0.85499, 0.9131), vec3(0.02315, 0.02843, 0.03689), vec3(0.03, 0.04, 0.055), vec3(0.68669, 0.7913, 1.0));
  vec3 v_splash_Color = t4_splash;
  // tone · Tone Map
  vec3 t5_tm = max(v_splash_Color, vec3(0.0));
  vec3 v_tone_Color = clamp((t5_tm * (2.51 * t5_tm + 0.03)) / (t5_tm * (2.43 * t5_tm + 0.59) + 0.14), 0.0, 1.0);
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
