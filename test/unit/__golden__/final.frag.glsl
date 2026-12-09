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
  // color · Color
  vec3 v_color_Color = vec3(1.0, 1.0, 1.0);
  // mask · Mask
  vec3 v_mask_Color = vec3(1.0);
  float v_mask_Alpha = 1.0;
  // vcol · Vertex Color
  vec3 v_vcol_Color = BP_VCOLOR.rgb;
  float v_vcol_Alpha = BP_VCOLOR.a;
  // mulEm · Multiply
  vec3 v_mulEm_Result = (v_color_Color * v_mask_Color * v_vcol_Color);
  // uvBase · Texture Coordinates
  vec3 v_uvBase_UV = vec3(BP_UV, 0.0);
  // b1speed · Noise Scroll Speed 1
  vec3 v_b1speed_Vector = vec3(0.5, 0.1, 0.0);
  // time · Time
  float v_time_Time = uTime;
  // b1move · Scroll (speed × time)
  vec3 v_b1move_Vector = (v_b1speed_Vector * v_time_Time);
  // b1tile · Noise Tiling 1
  vec3 v_b1tile_Vector = vec3(0.7, 0.8, 0.0);
  // vtx · Vertex TexCoord
  float v_vtx_W = BP_UVWT.z;
  float v_vtx_T = BP_UVWT.w;
  // vtxApp · Append
  vec3 v_vtxApp_Vector = vec3(v_vtx_W, v_vtx_T, 0.0);
  // b1add · Add
  vec3 v_b1add_Vector = (v_b1tile_Vector + v_vtxApp_Vector);
  // b1map · Panner 1
  vec3 v_b1map_Vector = v_uvBase_UV * v_b1add_Vector + v_b1move_Vector;
  // b1noise · Noise 1
  vec3 t0_p = v_b1map_Vector * 8.0;
  float v_b1noise_Fac = bp_fbm(t0_p, 4.0, 0.5);
  // b2speed · Noise Scroll Speed 2
  vec3 v_b2speed_Vector = vec3(0.3, -0.1, 0.0);
  // b2move · Scroll (speed × time)
  vec3 v_b2move_Vector = (v_b2speed_Vector * v_time_Time);
  // b2tile · Noise Tiling 2
  vec3 v_b2tile_Vector = vec3(0.5, 1.0, 0.0);
  // b2add · Add
  vec3 v_b2add_Vector = (v_b2tile_Vector + v_vtxApp_Vector);
  // b2map · Panner 2
  vec3 v_b2map_Vector = v_uvBase_UV * v_b2add_Vector + v_b2move_Vector;
  // b2noise · Noise 2
  vec3 t1_p = v_b2map_Vector * 8.0;
  float v_b2noise_Fac = bp_fbm(t1_p, 4.0, 0.5);
  // intensity · Intensity
  float v_intensity_Value = 3.0;
  // uvBorder · Texture Coordinates
  vec3 v_uvBorder_UV = vec3(BP_UV, 0.0);
  // r1speed · Border Scroll Speed 1
  vec3 v_r1speed_Vector = vec3(0.5, 0.0, 0.0);
  // r1move · Scroll (speed × time)
  vec3 v_r1move_Vector = (v_r1speed_Vector * v_time_Time);
  // r1tile · Border Tiling 1
  vec3 v_r1tile_Vector = vec3(0.7, 1.4, 0.0);
  // r1add · Add
  vec3 v_r1add_Vector = (v_r1tile_Vector + v_vtxApp_Vector);
  // r1map · Border Panner 1
  vec3 v_r1map_Vector = v_uvBorder_UV * v_r1add_Vector + v_r1move_Vector;
  // r1noise · Border Noise 1
  vec3 t2_p = v_r1map_Vector * 8.0;
  float v_r1noise_Fac = bp_fbm(t2_p, 3.0, 0.5);
  // r2speed · Border Scroll Speed 2
  vec3 v_r2speed_Vector = vec3(0.7, 0.0, 0.0);
  // r2move · Scroll (speed × time)
  vec3 v_r2move_Vector = (v_r2speed_Vector * v_time_Time);
  // r2tile · Border Tiling 2
  vec3 v_r2tile_Vector = vec3(1.0, 1.8, 0.0);
  // r2add · Add
  vec3 v_r2add_Vector = (v_r2tile_Vector + v_vtxApp_Vector);
  // r2map · Border Panner 2
  vec3 v_r2map_Vector = v_uvBorder_UV * v_r2add_Vector + v_r2move_Vector;
  // r2noise · Border Noise 2
  vec3 t3_p = v_r2map_Vector * 8.0;
  float v_r2noise_Fac = bp_fbm(t3_p, 3.0, 0.5);
  // mulN · Multiply
  float v_mulN_Value = (v_r1noise_Fac * v_r2noise_Fac);
  // texB · Texture Coordinates
  float v_texB_U = BP_UV.x;
  float v_texB_V = BP_UV.y;
  // borderH · BorderHorizontal
  float v_borderH_Result = v_texB_V;
  // addB · Add
  float v_addB_Value = (v_mulN_Value + v_borderH_Result);
  // borderIntensity · Border Intensity
  float v_borderIntensity_Value = 5.0;
  // m3 · Multiply
  float v_m3_Result = (v_addB_Value * v_borderIntensity_Value);
  // borderThreshold · Border Threshold
  float v_borderThreshold_Value = 2.0;
  // borderSmooth · Border Smoothness
  float v_borderSmooth_Value = 1.0;
  // sub · Subtract
  float v_sub_Value = (v_borderThreshold_Value - v_borderSmooth_Value);
  // ss · Smoothstep
  float v_ss_Result = (v_borderThreshold_Value > v_sub_Value ? smoothstep(v_sub_Value, v_borderThreshold_Value, v_m3_Result) : step(v_sub_Value, v_m3_Result));
  // mulOp · Multiply
  float v_mulOp_Result = (v_b1noise_Fac * v_b2noise_Fac * v_intensity_Value * v_mask_Alpha * v_ss_Result * v_vcol_Alpha);
  // sat · Saturate
  float v_sat_Value = clamp(v_mulOp_Result, 0.0, 1.0);
  // out · VFX_FireFlow
  bp_normal_out = normalize(BP_NORMAL);
  return vec4(v_mulEm_Result, clamp(v_sat_Value, 0.0, 1.0));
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
