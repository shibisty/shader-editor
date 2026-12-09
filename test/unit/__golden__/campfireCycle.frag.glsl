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

float bp_maprange(float v, float a, float b, float c, float d) {
  float t = (b - a) != 0.0 ? (v - a) / (b - a) : 0.0;
  return c + t * (d - c);
}

float bp_hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}

float bp_sparks(vec2 uv, vec2 origin, float t, float amount, float speed, float spread, float height) {
  vec2 p = uv - origin;
  float y = p.y / max(height, 0.01);
  float cone = smoothstep(max(spread, 0.001) * (0.35 + y * 1.3), 0.0, abs(p.x)) * smoothstep(0.0, 0.06, p.y) * (1.0 - smoothstep(0.35, 1.0, y));
  float m = 0.0;
  for (int L = 0; L < 3; L++) {
    float fl = float(L);
    float sc = 22.0 + fl * 11.0;
    vec2 g = vec2(p.x * sc, (p.y - t * speed * (0.55 + 0.22 * fl)) * sc);
    g.x += sin(g.y * 0.3 + fl * 3.0 + t * 1.3) * 0.7;
    vec2 id = floor(g);
    vec2 f = fract(g) - 0.5;
    float h = bp_hash13(vec3(id, fl * 7.0 + 1.0));
    if (h > clamp(amount, 0.0, 1.0) * 0.3) continue;
    vec2 c = (vec2(bp_hash13(vec3(id, 3.1 + fl)), bp_hash13(vec3(id, 5.7 + fl))) - 0.5) * 0.7;
    vec2 d = f - c;
    d.y *= 0.3;
    float blink = 0.5 + 0.5 * sin(t * (5.0 + h * 40.0) + h * 60.0);
    m += smoothstep(0.075, 0.0, length(d)) * (0.4 + 0.6 * blink);
  }
  return m * cone;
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

vec4 bp_flame(vec2 uv, vec2 origin, float t, float intensity, float height, float width, float turb, float speed) {
  float I = clamp(intensity, 0.0, 1.5);
  float Ic = min(I, 1.0);
  float h = max(height * mix(0.28, 1.0, Ic), 0.02);
  float w = max(width * mix(2.4, 1.0, Ic), 0.02);
  vec2 p = uv - origin;
  float y = p.y / h;
  float yc = clamp(y, 0.0, 1.0);
  float sway = (bp_fbm(vec3(y * 1.3 - t * speed * 0.9, t * 0.45, 7.1), 2.0, 0.5) - 0.5) * 0.6 * w * yc;
  float x = (p.x - sway) / w;
  // rolling turbulence and vertical tongues, both rising
  vec3 q = vec3(x * 2.2, y * 2.0 - t * speed * 2.0, t * 0.4);
  float n = bp_fbm(q * 1.5, 4.0, 0.55) * 0.6 + bp_fbm(q * 3.4 + vec3(3.7, 0.0, 1.3), 3.0, 0.5) * 0.4;
  float tongues = bp_fbm(vec3(x * mix(8.0, 3.2, Ic), y * 0.9 - t * speed * 1.5, t * 0.3 + 9.0), 3.0, 0.5);
  // body: wide and round at the base, pointed at the top; flatter when the fire is low
  float halfWidth = mix(1.0, 0.1, pow(yc, mix(0.9, 1.5, Ic)));
  float body = 1.0 - abs(x) / halfWidth;
  float breakup = turb * mix(1.6, 0.85, Ic);
  float heat = body - (n - 0.38) * breakup * (0.5 + 1.2 * yc) - (tongues - 0.42) * breakup * (0.3 + 1.6 * yc) - max(y - 1.0, 0.0) * 1.6;
  heat *= smoothstep(-0.025 - 0.04 * n, 0.012, p.y); // ragged base, a little way down between the logs
  heat = max(heat, 0.0) * (0.6 + 0.6 * Ic) * smoothstep(0.0, 0.3, I); // almost only embers left at the very end
  float flicker = 0.85 + 0.3 * bp_fbm(vec3(t * 3.1, 0.5, 2.3), 2.0, 0.5);
  float glow = exp(-length(vec2(p.x / (w * 2.2), (p.y - h * 0.25) / (h * 1.1 + 0.05))) * 2.6) * (0.2 + 0.8 * Ic);
  return vec4(heat, glow * flicker, flicker, 0.0);
}

float bp_smoke(vec2 uv, vec2 origin, float t, float density, float drift, float height, float width) {
  vec2 p = uv - origin;
  float y = max(p.y, 0.0) / max(height, 0.01);
  float x = (p.x - drift * y * y * height) / (max(width, 0.01) * (0.45 + y * 1.4));
  vec3 q = vec3(p.x * 3.0 - drift * t * 0.12, p.y * 2.2 - t * 0.22, t * 0.07);
  float n = bp_fbm(q * 2.2, 5.0, 0.55);
  float plume = exp(-x * x * 1.6) * smoothstep(0.02, 0.2, y) * (1.0 - smoothstep(0.65, 1.15, y));
  return clamp(plume * smoothstep(0.32, 0.78, n) * density * 1.7, 0.0, 1.0);
}

vec4 bp_campground(vec2 uv, vec2 origin, float t, float intensity, float horizon, float radius, float logCount) {
  float ground = smoothstep(horizon + 0.015, horizon - 0.015, uv.y);
  vec2 d = (uv - origin) * vec2(1.0, 2.8);
  // fine gritty soil: high frequency, foreshortened toward the horizon
  float grit = bp_fbm(vec3(uv.x * 260.0, uv.y * 520.0, 0.0), 2.0, 0.5);
  float light = exp(-length(d) / max(radius, 0.01) * 2.6) * (0.65 + 0.7 * grit);
  float logs = 0.0;
  for (int i = 0; i < 12; i++) {
    float fi = float(i);
    if (fi >= logCount) break;
    float a = fi / max(logCount, 1.0) * 3.14159 + 0.3 + 0.35 * sin(fi * 2.3);
    vec2 dir = vec2(cos(a), sin(a) * 0.3 - 0.12);
    float len = 0.15 + 0.09 * fract(sin(fi * 12.9898) * 43758.5453);
    vec2 c = origin + vec2(0.012 * sin(fi * 5.1), -0.015);
    vec2 pa = uv - (c - dir * len);
    vec2 ba = dir * 2.0 * len;
    float k = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
    float r = 0.013 + 0.009 * fract(sin(fi * 7.77) * 1234.5);
    logs = max(logs, smoothstep(r, r * 0.55, length(pa - ba * k)));
  }
  float e = bp_fbm(vec3(uv * vec2(55.0, 90.0), t * 0.7), 3.0, 0.6);
  vec2 dn = (uv - origin) * vec2(1.0, 2.4) / max(radius * 0.38, 0.01);
  float near = exp(-dot(dn, dn));
  float embers = smoothstep(0.5, 0.78, e) * near * mix(0.3, 1.0, logs) * (0.35 + 0.65 * clamp(1.15 - intensity * 0.6, 0.0, 1.0)) * max(logs, ground);
  return vec4(light * ground, embers, logs, ground);
}

vec3 bp_normal_out = vec3(0.0, 0.0, 1.0); // object-space normal chosen by the graph

vec4 bp_surface() {
  // uv · Texture Coordinate
  vec3 v_uv_UV = vec3(BP_UV, 0.0);
  // time · Time
  float v_time_Time = uTime;
  // cycT · Cycle speed
  float v_cycT_Value = (v_time_Time * 0.25);
  // cycS · Math
  float v_cycS_Value = (sin(v_cycT_Value));
  // power · Fire strength
  float v_power_Result = clamp(bp_maprange(v_cycS_Value, -1.0, 1.0, 0.12, 1.05), min(0.12, 1.05), max(0.12, 1.05));
  // sparks · Sparks
  float v_sparks_Sparks = bp_sparks(v_uv_UV.xy, vec3(0.5, 0.38, 0.0).xy, v_time_Time, v_power_Result, 0.35, 0.12, 0.62);
  // flame · Flame
  vec4 t0_flame = bp_flame(v_uv_UV.xy, vec3(0.5, 0.3, 0.0).xy, v_time_Time, v_power_Result, 0.48, 0.17, 1.0, 1.0);
  float v_flame_Heat = t0_flame.x;
  float v_flame_Glow = t0_flame.y;
  float v_flame_Flicker = t0_flame.z;
  // smokeAmt · Smoke density
  float v_smokeAmt_Value = (v_power_Result * 0.7);
  // smoke · Smoke
  float v_smoke_Density = bp_smoke(v_uv_UV.xy, vec3(0.52, 0.42, 0.0).xy, v_time_Time, v_smokeAmt_Value, 0.35, 0.62, 0.12);
  // ground · Campfire Ground
  vec4 t1_ground = bp_campground(v_uv_UV.xy, vec3(0.5, 0.3, 0.0).xy, v_time_Time, v_power_Result, 0.5, 0.36, 8.0);
  float v_ground_Light = t1_ground.x;
  float v_ground_Embers = t1_ground.y;
  float v_ground_Logs = t1_ground.z;
  float v_ground_Ground = t1_ground.w;
  // firelight · Firelight
  vec3 v_firelight_Color = vec3(1.0, 0.25415, 0.05127);
  // lightAmt · Light × flicker
  float v_lightAmt_Value = (v_ground_Light * v_flame_Flicker);
  // lightPow · × strength
  float v_lightPow_Value = (v_lightAmt_Value * v_power_Result);
  // lightLvl · Light level
  float v_lightLvl_Value = (v_lightPow_Value * 0.55);
  // groundLit · Lit ground
  vec3 v_groundLit_Vector = (v_firelight_Color * v_lightLvl_Value);
  // sky · Night / ground
  vec3 v_sky_Result = mix(vec3(0.004, 0.004, 0.008), (v_groundLit_Vector), clamp(v_ground_Ground, 0.0, 1.0));
  // logLit · Logs lit by the fire
  vec3 v_logLit_Vector = (v_groundLit_Vector * 0.35);
  // logs · Logs
  vec3 v_logs_Result = mix(v_sky_Result, (v_logLit_Vector), clamp(v_ground_Logs, 0.0, 1.0));
  // embers · + embers
  vec3 v_embers_Result = mix(v_logs_Result, (v_logs_Result + vec3(3.0, 0.7, 0.12)), clamp(v_ground_Embers, 0.0, 1.0));
  // smokeCol · Smoke lit by the fire
  vec3 v_smokeCol_Result = mix(vec3(0.06, 0.06, 0.07), (vec3(0.6, 0.32, 0.16)), clamp(v_flame_Glow, 0.0, 1.0));
  // smokeMix · Smoke over
  vec3 v_smokeMix_Result = mix(v_embers_Result, (v_smokeCol_Result), clamp(v_smoke_Density, 0.0, 1.0));
  // haze · + haze
  vec3 v_haze_Result = mix(v_smokeMix_Result, (v_smokeMix_Result + vec3(0.3, 0.1, 0.025)), clamp(v_flame_Glow, 0.0, 1.0));
  // logShade · Logs in front
  float v_logShade_Value = (v_ground_Logs * 0.55);
  // heat · Heat → colour
  float t2_fac = v_flame_Heat;
  vec3 v_heat_Color = mix(mix(mix(mix(mix(mix(vec3(0.0, 0.0, 0.0), vec3(0.0, 0.0, 0.0), clamp((t2_fac - 0.0) / 0.08, 0.0, 1.0)), vec3(0.25415, 0.0075, 0.0), clamp((t2_fac - 0.08) / 0.12, 0.0, 1.0)), vec3(1.0, 0.08022, 0.0), clamp((t2_fac - 0.2) / 0.18, 0.0, 1.0)), vec3(1.0, 0.35153, 0.01444), clamp((t2_fac - 0.38) / 0.2, 0.0, 1.0)), vec3(1.0, 0.7454, 0.21586), clamp((t2_fac - 0.58) / 0.22, 0.0, 1.0)), vec3(1.0, 0.96469, 0.80695), clamp((t2_fac - 0.8) / 0.2, 0.0, 1.0));
  // fireHdr · Flame brightness
  vec3 v_fireHdr_Vector = (v_heat_Color * 2.6);
  // fireOcc · Flames behind logs
  vec3 v_fireOcc_Result = mix(v_fireHdr_Vector, (vec3(0.0, 0.0, 0.0)), clamp(v_logShade_Value, 0.0, 1.0));
  // fire · + flames
  vec3 v_fire_Result = mix(v_haze_Result, (v_haze_Result + v_fireOcc_Result), clamp(1.0, 0.0, 1.0));
  // spark · + sparks
  vec3 v_spark_Result = mix(v_fire_Result, (v_fire_Result + vec3(3.0, 1.1, 0.25)), clamp(v_sparks_Sparks, 0.0, 1.0));
  // tone · Tone Map
  vec3 t3_tm = max(v_spark_Result, vec3(0.0));
  vec3 v_tone_Color = clamp((t3_tm * (2.51 * t3_tm + 0.03)) / (t3_tm * (2.43 * t3_tm + 0.59) + 0.14), 0.0, 1.0);
  // out · Material Output
  bp_normal_out = normalize(BP_NORMAL);
  return vec4(v_tone_Color, clamp(1.0, 0.0, 1.0));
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
