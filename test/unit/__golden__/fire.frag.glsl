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

vec3 bp_normal_out = vec3(0.0, 0.0, 1.0); // object-space normal chosen by the graph

vec4 bp_surface() {
  // uv · Texture Coordinates
  vec3 v_uv_UV = vec3(BP_UV, 0.0);
  // speed1 · Noise Scroll Speed 1
  vec3 v_speed1_Vector = vec3(0.5, 0.1, 0.0);
  // time · Time
  float v_time_Time = uTime;
  // move1 · Scroll 1 (speed × time)
  vec3 v_move1_Vector = (v_speed1_Vector * v_time_Time);
  // tile1 · Noise Tiling 1
  vec3 v_tile1_Vector = vec3(0.7, 0.8, 0.0);
  // map1 · Panner 1
  vec3 v_map1_Vector = v_uv_UV * v_tile1_Vector + v_move1_Vector;
  // noise1 · Noise 1
  vec3 t0_p = v_map1_Vector * 8.0;
  float v_noise1_Fac = bp_fbm(t0_p, 4.0, 0.5);
  // speed2 · Noise Scroll Speed 2
  vec3 v_speed2_Vector = vec3(0.3, -0.1, 0.0);
  // move2 · Scroll 2 (speed × time)
  vec3 v_move2_Vector = (v_speed2_Vector * v_time_Time);
  // tile2 · Noise Tiling 2
  vec3 v_tile2_Vector = vec3(0.5, 1.0, 0.0);
  // map2 · Panner 2
  vec3 v_map2_Vector = v_uv_UV * v_tile2_Vector + v_move2_Vector;
  // noise2 · Noise 2
  vec3 t1_p = v_map2_Vector * 8.0;
  float v_noise2_Fac = bp_fbm(t1_p, 4.0, 0.5);
  // mul · Multiply
  float v_mul_Value = (v_noise1_Fac * v_noise2_Fac);
  // intensity · Intensity
  float v_intensity_Value = 1.0;
  // mul2 · Multiply × Intensity
  float v_mul2_Value = (v_mul_Value * v_intensity_Value);
  // sat · Saturate
  float v_sat_Value = clamp(v_mul2_Value, 0.0, 1.0);
  // ramp · Fire colour
  float t2_fac = v_sat_Value;
  vec3 v_ramp_Color = mix(mix(mix(vec3(0.01033, 0.00152, 0.0), vec3(0.45079, 0.01764, 0.0), clamp((t2_fac - 0.0) / 0.15, 0.0, 1.0)), vec3(1.0, 0.19462, 0.01033), clamp((t2_fac - 0.15) / 0.2, 0.0, 1.0)), vec3(1.0, 0.81485, 0.39157), clamp((t2_fac - 0.35) / 0.25, 0.0, 1.0));
  // out · VFX_FireFlow
  bp_normal_out = normalize(BP_NORMAL);
  return vec4(v_ramp_Color, clamp(v_sat_Value, 0.0, 1.0));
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
