#version 300 es
precision highp float;
precision highp sampler2D;

in vec3 aPos;
in vec3 aNormal;
in vec2 aUV;

uniform mat4 uMVP;
uniform mat4 uModelView;
uniform float uTime;


out vec2 vUV;
out vec3 vPos;
out vec3 vNormal;
out vec3 vNormalV;
out vec3 vViewDir;
out vec3 vAffine; // UV · w and w: their ratio interpolates linearly in screen space (affine mapping)
out vec3 vVar_gouraud;
out float vVar_dist;

#define BP_UV aUV
#define BP_POS aPos
#define BP_NORMAL aNormal
#define BP_NORMALV (mat3(uModelView) * aNormal)
#define BP_VIEWDIR (-(uModelView * vec4(aPos, 1.0)).xyz)
#define BP_UVWT vec4(BP_UV, 0.0, 0.0)
#define BP_VCOLOR vec4(1.0)

vec3 bp_vertex_offset() {
  // light · Simple Light
  float t0_ndotl = max(dot(normalize(BP_NORMALV), normalize(vec3(0.5, 0.8, 0.6))), 0.0);
  vec3 v_light_Color = (vec3(0.25, 0.25, 0.3) + vec3(0.9, 0.85, 0.8) * t0_ndotl);
  // cam · Camera Data
  float v_cam_Distance = length(BP_VIEWDIR);
  // gouraud · Gouraud (per vertex) (per vertex)
  vVar_gouraud = v_light_Color;
  // dist · Distance (per vertex) (per vertex)
  vVar_dist = v_cam_Distance;
  return vec3(0.0, 0.0, 0.0);
}

void main() {
  vec3 pos = aPos + bp_vertex_offset();
  vUV = aUV;
  vPos = aPos;
  vNormal = aNormal;
  vNormalV = mat3(uModelView) * aNormal;
  vViewDir = -(uModelView * vec4(pos, 1.0)).xyz;
  gl_Position = uMVP * vec4(pos, 1.0);
  // PS1-style vertex snapping to a 160 × 120 grid per clip-space unit
  vec2 bp_grid = vec2(160.0, 120.0);
  gl_Position.xy = floor(bp_grid * gl_Position.xy / gl_Position.w) / bp_grid * gl_Position.w;
  vAffine = vec3(aUV * gl_Position.w, gl_Position.w);
}
