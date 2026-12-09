#version 300 es
precision highp float;
precision highp sampler2D;

in vec3 aPos;
in vec3 aNormal;
in vec2 aUV;

uniform mat4 uMVP;
uniform mat4 uModelView;
uniform float uTime;
uniform sampler2D uTex1;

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
  // uvW · Texture Coordinates
  vec3 v_uvW_UV = vec3(BP_UV, 0.0);
  // waveMap · WaveMap
  vec4 t0_tex = texture(uTex1, (v_uvW_UV).xy);
  float v_waveMap_R = t0_tex.r;
  // waveSize · WaveSize
  float v_waveSize_Value = 4.0;
  // mulA · Multiply
  float v_mulA_Value = (v_waveMap_R * v_waveSize_Value);
  // time · Time
  float v_time_Time = uTime;
  // waveSpeed · WaveSpeed
  float v_waveSpeed_Value = 2.0;
  // timeS · Time × WaveSpeed
  float v_timeS_Value = (v_time_Time * v_waveSpeed_Value);
  // addW · Add
  float v_addW_Value = (v_mulA_Value + v_timeS_Value);
  // sinW · Sin
  float v_sinW_Value = (sin(v_addW_Value));
  // waveAmount · WaveAmount
  float v_waveAmount_Value = 0.0;
  // mulW · Multiply
  float v_mulW_Result = (v_sinW_Value * v_waveMap_R * v_waveAmount_Value);
  // appendW · Append
  vec3 v_appendW_Vector = vec3(v_mulW_Result, 0.0, 0.0);
  return v_appendW_Vector;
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
