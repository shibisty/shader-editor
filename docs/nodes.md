# Node reference

<!-- Generated from the node definitions of @blueprintsjs/shader by test/unit/node-reference.ts: do not edit, run `npm run docs:nodes`. -->

46 nodes in 7 categories. Inputs accept any type (a float wired to a vector input is splatted, a vector wired to a float input is averaged); the default of an input is the value it has while nothing is wired to it, and it can be retyped on the node: `0.5`, `1, 0.5, 0`, `#ff8800` (sRGB), `uv`, `pos`, `normal` — see [Editor → Values on inputs](editor.md#values-on-unconnected-inputs).

- **Input**: [Texture Coordinate](#in-texcoord) · [Time](#in-time) · [Value](#in-value) · [RGB](#in-rgb) · [Fresnel](#in-fresnel) · [Vertex TexCoord](#in-vertexuv) · [Vertex Color](#in-vertexcolor) · [Camera Data](#in-camera)
- **Texture**: [Image Texture](#tex-image) · [Noise Texture](#tex-noise) · [Voronoi Texture](#tex-voronoi) · [Gradient Texture](#tex-gradient) · [Checker Texture](#tex-checker)
- **Color**: [Mix](#col-mix) · [Invert Color](#col-invert) · [Color Ramp](#col-ramp) · [Tone Map](#col-tonemap) · [Distance Fog](#col-fog) · [Simple Light](#col-light) · [Posterize](#col-posterize)
- **Converter**: [Math](#cv-math) · [Map Range](#cv-maprange) · [Saturate](#cv-saturate) · [Smoothstep](#cv-smoothstep) · [Switch](#cv-switch) · [Multiply (many)](#cv-multiply) · [Custom GLSL](#cv-custom) · [Vector Math](#cv-vmath) · [Separate XYZ](#cv-sepxyz) · [Combine XYZ](#cv-combxyz) · [Per Vertex](#cv-pervertex)
- **Vector**: [Mapping](#vec-mapping) · [Normal Map](#vec-normalmap) · [Bump](#vec-bump) · [Camera Ray](#vec-cameraray) · [Light Direction](#vec-lightdir)
- **Effects**: [Tendril Room](#fx-tendrils) · [Rain Drops](#fx-rain) · [Flame](#fx-flame) · [Sparks](#fx-sparks) · [Smoke](#fx-smoke) · [Campfire Ground](#fx-campground) · [Water Splash](#fx-splash) · [Umbrella Ribs](#fx-umbrella) · [Frame Border](#fx-border)
- **Output**: [Material Output](#out-material)

## Input

<a id="in-texcoord"></a>

### Texture Coordinate

`in.texcoord` · keywords: uv, position, normal, coords

**Outputs:** UV (vector), U (float), V (float), Object (vector), Normal (vector)

<a id="in-time"></a>

### Time

`in.time` · keywords: animation, seconds, fps, frame rate, stepped

Seconds since start. Frame Rate > 0 steps the time (e.g. 12 for a choppy, hand-drawn look).

**Outputs:** Time (float)

| Setting | Type | Default | Options |
|---|---|---|---|
| Frame Rate | number | `0` |  |

<a id="in-value"></a>

### Value

`in.value` · keywords: float, number, constant

**Outputs:** Value (float)

| Setting | Type | Default | Options |
|---|---|---|---|
| Value | number | `0.5` |  |

<a id="in-rgb"></a>

### RGB

`in.rgb` · keywords: color, colour, constant

**Outputs:** Color (color), Alpha (float)

| Setting | Type | Default | Options |
|---|---|---|---|
| Color | string | `#c8783c` |  |
| Alpha | number | `1` |  |

<a id="in-fresnel"></a>

### Fresnel

`in.fresnel` · keywords: rim, edge, angle

| Input | Default |
|---|---|
| IOR | `1.45` |

**Outputs:** Fac (float)

<a id="in-vertexuv"></a>

### Vertex TexCoord

`in.vertexuv` · keywords: uvwt, particle, custom data, stream

Mesh UV. W and T are the particle custom-data slots (UV stream in Unity): 0 in this preview.

**Outputs:** U (float), V (float), W (float), T (float)

<a id="in-vertexcolor"></a>

### Vertex Color

`in.vertexcolor` · keywords: particle, tint

Per-vertex colour (particle colour in Unity). The preview meshes have none, so it is white.

**Outputs:** Color (color), Alpha (float)

<a id="in-camera"></a>

### Camera Data

`in.camera` · keywords: distance, depth, view, eye, fog, camera

Distance from the camera to the point (view space), and the direction from the point towards the camera.

**Outputs:** Distance (float), View Vector (vector)

## Texture

<a id="tex-image"></a>

### Image Texture

`tex.image` · keywords: texture, png, jpg, sampler, image, bitmap

Samples an image of the texture library with the UV in Vector. Empty name = white.

| Input | Default |
|---|---|
| Vector | `uv` |

**Outputs:** Color (color), R (float), G (float), B (float), Alpha (float)

| Setting | Type | Default | Options |
|---|---|---|---|
| Texture | string | — |  |
| Color space | choice | `srgb` | sRGB (colour), Non-colour (data) |
| Filter | choice | `linear` | Linear, Closest |

<a id="tex-noise"></a>

### Noise Texture

`tex.noise` · keywords: fbm, perlin, clouds

| Input | Default |
|---|---|
| Vector | `uv` |
| Scale | `5` |
| Detail | `2` |
| Roughness | `0.5` |

**Outputs:** Fac (float), Color (color)

<a id="tex-voronoi"></a>

### Voronoi Texture

`tex.voronoi` · keywords: cells, worley, cellular

| Input | Default |
|---|---|
| Vector | `uv` |
| Scale | `5` |
| Randomness | `1` |

**Outputs:** Distance (float), Color (color)

<a id="tex-gradient"></a>

### Gradient Texture

`tex.gradient` · keywords: linear, radial, ramp

| Input | Default |
|---|---|
| Vector | `uv` |

**Outputs:** Fac (float), Color (color)

| Setting | Type | Default | Options |
|---|---|---|---|
| Type | choice | `linear` | Linear, Quadratic, Easing, Vertical, Diagonal, Outward, Spherical |

<a id="tex-checker"></a>

### Checker Texture

`tex.checker` · keywords: chess, tiles

| Input | Default |
|---|---|
| Vector | `uv` |
| Color1 | `#cccccc` |
| Color2 | `#333333` |
| Scale | `5` |

**Outputs:** Color (color), Fac (float)

## Color

<a id="col-mix"></a>

### Mix

`col.mix` · keywords: blend, lerp, multiply, add

*The pins change with the settings; listed for the defaults.*

| Input | Default |
|---|---|
| Factor | `0.5` |
| A | `#808080` |
| B | `#cccccc` |

**Outputs:** Result (color)

| Setting | Type | Default | Options |
|---|---|---|---|
| Data type | choice | `color` | Color, Vector, Float |
| Blend | choice | `mix` | Mix, Add, Multiply, Subtract, Screen, Difference, Darken, Lighten |
| Clamp result | boolean | `false` |  |

<a id="col-invert"></a>

### Invert Color

`col.invert` · keywords: negative

| Input | Default |
|---|---|
| Factor | `1` |
| Color | `#000000` |

**Outputs:** Color (color)

<a id="col-ramp"></a>

### Color Ramp

`col.ramp` · keywords: gradient, colorramp, stops, map

| Input | Default |
|---|---|
| Fac | `0.5` |

**Outputs:** Color (color)

| Setting | Type | Default | Options |
|---|---|---|---|
| Stops (position:color, …) | string | `0:#000000, 1:#ffffff` |  |
| Interpolation | choice | `linear` | Linear, Ease, Constant |

<a id="col-tonemap"></a>

### Tone Map

`col.tonemap` · keywords: hdr, exposure, reinhard, aces, compress

Compresses bright colours. Soft: c / (1 + c · Strength); Reinhard: c / (1 + c); ACES: filmic curve.

| Input | Default |
|---|---|
| Color | `#ffffff` |
| Strength | `0.12` |

**Outputs:** Color (color)

| Setting | Type | Default | Options |
|---|---|---|---|
| Curve | choice | `soft` | Soft, Reinhard, ACES |

<a id="col-fog"></a>

### Distance Fog

`col.fog` · keywords: fog, mist, depth, psx, ps1, linear fog

Linear fog: full colour before Start, full fog colour after End. Distance defaults to the camera distance.

| Input | Default |
|---|---|
| Color | `#ffffff` |
| Fog Color | `#808080` |
| Start | `2` |
| End | `6` |
| Distance | `0` |

**Outputs:** Color (color), Fog (float)

<a id="col-light"></a>

### Simple Light

`col.light` · keywords: lambert, diffuse, lighting, shade, gouraud, vertex lit

Lambert lighting from one directional light (direction in view space) plus ambient. Put it through a Per Vertex node for PS1-style Gouraud shading; turn the preview Light off when the graph lights itself.

| Input | Default |
|---|---|
| Direction | `0.5, 0.8, 0.6` |
| Light Color | `#ffffff` |
| Ambient | `0.3, 0.3, 0.35` |

**Outputs:** Color (color), Diffuse (float)

<a id="col-posterize"></a>

### Posterize

`col.posterize` · keywords: quantize, color depth, bits, banding, psx, ps1, retro, precision

Rounds each channel down to a number of levels (colour precision), like a 15-bit console framebuffer at 32. Display: in sRGB, as the screen shows it (no coloured specks in the darks); Linear: on the raw values.

| Input | Default |
|---|---|
| Color | `#ffffff` |
| Levels | `32` |

**Outputs:** Color (color)

| Setting | Type | Default | Options |
|---|---|---|---|
| Space | choice | `display` | Display (sRGB), Linear |

## Converter

<a id="cv-math"></a>

### Math

`cv.math` · keywords: add, multiply, sine, power, float

*The pins change with the settings; listed for the defaults.*

| Input | Default |
|---|---|
| A | `0.5` |
| B | `0.5` |

**Outputs:** Value (float)

| Setting | Type | Default | Options |
|---|---|---|---|
| Operation | choice | `add` | Add, Subtract, Multiply, Divide, Power, Modulo, Minimum, Maximum, Less Than, Greater Than, Square Root, Absolute, Sine, Cosine, Tangent, Floor, Ceil, Round, Fraction, Sign |
| Clamp result | boolean | `false` |  |

<a id="cv-maprange"></a>

### Map Range

`cv.maprange` · keywords: remap, scale, normalize

| Input | Default |
|---|---|
| Value | `1` |
| From Min | `0` |
| From Max | `1` |
| To Min | `0` |
| To Max | `1` |

**Outputs:** Result (float)

| Setting | Type | Default | Options |
|---|---|---|---|
| Clamp | boolean | `true` |  |

<a id="cv-saturate"></a>

### Saturate

`cv.saturate` · keywords: clamp, 0-1, limit

| Input | Default |
|---|---|
| Value | `0.5` |

**Outputs:** Value (float)

<a id="cv-smoothstep"></a>

### Smoothstep

`cv.smoothstep` · keywords: edge, threshold, step, hermite

| Input | Default |
|---|---|
| Value | `0.5` |
| Min | `0` |
| Max | `1` |

**Outputs:** Result (float)

<a id="cv-switch"></a>

### Switch

`cv.switch` · keywords: static switch, keyword, toggle, if

Compile-time switch: only the chosen input is used.

| Input | Default |
|---|---|
| In 0 | `0` |
| In 1 | `1` |

**Outputs:** Result (float)

| Setting | Type | Default | Options |
|---|---|---|---|
| Enabled | boolean | `false` |  |

<a id="cv-multiply"></a>

### Multiply (many)

`cv.multiply` · keywords: product, times, mul

*The pins change with the settings; listed for the defaults.*

| Input | Default |
|---|---|
| A | `1` |
| B | `1` |
| C | `1` |

**Outputs:** Result (float)

| Setting | Type | Default | Options |
|---|---|---|---|
| Data type | choice | `float` | Float, Color, Vector |
| Count | number | `3` |  |

<a id="cv-custom"></a>

### Custom GLSL

`cv.custom` · keywords: code, script, function, snippet, hlsl

Your own GLSL. Pins are declared as "name:float, name:vec3, name:color"; the code is a function body that assigns every output. BP_UV, BP_POS, BP_NORMAL, uTime are available; Helpers = names from the built-in library (fbm, vnoise, voronoi, hash13, hash33, checker, fresnel, maprange).

*The pins change with the settings; listed for the defaults.*

| Input | Default |
|---|---|
| p | `0,0,0` |
| t | `0` |

**Outputs:** v (float), c (color)

| Setting | Type | Default | Options |
|---|---|---|---|
| Inputs | string | `p:vec3, t:float` |  |
| Outputs | string | `v:float, c:color` |  |
| Helpers | string | — |  |
| Code | code | `float d = length(p.xy - vec2(0.5)); v = 0.5 + 0.5 * sin(d * 40.0 - t * 4.0); c = vec3(v, v * 0.6, 1.0 - v);` |  |

<a id="cv-vmath"></a>

### Vector Math

`cv.vmath` · keywords: dot, cross, normalize, length, scale

*The pins change with the settings; listed for the defaults.*

| Input | Default |
|---|---|
| A | `0,0,0` |
| B | `0,0,0` |

**Outputs:** Vector (vector), Value (float)

| Setting | Type | Default | Options |
|---|---|---|---|
| Operation | choice | `add` | Add, Subtract, Multiply, Divide, Scale, Cross Product, Reflect, Minimum, Maximum, Dot Product, Distance, Length, Normalize, Absolute, Floor, Fraction |

<a id="cv-sepxyz"></a>

### Separate XYZ

`cv.sepxyz` · keywords: split, components

| Input | Default |
|---|---|
| Vector | `0,0,0` |

**Outputs:** X (float), Y (float), Z (float)

<a id="cv-combxyz"></a>

### Combine XYZ

`cv.combxyz` · keywords: merge, vec3, make vector

| Input | Default |
|---|---|
| X | `0` |
| Y | `0` |
| Z | `0` |

**Outputs:** Vector (vector)

<a id="cv-pervertex"></a>

### Per Vertex

`cv.pervertex` · keywords: vertex, gouraud, varying, interpolate, interpolator, psx, ps1

Computes its input once per vertex and interpolates it across each triangle (a varying): Gouraud lighting, per-vertex fog, cheaper maths. In the vertex stage it passes the value through.

*The pins change with the settings; listed for the defaults.*

| Input | Default |
|---|---|
| Value | `0,0,0` |

**Outputs:** Value (vector)

| Setting | Type | Default | Options |
|---|---|---|---|
| Data type | choice | `vector` | Float, Vector |

## Vector

<a id="vec-mapping"></a>

### Mapping

`vec.mapping` · keywords: transform, offset, tile, scale

| Input | Default |
|---|---|
| Vector | `uv` |
| Location | `0,0,0` |
| Scale | `1,1,1` |

**Outputs:** Vector (vector)

<a id="vec-normalmap"></a>

### Normal Map

`vec.normalmap` · keywords: bump, relief, tangent

Tangent-space normal map → normal for the output. Fragment stage only; read the image as Non-colour.

| Input | Default |
|---|---|
| Strength | `1` |
| Color | `0.5, 0.5, 1` |

**Outputs:** Normal (vector)

<a id="vec-bump"></a>

### Bump

`vec.bump` · keywords: height, relief, displace, normal

Height → normal from screen-space derivatives. Fragment stage only.

| Input | Default |
|---|---|
| Strength | `0.2` |
| Height | `0` |

**Outputs:** Normal (vector)

<a id="vec-cameraray"></a>

### Camera Ray

`vec.cameraray` · keywords: ray, raytrace, raymarch, perspective, view, camera

A pinhole camera looking at the unit cube (0..1) from z = -Focal Length: one ray per UV. Vanish X / Y move the vanishing point.

| Input | Default |
|---|---|
| Vector | `uv` |
| Focal Length | `2` |
| Vanish X | `0.5` |
| Vanish Y | `0.5` |

**Outputs:** Origin (vector), Direction (vector)

<a id="vec-lightdir"></a>

### Light Direction

`vec.lightdir` · keywords: sun, light, azimuth, elevation, direction

Unit direction towards the light from Azimuth (x) and Elevation (y), -1..1; the light is in front (z < 0).

| Input | Default |
|---|---|
| Azimuth | `-0.35` |
| Elevation | `0.55` |

**Outputs:** Direction (vector)

## Effects

<a id="fx-tendrils"></a>

### Tendril Room

`fx.tendrils` · keywords: tendril, raytrace, room, chamber, beads, organic, growing

Ray-traced room (the unit cube) with organic tendrils that grow from the floor, wriggle and retract; soft shadows on every wall and an optional mirror bounce. Feed it a Camera Ray and a Light Direction.

| Input | Default |
|---|---|
| Origin | `0.5,0.5,-2` |
| Direction | `0,0,1` |
| Light | `-0.35,0.55,-0.76` |
| Time | `0` |
| Wall Color | `#cecfd6` |
| Shadow Color | `#1a1a1f` |
| Color A | `#a6f2bf` |
| Color B | `#f28cd9` |

**Outputs:** Color (color)

| Setting | Type | Default | Options |
|---|---|---|---|
| Tendrils | number | `6` |  |
| Base Radius | number | `0.04` |  |
| Tip Radius | number | `0.012` |  |
| Flow Amplitude | number | `0.18` |  |
| Flow Frequency | number | `3` |  |
| Flow Speed | number | `1` |  |
| Growth Speed | number | `0.08` |  |
| Grow Fraction | number | `0.4` |  |
| Hold Fraction | number | `0.15` |  |
| Retract Fraction | number | `0.3` |  |
| Wall Ambient | number | `0.38` |  |
| Wall Brightness | number | `0.95` |  |
| Wall Reflection | number | `0` |  |
| Corner AO | number | `0.45` |  |
| Specular | number | `0.4` |  |
| Glow | number | `0.25` |  |
| Shadow Strength | number | `0.75` |  |
| Shadow Softness | number | `0.6` |  |
| Shadow Radius | number | `1.1` |  |

<a id="fx-rain"></a>

### Rain Drops

`fx.rain` · keywords: rain, water, drops, glass, window, refraction, umbrella, wet

Procedural rain on glass: sliding drops that leave trails and small droplets that come and go. Add Offset to the UV of a sharp image for the refraction, mix it over a blurred one by Mask. Flow "Outward" runs the drops outward from the centre (an umbrella).

| Input | Default |
|---|---|
| Vector | `uv` |
| Time | `0` |
| Amount | `1` |
| Size | `1` |
| Refraction | `0.05` |

**Outputs:** Offset (vector), Mask (float), Trail (float)

| Setting | Type | Default | Options |
|---|---|---|---|
| Flow | choice | `down` | Down, Outward |
| Aspect | number | `1` |  |

<a id="fx-flame"></a>

### Flame

`fx.flame` · keywords: fire, campfire, bonfire, flame, burn, heat, torch

Campfire flame: rising turbulence cut into a teardrop. Intensity 1 = tall, bright fire; lower = a wide bed of short, broken tongues (catching or dying). Heat → a colour ramp (black → red → orange → yellow-white), Glow = halo, Flicker = light level for the surroundings.

| Input | Default |
|---|---|
| Vector | `uv` |
| Origin | `0.5, 0.3, 0` |
| Time | `0` |
| Intensity | `1` |
| Height | `0.5` |
| Width | `0.12` |
| Turbulence | `1` |
| Speed | `1` |

**Outputs:** Heat (float), Glow (float), Flicker (float)

<a id="fx-sparks"></a>

### Sparks

`fx.sparks` · keywords: sparks, embers, particles, fire, campfire, cinders

Embers rising from Origin in a widening cone (Spread), streaked by motion and blinking out on the way up (Height).

| Input | Default |
|---|---|
| Vector | `uv` |
| Origin | `0.5, 0.35, 0` |
| Time | `0` |
| Amount | `1` |
| Speed | `0.35` |
| Spread | `0.12` |
| Height | `0.6` |

**Outputs:** Sparks (float)

<a id="fx-smoke"></a>

### Smoke

`fx.smoke` · keywords: smoke, haze, plume, mist, fire, campfire

A plume of smoke from Origin that widens and leans sideways (Drift) as it rises. Density 0..1 to mix a smoke colour over the scene.

| Input | Default |
|---|---|
| Vector | `uv` |
| Origin | `0.5, 0.4, 0` |
| Time | `0` |
| Density | `0.5` |
| Drift | `0.4` |
| Height | `0.7` |
| Width | `0.12` |

**Outputs:** Density (float)

<a id="fx-campground"></a>

### Campfire Ground

`fx.campground` · keywords: ground, logs, embers, coals, firewood, campfire, firelight

The ground around a fire, seen from the side: the pool of firelight on gritty soil below Horizon, logs leaning into the fire, and glowing embers among them (brighter as the flames die down).

| Input | Default |
|---|---|
| Vector | `uv` |
| Origin | `0.5, 0.3, 0` |
| Time | `0` |
| Intensity | `1` |
| Horizon | `0.45` |
| Radius | `0.45` |

**Outputs:** Light (float), Embers (float), Logs (float), Ground (float)

| Setting | Type | Default | Options |
|---|---|---|---|
| Logs | number | `7` |  |

<a id="fx-splash"></a>

### Water Splash

`fx.splash` · keywords: water, drop, splash, crown, droplet, ripple, liquid, raymarch

A water drop falling onto a wet surface and splashing into a crown with spikes, throwing droplets and leaving rings, ray-marched. Feed it a Camera Ray and a Light Direction; Center is the impact point (the surface is at its y). Repeats every Cycle seconds.

| Input | Default |
|---|---|
| Origin | `0.5, 0.5, -2` |
| Direction | `0, 0, 1` |
| Light | `0.5, 0.6, 0.6` |
| Time | `0` |
| Center | `0.5, 0.25, 1.2` |
| Water Tint | `#e6eef5` |
| Ground Color | `#2a2f36` |
| Sky Color | `0.03, 0.04, 0.055` |
| Light Color | `#d8e6ff` |

**Outputs:** Color (color)

| Setting | Type | Default | Options |
|---|---|---|---|
| Cycle (s) | number | `2.6` |  |
| Size | number | `0.25` |  |
| Crown Height | number | `1.3` |  |
| Spikes | number | `16` |  |
| Droplets | number | `22` |  |
| Ripples | number | `1` |  |
| Surface Detail | number | `1` |  |

<a id="fx-umbrella"></a>

### Umbrella Ribs

`fx.umbrella` · keywords: umbrella, ribs, dome, canopy, fabric

Shades a colour as the inside of an umbrella seen from below: ribs, sagging fabric panels, the hub and a dome vignette.

| Input | Default |
|---|---|
| Color | `#808080` |
| Vector | `uv` |

**Outputs:** Color (color)

| Setting | Type | Default | Options |
|---|---|---|---|
| Ribs | number | `8` |  |
| Aspect | number | `1` |  |

<a id="fx-border"></a>

### Frame Border

`fx.border` · keywords: hairline, outline, edge, frame, projection

Draws a thin line along the edges of the UV square (e.g. the outline of a projection surface).

| Input | Default |
|---|---|
| Color | `#000000` |
| Vector | `uv` |
| Width | `0.02` |
| Line Color | `#ffffff` |
| Brightness | `1` |

**Outputs:** Color (color)

## Output

<a id="out-material"></a>

### Material Output

`out.material` · keywords: result, surface, final, psx, ps1, affine, snap

The result. Vertex Snap X / Y round vertices to a clip-space grid (PS1: 160 × 120; 0 = off). Affine Mapping 1 interpolates UVs linearly in screen space, like the PS1 (textures swim and bend on large polygons).

| Input | Default |
|---|---|
| Color | `#cccccc` |
| Alpha | `1` |
| Vertex Offset | `0,0,0` |
| Normal | `normal` |

| Setting | Type | Default | Options |
|---|---|---|---|
| Vertex Snap X | number | `0` |  |
| Vertex Snap Y | number | `0` |  |
| Affine Mapping | number | `0` |  |
