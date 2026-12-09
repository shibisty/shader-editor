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
uniform sampler2D uTex0;

out vec4 fragColor;

#define BP_UV vUV
#define BP_POS vPos
#define BP_NORMAL vNormal
#define BP_NORMALV vNormalV
#define BP_VIEWDIR vViewDir
#define BP_UVWT vec4(BP_UV, 0.0, 0.0)
#define BP_VCOLOR vec4(1.0)

vec3 bp_normalmap(vec3 tn, float strength, vec3 n, vec3 p, vec2 uv) {
  vec3 dp1 = dFdx(p);
  vec3 dp2 = dFdy(p);
  vec2 duv1 = dFdx(uv);
  vec2 duv2 = dFdy(uv);
  vec3 dp2perp = cross(dp2, n);
  vec3 dp1perp = cross(n, dp1);
  vec3 T = dp2perp * duv1.x + dp1perp * duv2.x;
  vec3 B = dp2perp * duv1.y + dp1perp * duv2.y;
  float invmax = inversesqrt(max(max(dot(T, T), dot(B, B)), 0.0000001));
  vec3 t = tn * 2.0 - 1.0;
  t.xy *= strength;
  return normalize(t.x * (T * invmax) + t.y * (B * invmax) + t.z * n);
}

vec3 bp_normal_out = vec3(0.0, 0.0, 1.0); // object-space normal chosen by the graph

vec4 bp_surface() {
  // uv · Texture Coordinate
  vec3 v_uv_UV = vec3(BP_UV, 0.0);
  // map · Mapping
  vec3 v_map_Vector = v_uv_UV * vec3(3.0, 3.0, 1.0) + vec3(0.0, 0.0, 0.0);
  // img · Normal image
  vec4 t0_tex = texture(uTex0, (v_map_Vector).xy);
  vec3 v_img_Color = t0_tex.rgb;
  // nm · Normal Map
  vec3 v_nm_Normal = bp_normalmap(v_img_Color, 1.6, normalize(BP_NORMAL), BP_POS, BP_UV);
  // out · Material Output
  bp_normal_out = v_nm_Normal;
  return vec4(vec3(0.57758, 0.18782, 0.04519), clamp(1.0, 0.0, 1.0));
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
