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
uniform sampler2D uTex1;
uniform sampler2D uTex2;
uniform sampler2D uTex3;

out vec4 fragColor;

#define BP_UV vUV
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
  // mask · mask_tex
  vec4 t0_tex = texture(uTex0, (v_uv_UV).xy);
  float v_mask_R = t0_tex.r;
  // maskF · mask_force
  float v_maskF_Value = (v_mask_R * 0.6);
  // time · TIME (12 fps)
  float v_time_Time = (floor(uTime * 12.0) / 12.0);
  // in_phase · TIME + 0.5
  float v_in_phase_Value = (v_time_Time + 0.5);
  // in_t · × −speed (y up)
  float v_in_t_Value = (v_in_phase_Value * -0.5);
  // in_scrollv · Scroll (0, t)
  vec3 v_in_scrollv_Vector = vec3(0.0, v_in_t_Value, 0.0);
  // in_uv · uv_in
  vec3 v_in_uv_Vector = v_uv_UV * vec3(1.0, 1.0, 1.0) + v_in_scrollv_Vector;
  // in_nuv · × noise_scl_in
  vec3 v_in_nuv_Vector = v_in_uv_Vector * vec3(0.2) + vec3(0.0, 0.0, 0.0);
  // in_noise · noise_tex
  vec4 t1_tex = texture(uTex1, (v_in_nuv_Vector).xy);
  vec3 v_in_noise_Color = t1_tex.rgb;
  // in_noi · noi_in = rg · 2 − 1
  vec3 v_in_noi_Vector = v_in_noise_Color * vec3(2.0) + vec3(-1.0);
  // in_nmuv · × normal_scl_in + noi
  vec3 v_in_nmuv_Vector = v_in_uv_Vector * vec3(2.0) + v_in_noi_Vector;
  // in_normal · normal_tex
  vec4 t2_tex = texture(uTex2, (v_in_nmuv_Vector).xy);
  vec3 v_in_normal_Color = t2_tex.rgb;
  // in_nrm · nrm_in = rgb · 2 − 1
  vec3 v_in_nrm_Vector = v_in_normal_Color * vec3(2.0) + vec3(-1.0);
  // in_dist · UV + nrm · distortion_scl_in
  vec3 v_in_dist_Vector = v_in_nrm_Vector * vec3(0.08) + v_uv_UV;
  // in_final · final_uv_in (mask)
  vec3 v_in_final_Result = mix(v_in_dist_Vector, (v_uv_UV), clamp(v_maskF_Value, 0.0, 1.0));
  // in_shape · draw_tex.g
  vec4 t3_tex = texture(uTex3, (v_in_final_Result).xy);
  float v_in_shape_G = t3_tex.g;
  // grad · Godot UV.y = 1 − V
  float v_grad_Value = (1.0 - v_uv_V);
  // colOut · color_out_a → b
  vec3 v_colOut_Result = mix(vec3(1.0, 0.0, 0.0), (vec3(1.0, 0.05127, 0.0)), clamp(v_grad_Value, 0.0, 1.0));
  // out_t · TIME × −speed (y up)
  float v_out_t_Value = (v_time_Time * -0.5);
  // out_scrollv · Scroll (0, t)
  vec3 v_out_scrollv_Vector = vec3(0.0, v_out_t_Value, 0.0);
  // out_uv · uv_out
  vec3 v_out_uv_Vector = v_uv_UV * vec3(1.0, 1.0, 1.0) + v_out_scrollv_Vector;
  // out_nuv · × noise_scl_out
  vec3 v_out_nuv_Vector = v_out_uv_Vector * vec3(0.4) + vec3(0.0, 0.0, 0.0);
  // out_noise · noise_tex
  vec4 t4_tex = texture(uTex1, (v_out_nuv_Vector).xy);
  vec3 v_out_noise_Color = t4_tex.rgb;
  // out_noi · noi_out = rg · 2 − 1
  vec3 v_out_noi_Vector = v_out_noise_Color * vec3(2.0) + vec3(-1.0);
  // out_nmuv · × normal_scl_out + noi
  vec3 v_out_nmuv_Vector = v_out_uv_Vector * vec3(1.5) + v_out_noi_Vector;
  // out_normal · normal_tex
  vec4 t5_tex = texture(uTex2, (v_out_nmuv_Vector).xy);
  vec3 v_out_normal_Color = t5_tex.rgb;
  // out_nrm · nrm_out = rgb · 2 − 1
  vec3 v_out_nrm_Vector = v_out_normal_Color * vec3(2.0) + vec3(-1.0);
  // out_dist · UV + nrm · distortion_scl_out
  vec3 v_out_dist_Vector = v_out_nrm_Vector * vec3(0.1) + v_uv_UV;
  // out_final · final_uv_out (mask)
  vec3 v_out_final_Result = mix(v_out_dist_Vector, (v_uv_UV), clamp(v_maskF_Value, 0.0, 1.0));
  // out_shape · draw_tex.r
  vec4 t6_tex = texture(uTex3, (v_out_final_Result).xy);
  float v_out_shape_R = t6_tex.r;
  // outside · outside · colour
  vec3 v_outside_Vector = (v_colOut_Result * v_out_shape_R);
  // colIn · color_in_a → b
  vec3 v_colIn_Result = mix(vec3(1.0, 1.0, 0.0), (vec3(1.0, 1.0, 0.21586)), clamp(v_grad_Value, 0.0, 1.0));
  // color · mix by inside
  vec3 v_color_Result = mix(v_outside_Vector, (v_colIn_Result), clamp(v_in_shape_G, 0.0, 1.0));
  // alpha · alpha
  float v_alpha_Result = mix(v_out_shape_R, (1.0), clamp(v_in_shape_G, 0.0, 1.0));
  // out · Material Output
  bp_normal_out = normalize(BP_NORMAL);
  return vec4(v_color_Result, clamp(v_alpha_Result, 0.0, 1.0));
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
