// GLSL helper functions. A node asks for them by name (c.use('fbm')); the compiler emits each once,
// dependencies first.
export interface Helper {
  code: string;
  /** Helpers this one calls. */
  deps?: string[];
}

export const HELPERS: Record<string, Helper> = {
  hash13: {
    code: `float bp_hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}`,
  },
  hash33: {
    code: `vec3 bp_hash33(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}`,
  },
  vnoise: {
    deps: ['hash13'],
    code: `float bp_vnoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = mix(bp_hash13(i), bp_hash13(i + vec3(1.0, 0.0, 0.0)), f.x);
  float b = mix(bp_hash13(i + vec3(0.0, 1.0, 0.0)), bp_hash13(i + vec3(1.0, 1.0, 0.0)), f.x);
  float c = mix(bp_hash13(i + vec3(0.0, 0.0, 1.0)), bp_hash13(i + vec3(1.0, 0.0, 1.0)), f.x);
  float d = mix(bp_hash13(i + vec3(0.0, 1.0, 1.0)), bp_hash13(i + vec3(1.0, 1.0, 1.0)), f.x);
  return mix(mix(a, b, f.y), mix(c, d, f.y), f.z);
}`,
  },
  fbm: {
    deps: ['vnoise'],
    code: `float bp_fbm(vec3 p, float detail, float rough) {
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
}`,
  },
  voronoi: {
    deps: ['hash33'],
    code: `vec4 bp_voronoi(vec3 p, float rnd) {
  vec3 g = floor(p);
  vec3 f = fract(p);
  float best = 8.0;
  vec3 cell = vec3(0.0);
  for (int z = -1; z <= 1; z++) {
    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        vec3 o = vec3(float(x), float(y), float(z));
        vec3 h = bp_hash33(g + o);
        vec3 d = o + mix(vec3(0.5), h, rnd) - f;
        float dist = length(d);
        if (dist < best) {
          best = dist;
          cell = bp_hash33(g + o + 7.7);
        }
      }
    }
  }
  return vec4(best, cell);
}`,
  },
  checker: {
    code: `float bp_checker(vec3 p) {
  vec3 q = floor(p);
  return mod(q.x + q.y + q.z, 2.0);
}`,
  },
  fresnel: {
    code: `float bp_fresnel(float ior, vec3 n, vec3 v) {
  float f0 = (1.0 - ior) / (1.0 + ior);
  f0 *= f0;
  float c = clamp(1.0 - max(dot(normalize(n), normalize(v)), 0.0), 0.0, 1.0);
  return f0 + (1.0 - f0) * pow(c, 5.0);
}`,
  },
  normalmap: {
    code: `vec3 bp_normalmap(vec3 tn, float strength, vec3 n, vec3 p, vec2 uv) {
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
}`,
  },
  bump: {
    code: `vec3 bp_bump(float h, float strength, vec3 n, vec3 p) {
  vec3 dpdx = dFdx(p);
  vec3 dpdy = dFdy(p);
  float dhdx = dFdx(h);
  float dhdy = dFdy(h);
  vec3 r1 = cross(dpdy, n);
  vec3 r2 = cross(n, dpdx);
  float det = dot(dpdx, r1);
  vec3 grad = sign(det) * (dhdx * r1 + dhdy * r2);
  return normalize(abs(det) * n - strength * grad);
}`,
  },
  maprange: {
    code: `float bp_maprange(float v, float a, float b, float c, float d) {
  float t = (b - a) != 0.0 ? (v - a) / (b - a) : 0.0;
  return c + t * (d - c);
}`,
  },
  tendrils: {
    // Ray-traced box room (0..1 cube) with tendrils of beads growing from the floor: grow / hold / retract
    // cycles, layered sine wobble, soft shadows on the walls and an optional mirror bounce.
    // geo = (count, base radius, tip radius, -), flow = (amplitude, frequency, speed, growth speed),
    // ph = (grow, hold, retract fractions), wall = (ambient, brightness, reflection, corner AO),
    // tsh = (specular, glow), shp = (shadow strength, softness, radius).
    code: `float bp_th(float n) {
  return fract(sin(n * 43.1 + 17.3) * 43758.5453);
}

float bp_tendril_growth(float id, float t, vec4 flow, vec3 ph) {
  float phase = fract(t * flow.w + bp_th(id * 3.71));
  float gEnd = ph.x;
  float hEnd = gEnd + ph.y;
  float rEnd = hEnd + ph.z;
  if (phase < gEnd) return smoothstep(0.0, 1.0, phase / gEnd);
  if (phase < hEnd) return 1.0;
  if (phase < rEnd) return 1.0 - smoothstep(0.0, 1.0, (phase - hEnd) / ph.z);
  return 0.0;
}

vec3 bp_tendril_point(float id, float u, float growth, float t, vec4 flow) {
  vec3 seed = vec3(0.15 + bp_th(id * 1.17) * 0.7, 0.02, 0.15 + bp_th(id * 2.31 + 9.1) * 0.7);
  float freq = flow.y * (0.6 + bp_th(id * 4.19) * 0.8);
  float phase = bp_th(id * 5.53) * 6.28318;
  float spd = flow.z * (0.7 + bp_th(id * 7.11) * 0.6);
  float a1 = u * freq + phase + t * spd;
  float a2 = u * freq * 1.2 + phase + t * spd * 0.9;
  float a3 = u * freq * 2.3 + t * spd * 1.7 + bp_th(id * 8.23) * 6.28;
  float a4 = u * freq * 1.9 + t * spd * 1.3 + bp_th(id * 9.17) * 6.28;
  float xOff = flow.x * (sin(a1) + 0.35 * sin(a3)) * u;
  float zOff = flow.x * (cos(a2) + 0.35 * cos(a4)) * u;
  return vec3(seed.x + xOff, seed.y + u * growth * (1.0 - seed.y - 0.01), seed.z + zOff);
}

float bp_ray_sphere(vec3 ro, vec3 rd, vec3 c, float r) {
  vec3 oc = ro - c;
  float b = dot(oc, rd);
  float det = b * b - dot(oc, oc) + r * r;
  if (det < 0.0) return -1.0;
  float t = -b - sqrt(det);
  return t > 0.0 ? t : -1.0;
}

float bp_sphere_shadow(vec3 p, vec3 L, vec3 c, float r, float strength, float soft) {
  vec3 oc = p - c;
  float b = dot(oc, L);
  if (b > 0.0) return 1.0;
  float d = sqrt(max(0.0, dot(oc, oc) - b * b));
  return mix(1.0 - strength, 1.0, smoothstep(r * 0.25, r * (1.0 + 1.2 * soft), d));
}

vec3 bp_tendril_trace(vec3 ro, vec3 rd, vec3 L, float t, vec4 geo, vec4 flow, vec3 ph, vec4 wall, vec2 tsh, vec3 shp,
                      vec3 wallCol, vec3 wallShadowCol, vec3 colA, vec3 colB,
                      out float hitWall, out vec3 wallPos, out vec3 wallN) {
  vec3 inv = 1.0 / rd;
  vec3 tFv = max(-ro * inv, (1.0 - ro) * inv);
  float tFar = min(min(tFv.x, tFv.y), tFv.z);
  vec3 n0;
  if (tFv.x <= tFv.y && tFv.x <= tFv.z) n0 = vec3(-sign(rd.x), 0.0, 0.0);
  else if (tFv.y <= tFv.z) n0 = vec3(0.0, -sign(rd.y), 0.0);
  else n0 = vec3(0.0, 0.0, -sign(rd.z));
  vec3 wp = ro + rd * tFar;

  float tNearest = tFar;
  float hitId = -1.0;
  float hitU = 0.0;
  vec3 hitC = vec3(0.0);
  float shadow = 1.0;
  int count = int(geo.x);
  for (int i = 0; i < 16; i++) {
    if (i >= count) break;
    float fi = float(i);
    float growth = bp_tendril_growth(fi, t, flow, ph);
    if (growth <= 0.002) continue;
    for (int j = 0; j < 28; j++) {
      float u = float(j) / 27.0;
      if (u > growth) break;
      vec3 c = bp_tendril_point(fi, u, growth, t, flow);
      float r = mix(geo.y, geo.z, u);
      float ts = bp_ray_sphere(ro, rd, c, r);
      if (ts > 0.0 && ts < tNearest) {
        tNearest = ts;
        hitId = fi;
        hitU = u;
        hitC = c;
      }
      shadow *= bp_sphere_shadow(wp, L, c, r * shp.z, shp.x, shp.y);
    }
  }

  hitWall = 0.0;
  wallPos = vec3(0.0);
  wallN = vec3(0.0);
  if (hitId >= 0.0) {
    vec3 p = ro + rd * tNearest;
    vec3 n = normalize(p - hitC);
    float diff = max(dot(n, L), 0.0);
    float spec = pow(max(dot(n, normalize(L - rd)), 0.0), 48.0) * tsh.x;
    float rim = pow(1.0 - max(dot(n, -rd), 0.0), 2.5) * tsh.y;
    vec3 tcol = mix(colA, colB, bp_th(hitId * 13.17)) * mix(0.85, 1.1, hitU);
    return tcol * (wall.x * 0.8 + diff) + vec3(spec) + tcol * rim;
  }
  vec3 lit = wallCol * (wall.x + max(dot(n0, L), 0.0) * wall.y);
  vec3 absN = abs(n0);
  vec3 dFaces = min(wp, 1.0 - wp) * (1.0 - absN) + absN;
  float ao = mix(1.0, smoothstep(0.0, 0.15, min(min(dFaces.x, dFaces.y), dFaces.z)), wall.w);
  hitWall = 1.0;
  wallPos = wp;
  wallN = n0;
  return mix(wallShadowCol, lit, shadow) * ao;
}

vec3 bp_tendril_room(vec3 ro, vec3 rd, vec3 L, float t, vec4 geo, vec4 flow, vec3 ph, vec4 wall, vec2 tsh, vec3 shp,
                     vec3 wallCol, vec3 wallShadowCol, vec3 colA, vec3 colB) {
  float hw;
  vec3 wp;
  vec3 wn;
  vec3 col = bp_tendril_trace(ro, rd, L, t, geo, flow, ph, wall, tsh, shp, wallCol, wallShadowCol, colA, colB, hw, wp, wn);
  if (hw > 0.5 && wall.z > 0.0) {
    float hw2;
    vec3 wp2;
    vec3 wn2;
    vec3 refl = bp_tendril_trace(wp + wn * 0.001, reflect(rd, wn), L, t, geo, flow, ph, wall, tsh, shp, wallCol, wallShadowCol, colA, colB, hw2, wp2, wn2);
    col = mix(col, refl, wall.z);
  }
  return col;
}`,
  },
  rain: {
    // Procedural rain on a window: sliding drops that snake down and leave a trail of small droplets and a
    // wiped corridor, plus small droplets that appear and evaporate. Works in "flow space" (x = columns,
    // drops move toward -y); radial mode maps it around the centre so drops run outward (an umbrella).
    // Returns (refraction direction xy in screen space, drop mask, trail mask).
    code: `float bp_rain_h(float n) {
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
}`,
  },
  umbrella: {
    // Umbrella seen from below: ribs with a lit and a shaded side, fabric sagging between them,
    // alternating panel tint, the hub and a dome vignette. uv: 0..1, y up.
    code: `vec3 bp_umbrella(vec3 color, vec2 uv, float ribs, float aspect) {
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
}`,
  },
  flame: {
    deps: ['fbm'],
    // Campfire flame from rising fbm turbulence cut by a teardrop body. Intensity 1 = a tall, bright fire;
    // lower = a wide bed of short, broken tongues (catching or dying). Returns (heat, glow, flicker, -):
    // heat ≈ 0..1.2 for a colour ramp, glow = soft halo around the fire, flicker = light level 0.85..1.15.
    code: `vec4 bp_flame(vec2 uv, vec2 origin, float t, float intensity, float height, float width, float turb, float speed) {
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
}`,
  },
  sparks: {
    deps: ['hash13'],
    // Embers rising from the fire in a widening cone, streaked by motion, blinking out with height.
    code: `float bp_sparks(vec2 uv, vec2 origin, float t, float amount, float speed, float spread, float height) {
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
}`,
  },
  smoke: {
    deps: ['fbm'],
    // A plume of smoke rising from the fire, widening and leaning sideways (Drift) as it climbs. Density 0..1.
    code: `float bp_smoke(vec2 uv, vec2 origin, float t, float density, float drift, float height, float width) {
  vec2 p = uv - origin;
  float y = max(p.y, 0.0) / max(height, 0.01);
  float x = (p.x - drift * y * y * height) / (max(width, 0.01) * (0.45 + y * 1.4));
  vec3 q = vec3(p.x * 3.0 - drift * t * 0.12, p.y * 2.2 - t * 0.22, t * 0.07);
  float n = bp_fbm(q * 2.2, 5.0, 0.55);
  float plume = exp(-x * x * 1.6) * smoothstep(0.02, 0.2, y) * (1.0 - smoothstep(0.65, 1.15, y));
  return clamp(plume * smoothstep(0.32, 0.78, n) * density * 1.7, 0.0, 1.0);
}`,
  },
  campground: {
    deps: ['fbm'],
    // The ground around a campfire seen from the side: the firelight pool (perspective ellipse, gritty soil),
    // logs leaning into the fire and glowing embers among them.
    // Returns (light on the ground, embers, log mask, ground mask).
    code: `vec4 bp_campground(vec2 uv, vec2 origin, float t, float intensity, float horizon, float radius, float logCount) {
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
}`,
  },
  splash: {
    // A water drop falling onto a wet surface and splashing into a crown, ray-marched. Local space: ground plane
    // y = 0, impact point at the origin. u = phase of the cycle (0..1): the drop falls until 0.18, then the crown
    // rises with spikes, throws droplets, collapses, and rings spread.
    // shp = (size, crown height, spikes, droplets), sim = (ripples, detail).
    code: `float bp_spl_h(float n) {
  return fract(sin(n * 91.345 + 3.17) * 47453.5453);
}

float bp_spl_map(vec3 p, float u, vec4 shp, vec2 sim) {
  float S = shp.x;
  float d = 1e5;
  float rd = S * 0.22;
  if (u < 0.2) {
    float k = clamp(u / 0.18, 0.0, 1.0);
    vec3 q = p - vec3(0.0, rd + (1.0 - k * k) * S * 5.0, 0.0);
    q.y /= 1.0 + 0.3 * k;
    d = (length(q) - rd) * 0.8;
  }
  float s = (u - 0.18) / 0.82;
  if (s <= 0.0) return d;
  float R = S * (0.3 + 0.7 * sqrt(s));
  float Hc = shp.y * S * smoothstep(0.0, 0.1, s) * (1.0 - smoothstep(0.4, 0.85, s));
  float rxz = length(p.xz);
  if (Hc > 0.0005) {
    float a = atan(p.z, p.x);
    float N = max(shp.z, 3.0);
    float cell = floor(a / 6.2831853 * N + 0.5);
    float jit = bp_spl_h(cell + 17.0);
    float spk = pow(0.5 + 0.5 * cos(a * N), 6.0) * smoothstep(0.03, 0.3, s) * (0.5 + jit);
    float top = Hc * (0.7 + 0.65 * spk);
    float yn = clamp(p.y / Hc, 0.0, 1.0);
    float wob = sim.y * S * 0.025 * sin(a * 17.0 + p.y / S * 9.0 + s * 14.0) * sin(a * 7.0 - p.y / S * 6.0 + jit);
    float wallR = R + max(p.y, 0.0) * 0.5 + wob;
    float th = S * 0.055 * (1.0 - 0.65 * yn) + 0.0015;
    float crown = max(abs(rxz - wallR) - th, p.y - top);
    float tor = length(vec2(rxz - R * 1.02, p.y - S * 0.02)) - S * 0.08 * (1.0 - smoothstep(0.45, 1.0, s));
    float k = S * 0.04;
    float hh = clamp(0.5 + 0.5 * (tor - crown) / k, 0.0, 1.0);
    crown = mix(tor, crown, hh) - k * hh * (1.0 - hh);
    // a bead of water gathering at the tip of the nearest spike
    float ac = cell / N * 6.2831853;
    float topc = Hc * (0.7 + 0.65 * smoothstep(0.03, 0.3, s) * (0.5 + jit));
    vec3 tip = vec3(cos(ac) * (R + topc * 0.5), topc + S * 0.02, sin(ac) * (R + topc * 0.5));
    float br = S * 0.05 * smoothstep(0.12, 0.3, s) * (1.0 - smoothstep(0.55, 0.8, s)) * (0.6 + 0.8 * jit);
    if (br > 0.0005) {
      float bead = length(p - tip) - br;
      float kb = S * 0.03;
      float hb = clamp(0.5 + 0.5 * (bead - crown) / kb, 0.0, 1.0);
      crown = mix(bead, crown, hb) - kb * hb * (1.0 - hb);
    }
    d = min(d, crown);
  }
  // droplets thrown from the spike tips: ballistic, shrinking
  for (int i = 0; i < 32; i++) {
    float fi = float(i);
    if (fi >= shp.w) break;
    float h1 = bp_spl_h(fi * 1.7 + 0.3);
    float h2 = bp_spl_h(fi * 2.9 + 1.1);
    float h3 = bp_spl_h(fi * 4.3 + 2.2);
    float sl = 0.1 + 0.25 * h1;
    if (s < sl) continue;
    float tau = (s - sl) * 2.2;
    float ang = (fi + h2 * 0.6) / max(shp.w, 1.0) * 6.2831853;
    float hl = shp.y * S * (0.9 + 0.4 * h3);
    float rl = S * (0.3 + 0.7 * sqrt(sl)) + hl * 0.5;
    float rad = rl + S * (0.5 + 1.1 * h3) * tau;
    float y = hl + S * (1.2 + 1.8 * h2) * tau - S * 6.0 * tau * tau;
    float r = S * (0.03 + 0.04 * h3) * (1.0 - 0.25 * min(tau, 1.0));
    if (y < -r) continue;
    d = min(d, length(p - vec3(cos(ang) * rad, y, sin(ang) * rad)) - r);
  }
  return d;
}

vec3 bp_spl_normal(vec3 p, float u, vec4 shp, vec2 sim) {
  vec2 e = vec2(0.0007, 0.0);
  return normalize(vec3(
    bp_spl_map(p + e.xyy, u, shp, sim) - bp_spl_map(p - e.xyy, u, shp, sim),
    bp_spl_map(p + e.yxy, u, shp, sim) - bp_spl_map(p - e.yxy, u, shp, sim),
    bp_spl_map(p + e.yyx, u, shp, sim) - bp_spl_map(p - e.yyx, u, shp, sim)));
}

float bp_spl_march(vec3 ro, vec3 rd, float tmax, float u, vec4 shp, vec2 sim, int steps) {
  float t = 0.0;
  for (int i = 0; i < 110; i++) {
    if (i >= steps) break;
    float d = bp_spl_map(ro + rd * t, u, shp, sim);
    if (d < 0.0004 + 0.0004 * t) return t;
    t += d;
    if (t > tmax) break;
  }
  return -1.0;
}

vec3 bp_spl_env(vec3 dir, vec3 L, vec3 sky, vec3 lightCol) {
  float l = max(dot(dir, L), 0.0);
  // dim studio: haze toward the horizon, a key light on one side, a backlight behind the scene,
  // a strip light overhead and a softbox on the other side: curved water picks them up as streaks
  vec3 c = sky * (0.35 + 1.1 * pow(1.0 - abs(dir.y), 4.0));
  c += lightCol * (pow(l, 4.0) * 0.18 + pow(l, 30.0) * 0.7 + pow(l, 500.0) * 8.0);
  vec3 back = normalize(vec3(0.45, 0.35, 1.0));
  c += lightCol * pow(max(dot(dir, back), 0.0), 14.0) * 0.3;
  c += lightCol * smoothstep(0.8, 0.97, dir.y) * 1.4;
  c += lightCol * smoothstep(0.75, 0.9, -dir.x) * smoothstep(-0.1, 0.3, dir.y) * 0.3;
  return c;
}

vec2 bp_spl_ripple(vec2 xz, float u, vec4 shp, vec2 sim) {
  float s = (u - 0.18) / 0.82;
  if (s <= 0.0) return vec2(0.0);
  float S = shp.x;
  float r = length(xz) + 1e-5;
  vec2 g = vec2(0.0);
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    float front = S * (0.4 + 2.6 * s) - fk * S * 0.35;
    float w = S * 0.22;
    float env = exp(-pow((r - front) / w, 2.0)) * (1.0 - s) * sim.x * 0.06;
    g += xz / r * env * cos((r - front) / S * 18.0) * (1.0 - fk * 0.25);
  }
  return g;
}

/** Wet stone: dark, grainy, glinting, mirror-like at grazing angles. */
vec3 bp_spl_stone(vec3 p, vec3 rd, vec3 L, float u, vec4 shp, vec2 sim, vec3 groundCol, vec3 sky, vec3 lightCol, out vec3 n, out float F) {
  vec2 g = bp_spl_ripple(p.xz, u, shp, sim);
  vec2 cell = floor(p.xz * 700.0);
  float grain = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
  float blot = fract(sin(dot(floor(p.xz * 45.0), vec2(39.3, 11.7))) * 15731.743);
  // grains tilt the normal a little: they glint
  vec2 jit = (vec2(grain, fract(grain * 7.13)) - 0.5) * 0.08;
  n = normalize(vec3(-g.x, 1.0, -g.y)); // the mirror stays clean; only the glints use the grain
  vec3 gn = normalize(vec3(-g.x + jit.x, 1.0, -g.y + jit.y));
  vec3 base = groundCol * (0.5 + 0.7 * grain * grain + 0.35 * blot);
  vec3 col = base * (0.3 + 0.7 * max(dot(n, L), 0.0));
  col += lightCol * pow(max(dot(reflect(rd, gn), L), 0.0), 80.0) * 1.5 * step(0.85, grain);
  F = clamp(0.03 + 0.97 * pow(1.0 - max(dot(n, -rd), 0.0), 5.0), 0.0, 1.0) * 0.75 + 0.1;
  return col;
}

/** Fine ripples on the water sheet (shading only): they break the highlights up. */
vec3 bp_spl_bump(vec3 p, vec3 n, float detail) {
  vec3 b = vec3(sin(p.y * 140.0 + p.x * 60.0), sin(p.x * 120.0 - p.z * 80.0), sin(p.z * 130.0 + p.y * 70.0));
  b += 0.5 * vec3(sin(p.z * 310.0 - p.y * 90.0), sin(p.y * 280.0 + p.z * 110.0), sin(p.x * 290.0 + p.y * 150.0));
  return normalize(n + b * 0.06 * detail);
}

/** What is seen along rd from p when there is no more water: the wet stone (with its mirror) or the studio. */
vec3 bp_spl_behind(vec3 p, vec3 rd, vec3 L, float u, vec4 shp, vec2 sim, vec3 groundCol, vec3 sky, vec3 lightCol) {
  if (rd.y >= -1e-4) return bp_spl_env(rd, L, sky, lightCol);
  vec3 gp = p - rd * (p.y / rd.y);
  vec3 gn;
  float gF;
  vec3 stone = bp_spl_stone(gp, rd, L, u, shp, sim, groundCol, sky, lightCol, gn, gF);
  return mix(stone, bp_spl_env(reflect(rd, gn), L, sky, lightCol), gF);
}

/** A water surface at p (normal n) seen along rd, with behind = what shows through it. */
vec3 bp_spl_surface(vec3 n, vec3 rd, vec3 behind, vec3 L, vec3 tint, vec3 sky, vec3 lightCol) {
  float ndv = max(dot(n, -rd), 0.0);
  float F = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);
  vec3 rr = reflect(rd, n);
  vec3 col = mix(tint * behind, bp_spl_env(rr, L, sky, lightCol), F);
  col += tint * (0.015 + 0.1 * pow(1.0 - ndv, 3.0)) * lightCol;
  col += lightCol * (pow(max(dot(rr, L), 0.0), 350.0) * 12.0 + pow(max(dot(rr, L), 0.0), 40.0) * 0.6 + pow(max(rr.y, 0.0), 60.0) * 1.5);
  return col;
}

/** Water hit at p: look through the thin sheet (it bends the view a little) to the far wall of the crown or the stone. */
vec3 bp_spl_water(vec3 p, vec3 n, vec3 rd, vec3 L, float u, vec4 shp, vec2 sim, vec3 tint, vec3 groundCol, vec3 sky, vec3 lightCol, bool deep) {
  vec3 nb = bp_spl_bump(p, n, sim.y);
  vec3 tr = refract(rd, nb, 0.75);
  vec3 dir = dot(tr, tr) < 0.5 ? rd : normalize(mix(rd, tr, 0.35));
  vec3 start = p - n * shp.x * 0.14; // past the sheet
  vec3 behind;
  float tb = deep ? bp_spl_march(start, dir, 2.0, u, shp, sim, 60) : -1.0;
  if (tb > 0.0) {
    vec3 q = start + dir * tb;
    vec3 nq = bp_spl_bump(q, bp_spl_normal(q, u, shp, sim), sim.y);
    vec3 tq = refract(dir, nq, 0.75);
    behind = bp_spl_surface(nq, dir, bp_spl_behind(q, dot(tq, tq) < 0.5 ? dir : tq, L, u, shp, sim, groundCol, sky, lightCol), L, tint, sky, lightCol);
  } else {
    behind = bp_spl_behind(start, dir, L, u, shp, sim, groundCol, sky, lightCol);
  }
  return bp_spl_surface(nb, rd, behind, L, tint, sky, lightCol);
}

vec3 bp_splash(vec3 ro, vec3 rd, vec3 L, float time, vec3 center, vec4 shp, vec3 sim, vec3 tint, vec3 groundCol, vec3 sky, vec3 lightCol) {
  vec2 sm = sim.yz;
  float u = fract(time / max(sim.x, 0.1));
  vec3 o = ro - center;
  float tg = rd.y < -1e-4 ? -o.y / rd.y : 1e5;
  float th = bp_spl_march(o, rd, min(tg, 12.0), u, shp, sm, 110);
  if (th > 0.0) {
    vec3 p = o + rd * th;
    return bp_spl_water(p, bp_spl_normal(p, u, shp, sm), rd, L, u, shp, sm, tint, groundCol, sky, lightCol, true);
  }
  if (tg > 1e4) return bp_spl_env(rd, L, sky, lightCol);
  vec3 p = o + rd * tg;
  vec3 n;
  float F;
  vec3 col = bp_spl_stone(p, rd, L, u, shp, sm, groundCol, sky, lightCol, n, F);
  vec3 rr = reflect(rd, n);
  vec3 refl = bp_spl_env(rr, L, sky, lightCol);
  if (length(p.xz) < shp.x * 6.0) {
    // the splash mirrored in the wet surface
    float tw = bp_spl_march(p + n * 0.002, rr, 3.0, u, shp, sm, 60);
    if (tw > 0.0) {
      vec3 q = p + n * 0.002 + rr * tw;
      refl = bp_spl_water(q, bp_spl_normal(q, u, shp, sm), rr, L, u, shp, sm, tint, groundCol, sky, lightCol, false);
    }
  }
  col = mix(col, refl, F);
  // distance haze, as with a shallow depth of field
  return mix(col, bp_spl_env(rd, L, sky, lightCol), smoothstep(2.0, 9.0, tg) * 0.5);
}`,
  },
};

/** Names in dependency order. */
export function resolveHelpers(names: Iterable<string>): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const visit = (n: string): void => {
    if (seen.has(n)) return;
    seen.add(n);
    const h = HELPERS[n];
    if (!h) return;
    (h.deps || []).forEach(visit);
    out.push(n);
  };
  for (const n of names) visit(n);
  return out;
}
