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

out vec4 fragColor;

#define BP_UV vUV
#define BP_POS vPos
#define BP_NORMAL vNormal
#define BP_NORMALV vNormalV
#define BP_VIEWDIR vViewDir
#define BP_UVWT vec4(BP_UV, 0.0, 0.0)
#define BP_VCOLOR vec4(1.0)

float bp_rain_h(float n) {
  return fract(sin(n * 127.1 + 0.73) * 43758.5453);
}

float bp_rain_h2(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float bp_rain_path(float y, float a, float b) {
  return 0.2 * sin(y * 2.3 + a) + 0.08 * sin(y * 5.1 + b);
}

vec4 bp_rain_slide(vec2 p, float t, float amount, float seed) {
  float col = floor(p.x);
  float h1 = bp_rain_h(col + seed);
  float h2 = bp_rain_h(col * 1.71 + seed + 3.1);
  float h3 = bp_rain_h(col * 2.37 + seed + 7.7);
  float period = 1.6 + h1 * 2.4;
  float yy = p.y + t * (0.25 + h2 * 0.5) + h3 * period;
  float row = floor(yy / period);
  float hr = bp_rain_h2(vec2(col, row) + seed);
  if (hr > amount) return vec4(0.0);
  float ly = yy - row * period;
  float cy = period * 0.25;
  float a = hr * 31.0;
  float b = h1 * 17.0;
  float lx = fract(p.x) - 0.5;
  float r = 0.16 + 0.08 * hr;
  vec2 d = vec2(lx - bp_rain_path(p.y - (ly - cy), a, b), (ly - cy) * 0.85);
  float mask = smoothstep(r, r * 0.55, length(d));
  float tr = (ly - cy) / (period * 0.6);
  float inTrail = step(0.0, tr) * step(tr, 1.0);
  float sp = 0.28;
  float tcell = floor(p.y / sp);
  vec2 td = vec2(lx - bp_rain_path((tcell + 0.5) * sp, a, b), (fract(p.y / sp) - 0.5) * sp);
  float ts = r * (0.25 + 0.35 * bp_rain_h2(vec2(col, tcell) + seed)) * (1.0 - tr);
  float tmask = ts > 0.002 ? smoothstep(ts, ts * 0.5, length(td)) * inTrail * step(0.3, bp_rain_h2(vec2(tcell, col) + seed + 5.0)) : 0.0;
  float trail = smoothstep(r * 1.2, r * 0.4, abs(lx - bp_rain_path(p.y, a, b))) * inTrail * (1.0 - tr * 0.6);
  if (mask >= tmask) return vec4(d / r, mask, trail);
  return vec4(td / max(ts, 0.001), tmask, trail);
}

vec3 bp_rain_static(vec2 p, float t, float amount, float seed) {
  vec2 id = floor(p);
  vec2 f = fract(p) - 0.5;
  vec3 h = vec3(bp_rain_h2(id + seed), bp_rain_h2(id * 1.3 + seed + 4.1), bp_rain_h2(id * 0.7 + seed + 9.3));
  vec2 c = (h.xy - 0.5) * 0.6;
  float life = fract(t * (0.05 + 0.1 * h.z) + h.x);
  float r = (0.1 + 0.22 * h.y) * smoothstep(0.0, 0.05, life) * smoothstep(1.0, 0.6, life) * step(h.z, amount * 0.75);
  vec2 d = f - c;
  if (r < 0.002) return vec3(0.0);
  return vec3(d / r, smoothstep(r, r * 0.5, length(d)));
}

vec4 bp_rain(vec2 uv, float t, float amount, float size, float aspect, float radial) {
  float scale = 6.0 / max(size, 0.05);
  vec2 q;
  vec2 tangent = vec2(1.0, 0.0);
  vec2 up = vec2(0.0, 1.0);
  if (radial > 0.5) {
    vec2 c = (uv - 0.5) * vec2(aspect, 1.0);
    float r = max(length(c), 0.0001);
    q = vec2(atan(c.y, c.x) / 6.2831853 * floor(scale * 4.0), -r * scale * 1.5);
    up = -c / r;
    tangent = vec2(-c.y, c.x) / r;
  } else {
    q = vec2(uv.x * aspect, uv.y) * scale;
  }
  vec4 s1 = bp_rain_slide(q, t, amount * 0.85, 0.0);
  vec4 s2 = bp_rain_slide(q * vec2(2.0, 1.7), t * 1.1, amount * 0.7, 11.3);
  vec3 st = bp_rain_static(q * vec2(1.5, 1.5), t, amount, 3.7);
  vec3 st2 = bp_rain_static(q * vec2(4.0, 4.0), t * 1.3, amount, 8.1);
  if (st2.z > st.z) st = st2;
  float trail = max(s1.w, s2.w);
  float m = st.z * (1.0 - trail);
  vec2 n = st.xy * m;
  if (s2.z > m) {
    m = s2.z;
    n = s2.xy * s2.z;
  }
  if (s1.z > m) {
    m = s1.z;
    n = s1.xy * s1.z;
  }
  return vec4(n.x * tangent + n.y * up, m, trail);
}

vec3 bp_umbrella(vec3 color, vec2 uv, float ribs, float aspect) {
  vec2 dir = vec2(uv.x, 1.0 - uv.y) - 0.5;
  dir.x *= aspect;
  float dist = length(dir);
  float ang = atan(dir.y, dir.x);
  float sector = 6.2831853 / max(ribs, 1.0);
  float secAng = mod(ang + sector * 0.5, sector) - sector * 0.5;
  float ribIdx = floor((ang + 3.14159265) / sector);
  float wobble = (sin(dist * 16.0 + ribIdx * 4.7) * 0.018 + sin(dist * 37.0 - ribIdx * 2.3) * 0.008) * dist;
  secAng += wobble * smoothstep(0.0, 0.1, dist);
  float screenDist = abs(secAng) * dist;
  float ribW = mix(0.006, 0.0008, smoothstep(0.0, 0.55, dist));
  float rib = (1.0 - smoothstep(ribW * 0.15, ribW, screenDist)) * (1.0 - smoothstep(0.55, 0.75, dist));
  float highlight = rib * 0.06 * max(0.0, step(0.0, secAng) * 2.0 - 1.0);
  float panelEdge = smoothstep(0.0, sector * 0.35 * max(0.01, dist), screenDist);
  float panelShade = (1.0 - panelEdge * panelEdge) * 0.025 * smoothstep(0.03, 0.25, dist);
  float panelTint = mod(ribIdx, 2.0) * 0.012 - 0.006;
  float cap = (1.0 - smoothstep(0.008, 0.016, dist)) * 0.18;
  float ring = max(0.0, 1.0 - abs(dist - 0.02) / 0.004) * 0.06;
  float vig = smoothstep(0.05, 0.7, dist);
  float darken = rib * 0.14 + panelShade + cap + ring + vig * vig * 0.14;
  return color * (1.0 - darken) + vec3(highlight + panelTint);
}

vec3 bp_normal_out = vec3(0.0, 0.0, 1.0); // object-space normal chosen by the graph

vec4 bp_surface() {
  // uv · Texture Coordinate
  vec3 v_uv_UV = vec3(BP_UV, 0.0);
  // time · Time
  float v_time_Time = uTime;
  // rain · Rain Drops
  vec4 t0_rain = bp_rain(v_uv_UV.xy, v_time_Time, clamp(1.0, 0.0, 1.0), 0.8, 1.0, 1.0);
  vec3 v_rain_Offset = vec3(t0_rain.xy * 0.2, 0.0);
  float v_rain_Mask = t0_rain.z;
  // walkx · Walk speed
  float v_walkx_Value = (v_time_Time * 0.03);
  // walkv · Walk offset
  vec3 v_walkv_Vector = vec3(v_walkx_Value, 0.0, 0.0);
  // walk · UV + walk
  vec3 v_walk_Vector = (v_uv_UV + v_walkv_Vector);
  // blur · Lights (blurred)
  vec4 t1_tex = texture(uTex0, (v_walk_Vector).xy);
  vec3 v_blur_Color = t1_tex.rgb;
  // refr · Walk + refraction
  vec3 v_refr_Vector = (v_walk_Vector + v_rain_Offset);
  // sharp · Lights (through the drops)
  vec4 t2_tex = texture(uTex1, (v_refr_Vector).xy);
  vec3 v_sharp_Color = t2_tex.rgb;
  // mix · Mix
  vec3 v_mix_Result = mix(v_blur_Color, (v_sharp_Color), clamp(v_rain_Mask, 0.0, 1.0));
  // ribs · Umbrella Ribs
  vec3 v_ribs_Color = bp_umbrella(v_mix_Result, v_uv_UV.xy, 8.0, 1.0);
  // out · Material Output
  bp_normal_out = normalize(BP_NORMAL);
  return vec4(v_ribs_Color, clamp(1.0, 0.0, 1.0));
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
