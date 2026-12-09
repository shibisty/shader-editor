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

#define BP_UV aUV
#define BP_POS aPos
#define BP_NORMAL aNormal
#define BP_NORMALV (mat3(uModelView) * aNormal)
#define BP_VIEWDIR (-(uModelView * vec4(aPos, 1.0)).xyz)
#define BP_UVWT vec4(BP_UV, 0.0, 0.0)
#define BP_VCOLOR vec4(1.0)

vec3 bp_vertex_offset() {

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
}
