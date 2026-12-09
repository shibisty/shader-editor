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

// cg · Rings
void bp_custom_cg(vec3 p, float t, out float v, out vec3 c) {
  float d = length(p.xy - vec2(0.5));
  v = 0.5 + 0.5 * sin(d * 40.0 - t * 4.0);
  c = vec3(v, v * 0.6, 1.0 - v);
}

vec3 bp_normal_out = vec3(0.0, 0.0, 1.0); // object-space normal chosen by the graph

vec4 bp_surface() {
  // uv · Texture Coordinate
  vec3 v_uv_UV = vec3(BP_UV, 0.0);
  // time · Time
  float v_time_Time = uTime;
  // cg · Rings
  float t0_v = 0.0;
  vec3 t1_c = vec3(0.0);
  bp_custom_cg(v_uv_UV, v_time_Time, t0_v, t1_c);
  float v_cg_v = t0_v;
  vec3 v_cg_c = t1_c;
  // out · Material Output
  bp_normal_out = normalize(BP_NORMAL);
  return vec4(v_cg_c, clamp(v_cg_v, 0.0, 1.0));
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
