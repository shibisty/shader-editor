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

float bp_hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}

float bp_vnoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = mix(bp_hash13(i), bp_hash13(i + vec3(1.0, 0.0, 0.0)), f.x);
  float b = mix(bp_hash13(i + vec3(0.0, 1.0, 0.0)), bp_hash13(i + vec3(1.0, 1.0, 0.0)), f.x);
  float c = mix(bp_hash13(i + vec3(0.0, 0.0, 1.0)), bp_hash13(i + vec3(1.0, 0.0, 1.0)), f.x);
  float d = mix(bp_hash13(i + vec3(0.0, 1.0, 1.0)), bp_hash13(i + vec3(1.0, 1.0, 1.0)), f.x);
  return mix(mix(a, b, f.y), mix(c, d, f.y), f.z);
}

float bp_fbm(vec3 p, float detail, float rough) {
  float sum = 0.0;
  float amp = 1.0;
  float norm = 0.0;
  float freq = 1.0;
  float oct = clamp(detail, 0.0, 8.0) + 1.0;
  for (int i = 0; i < 9; i++) {
    float w = clamp(oct - float(i), 0.0, 1.0);
    if (w <= 0.0) break;
    sum += w * amp * bp_vnoise(p * freq);
    norm += w * amp;
    amp *= rough;
    freq *= 2.0;
  }
  return sum / max(norm, 0.00001);
}

vec3 bp_bump(float h, float strength, vec3 n, vec3 p) {
  vec3 dpdx = dFdx(p);
  vec3 dpdy = dFdy(p);
  float dhdx = dFdx(h);
  float dhdy = dFdy(h);
  vec3 r1 = cross(dpdy, n);
  vec3 r2 = cross(n, dpdx);
  float det = dot(dpdx, r1);
  vec3 grad = sign(det) * (dhdx * r1 + dhdy * r2);
  return normalize(abs(det) * n - strength * grad);
}

vec3 bp_normal_out = vec3(0.0, 0.0, 1.0); // object-space normal chosen by the graph

vec4 bp_surface() {
  // uv · Texture Coordinate
  vec3 v_uv_UV = vec3(BP_UV, 0.0);
  // noise · Noise Texture
  vec3 t0_p = v_uv_UV * 7.0;
  float v_noise_Fac = bp_fbm(t0_p, 4.0, 0.55);
  // ramp · Color Ramp
  float t1_fac = v_noise_Fac;
  vec3 v_ramp_Color = mix(mix(vec3(0.04374, 0.02315, 0.01229), vec3(0.39157, 0.14413, 0.04519), clamp((t1_fac - 0.0) / 0.6, 0.0, 1.0)), vec3(0.81485, 0.55834, 0.27468), clamp((t1_fac - 0.6) / 0.4, 0.0, 1.0));
  // bump · Bump
  vec3 v_bump_Normal = bp_bump(v_noise_Fac, 0.25, normalize(BP_NORMAL), BP_POS);
  // out · Material Output
  bp_normal_out = v_bump_Normal;
  return vec4(v_ramp_Color, clamp(1.0, 0.0, 1.0));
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
