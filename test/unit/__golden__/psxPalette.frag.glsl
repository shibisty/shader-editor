#version 300 es
precision highp float;
precision highp sampler2D;

in vec2 vUV;
in vec3 vPos;
in vec3 vNormal;
in vec3 vNormalV;
in vec3 vViewDir;
in vec3 vAffine;
in vec3 vVar_gouraud;
in float vVar_dist;

uniform float uTime;
uniform float uLit;
uniform float uSRGB;
uniform mat3 uNormalMat;
uniform sampler2D uTex0;
uniform sampler2D uTex1;

out vec4 fragColor;

#define BP_UV (vAffine.xy / vAffine.z)
#define BP_POS vPos
#define BP_NORMAL vNormal
#define BP_NORMALV vNormalV
#define BP_VIEWDIR vViewDir
#define BP_UVWT vec4(BP_UV, 0.0, 0.0)
#define BP_VCOLOR vec4(1.0)

vec3 bp_normal_out = vec3(0.0, 0.0, 1.0); // object-space normal chosen by the graph

vec4 bp_surface() {
  // uv · Texture Coordinate
  vec3 v_uv_UV = vec3(BP_UV, 0.0);
  float v_uv_V = BP_UV.y;
  // tex · Texture (point-sampled)
  vec2 t1_size = vec2(textureSize(uTex0, 0));
  vec4 t0_tex = textureLod(uTex0, (floor((v_uv_UV).xy * t1_size) + 0.5) / t1_size, 0.0);
  vec3 v_tex_Color = pow(t0_tex.rgb, vec3(2.2));
  // gouraud · Gouraud (per vertex)
  vec3 v_gouraud_Value = vVar_gouraud;
  // lit · Texture × light
  vec3 v_lit_Vector = (v_tex_Color * v_gouraud_Value);
  // dist · Distance (per vertex)
  float v_dist_Value = vVar_dist;
  // fog · Distance Fog
  float t2_start = 2.4;
  float t3_end = 4.2;
  float t4_fog = 1.0 - clamp((t3_end - v_dist_Value) / max(t3_end - t2_start, 0.0001), 0.0, 1.0);
  vec3 v_fog_Color = mix(v_lit_Vector, vec3(0.12, 0.1, 0.16), t4_fog);
  // post · Color precision
  float t5_levels = max(8.0, 1.0);
  vec3 v_post_Color = pow(floor(pow(max(v_fog_Color, vec3(0.0)), vec3(1.0 / 2.2)) * t5_levels) / t5_levels, vec3(2.2));
  // pick · Palette coordinate (average, V)
  vec3 v_pick_Vector = vec3(dot(v_post_Color, vec3(1.0 / 3.0)), v_uv_V, 0.0);
  // pal · Palette
  vec2 t7_size = vec2(textureSize(uTex1, 0));
  vec4 t6_tex = textureLod(uTex1, (floor((v_pick_Vector).xy * t7_size) + 0.5) / t7_size, 0.0);
  vec3 v_pal_Color = pow(t6_tex.rgb, vec3(2.2));
  // out · Material Output
  bp_normal_out = normalize(BP_NORMAL);
  return vec4(v_pal_Color, clamp(1.0, 0.0, 1.0));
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
