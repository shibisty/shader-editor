# Shader Blueprints

Node-based shader editor in the spirit of Blender's shader editor, built on
[`blueprintsjs`](https://www.npmjs.com/package/blueprintsjs) (graph model + `GraphEditor`) with its own
graph → GLSL compiler and a WebGL2 preview. TypeScript + Vite; interface in English, Russian and Ukrainian;
dark, light and system themes.

![Shader Blueprints: graph, block settings and live preview](docs/images/overview-dark.png)

* **46 blocks** — inputs, procedural and image textures, colour, maths, vectors, relief, per-vertex values, custom GLSL,
  and ready effects (fire, sparks, smoke, rain on glass, water splash, ray-traced tendrils).
* **Live** — every change recompiles the shader; problems and GLSL errors point at the block that caused them.
* **Projects** in tabs, saved in the browser; export / import with the images the graph uses.
* **Export** to GLSL, a three.js `RawShaderMaterial` module, or a Unity shader (built-in pipeline).
* **16 examples**, from a single noise to scenes recreated from photos.

![Examples rendered by the app](docs/images/gallery.png)

## Documentation

[Getting started](docs/getting-started.md) · [Working in the editor](docs/editor.md) · [Node reference](docs/nodes.md) ·
[Examples](docs/examples.md) · [Exporting](docs/export.md) · [How it works](docs/architecture.md) ·
[Development](docs/development.md)

## Quick start

```bash
npm install
npm run browsers      # once: Playwright's Chromium for the browser and e2e tests
npm run dev           # http://localhost:5173  (?lang=en | ru | uk)
npm run build         # type check + production build into dist/
```

`blueprintsjs` comes from npm (0.2.0). Its editor stylesheet is dark-only, so `src/theme/editor-theme.ts` adds the
token-based stylesheet of blueprintsjs 0.3.0 (light and `auto` themes) on top of it; when 0.3.0 is published, update the
dependency and delete that file (the app already uses the native `setTheme` when it exists).

## Checks

| Command | What it runs |
|---|---|
| `npm run typecheck` | `tsc --noEmit` (strict). |
| `npm run lint` | ESLint (typescript-eslint). In `src/app`, interface text written as a literal is an error: use `tr()`. |
| `npm run format` / `format:check` | Prettier. |
| `npm test` | Unit tests (Vitest, Node): compiler, every node with every option, literals, exporters, texture library (fake IndexedDB), import files, dictionaries, themes, settings. |
| `npm run test:browser` | Vitest in Chromium: every example and every node variant compiled **by a real WebGL2 driver**, GLSL error → node mapping, a rendered frame. |
| `npm run test:e2e` | Playwright against the dev server: start-up, theme and language switching and persistence, no theme flash, dialogs, import errors, log → node. |
| `npm run coverage` | Unit coverage (thresholds: 80 % lines, 70 % functions and branches). |
| `npm run test:all` | All of the above. |
| `npm run docs:nodes` | Regenerates the node reference `docs/nodes.md` (a unit test fails when it is stale). |
| `npm run docs:screenshots` | Re-renders `docs/images/` (see [Development](docs/development.md#documentation)). |

`test/unit/__golden__/` holds the generated GLSL, three.js module and Unity shader of every example. A change in
the output fails `exports.snapshot.test.ts`; when the change is intended, `npm run golden:update` and review the diff.
`PW_CHANNEL=chrome` runs the browser and e2e tests in the installed Google Chrome instead of Playwright's Chromium.

## How it fits together

The graph is a standard blueprintsjs blueprint; `src/compiler.ts` turns it into a GLSL ES 3.00 vertex + fragment pair,
`src/preview.ts` draws it, `src/nodes.ts` defines the blocks. The file-by-file map, the compiler's steps, storage,
translations and themes are in [How it works](docs/architecture.md).

## Projects

![Projects in tabs](docs/images/tabs.png)

Each tab above the graph is a project: one shader graph plus its preview settings (mesh, light, sRGB, spin), stored in the
browser's IndexedDB (`shader-blueprints-projects`; in memory only when IndexedDB is unavailable). **+** adds a project,
double-click (or F2) renames it — the name is the blueprint's `name`, the same one the editor shows — and **×** deletes it
after a confirmation. Examples and imported files open as new projects; edits are saved as you go and the last open project
comes back after a reload. Exports are named after the project. On the first run the graph of the previous single-graph
version (`localStorage`) becomes the first project.

## Ported effects

See also [Examples](docs/examples.md) for every graph with a picture and things to try.

Three effects written as standalone shaders were rebuilt as graphs (*Examples* menu). The heavy parts became nodes:

| Node | Category | |
|---|---|---|
| *Camera Ray* | Vector | Pinhole camera looking into the unit cube: UV → ray origin and direction. |
| *Light Direction* | Vector | Azimuth / elevation → unit light direction. |
| *Tendril Room* | Effects | Ray-traced room with growing, wriggling tendrils of beads, soft wall shadows, optional mirror bounce. Shape and lighting are settings; colours, time, camera and light are inputs. |
| *Rain Drops* | Effects | Procedural rain on glass: sliding drops with trails and small evaporating droplets → refraction **Offset**, drop **Mask**, wiped **Trail**. Flow *Down* or *Outward* (umbrella). |
| *Umbrella Ribs* | Effects | Ribs, sagging panels, hub and dome vignette over a colour. |
| *Frame Border* | Effects | Thin line along the edges of the UV square. |
| *Tone Map* | Color | Soft (c / (1 + k·c)), Reinhard or ACES. |

* **Growing Tendrils** (ISF): Texture Coordinate → Camera Ray, Light Direction, Time × speed → Tendril Room → Frame Border → Tone Map.
* **Rain on Glass**: Rain Drops' Offset is added to the UV of the sharp city (`RainCity`), which is mixed over the blurred one (`RainCityBlur`) by the drop Mask.
* **Rain on Umbrella**: the same with Flow *Outward*, the lights (`RainSky`, `RainSkyBlur`) scrolling with time (walking), and Umbrella Ribs on top.

The originals' rain was a CPU simulation drawn into a canvas each frame; a shader graph has no state between frames, so the
drops here are procedural (hashed cells, time-driven): the look and the refraction match, the click-to-splash / wipe
interaction is not part of it. These examples are full-screen 2D effects: they open with the plane, light and sRGB off.

## PS1 look (psx_retroshader)

<img src="docs/images/example-psx.png" width="300" alt="PSX: vertex lit">

The Unity shaders of [psx_retroshader](https://github.com/dsoft20/psx_retroshader) (MIT, © 2015 dsoft20) rebuilt with nodes:

| Original | Here |
|---|---|
| Vertex snapping to 160 × 120 in clip space | *Material Output* → **Vertex Snap X / Y** (0 = off). |
| Affine texture mapping (UV · w in the vertex shader, ÷ w per pixel) | *Material Output* → **Affine Mapping** 0..1 (same trick: `vAffine = (UV·w, w)`). |
| Point-sampled textures | *Image Texture* → **Filter: Closest** (texel centres, mip level 0). |
| Vertex lighting (Gouraud) | *Simple Light* → **Per Vertex** → × texture. |
| Per-vertex linear fog | *Camera Data* Distance → **Per Vertex** → *Distance Fog*. |
| cPrecision image effect (colour precision, optional palette) | *Posterize* (in display space by default); the palette lookup is *Combine XYZ* (average, V) → *Image Texture* `PsxPalette`. |

**Per Vertex** is a general varying node: whatever feeds it is computed in the vertex stage and interpolated across the
triangle (in the vertex stage itself it passes the value through). The Unity export gets the same varyings, snapping and
affine interpolation. Examples *PSX: vertex lit* and *PSX: palette* open on the new **Cube** preview mesh (one quad per face,
so the affine warp shows) with the new **Low res** preview (240 lines, no smoothing). The textures `PsxChecker`,
`PsxBricks` and `PsxPalette` are the originals (see `src/psx-images.ts` for the licence).

Not ported: the reflective (cubemap) variants — there are no cubemaps here yet — and polygon cut-out by distance (use the
fog factor or a distance comparison on *Alpha*). *Simple Light* is one directional light in view space, not Unity's lights.

## Fire (Godot canvas_item)

<img src="docs/images/example-godotFire.png" width="300" alt="Godot fire">

A Godot 2D fire shader rebuilt from stock nodes (*Examples → Fire (Godot canvas_item)*), one node per line of the original:
two flame layers (outside = R, inside = G of `FireShape`), each with its UV scrolled by time × speed, a noise
(`FireNoise`, `rg · 2 − 1`) offsetting the normal-map lookup (`FbmNormal`), the normal (`· 2 − 1`) distorting the UV, and a
mask (`FireMask` × mask_force) mixing the distortion back to the plain UV near the base. Colours are vertical gradients;
the final colour mixes the outside colour (× outside) with the inside colour by inside. `USE_CUSTOM_FPS` is the new
**Frame Rate** setting of the *Time* node (12 here). Godot's UV.y points down and ours up, so the scroll is negated and the
gradients use 1 − V. The three textures are generated (the original's images were not part of the shader).

## Campfire

<img src="docs/images/example-campfire.png" width="300" alt="Campfire"> <img src="docs/images/example-campfireCycle.png" width="300" alt="Campfire, catching or dying">

*Examples → Campfire* recreates a night campfire from photos: a tall fire with sparks and a drifting haze of smoke, and
*Campfire: catching and dying* the same scene with the **Fire strength** cycling slowly from embers to full fire and back
(≈ 0.3 is the low bed of flames over the logs). New nodes (Effects):

| Node | |
|---|---|
| *Flame* | Rising turbulence + vertical tongues cut into a teardrop; Intensity 1 = tall, lower = wide, short, broken. → Heat (to a colour ramp), Glow (halo), Flicker (light level). |
| *Sparks* | Embers rising in a widening cone, motion-streaked, blinking out with height. |
| *Smoke* | A plume that widens and leans sideways (Drift) as it rises. |
| *Campfire Ground* | Firelight pool on gritty soil below the horizon, logs leaning into the fire, embers among them (brighter as the fire dies). |

The graph lights everything with one firelight colour × the flame's flicker × strength, mixes smoke lit by the fire's glow,
adds the flames (behind the logs), the haze and the sparks, and tone-maps with ACES.

## Water splash

<img src="docs/images/example-splash.png" width="300" alt="Water splash">

*Examples → Water splash*: a drop falls onto a wet dark surface and splashes into a crown (after a photo). One new node,
**Water Splash** (Effects), ray-marches the scene for a Camera Ray and a Light Direction and repeats every *Cycle* seconds:
the falling drop, the crown rising with spikes and beads at their tips, droplets thrown on ballistic paths, the collapse,
and ring waves spreading on the surface. The water is shaded as clear glass — Fresnel reflection of a dim studio (key light,
backlight, overhead strip, side softbox), a view through the thin sheet to the far wall of the crown, fine ripples that
break the highlights up — and the wet stone mirrors the splash. Settings: size, crown height, spikes, droplets, ripples,
surface detail; colours: water tint, ground, background, light.

## Languages

![The interface in Russian](docs/images/ui-ru.png)

The language comes from `?lang=`, then the saved choice, then the browser's languages (English otherwise), and can be
changed in the toolbar (saved). Dictionaries are flat JSON:

* `app.*` — this app's interface; `diag.<code>` / `warn.<code>` — compiler diagnostics, with `{placeholders}`;
* `node.<type>`, `label.<English label>` (pins, settings **and select options**), `cat.<category>`, `desc.<type>` — node texts for the editor
  (English needs none: the node definitions are English). The editor's own interface comes from `blueprintsjs/locales`.

To add a language: copy `src/i18n/en.json` + the node keys of `ru.json` to `xx.json`, translate, and add `xx` to `LANGS` in
`src/i18n/index.ts`. `test/unit/i18n.test.ts` checks that every dictionary has the same keys and placeholders and covers every node.

## Themes

![Light theme](docs/images/overview-light.png)

*Dark* (default), *Light* and *System* (follows the OS, live). The choice is saved and applied by a small script in
`index.html` before the styles load, so there is no flash. App colours are the tokens in `src/theme/tokens.css`
(`style.css` has no colour literals — a test checks it); the graph editor uses blueprintsjs' `--bpe-*` tokens
(`src/theme/editor-theme.ts` until blueprintsjs 0.3.0 with `setTheme()` is published).

## Lighting and relief

*Material Output → Normal* (default: the mesh normal) feeds the preview's light (**Lit** switch, works on both meshes).
*Normal Map* (tangent-space image, read as Non-colour) and *Bump* (height → normal from screen-space derivatives) produce it;
both need derivatives, so they work in the fragment stage only (a warning appears if one reaches the vertex offset).
Bump strength depends on the height scale: start around 0.1–0.3.

## Unity export

*Unity* in the toolbar saves `<project>.shader` (built-in render pipeline, unlit, alpha-blended, `Cull Off`, `ZWrite Off`;
change the render state at the top of the file). Images become material properties `_Tex0…`; *Vertex Color* reads the vertex / particle colour;
*Vertex TexCoord* W and T read `TEXCOORD0.zw` (add the Custom Vertex Streams *UV* and *Custom1.xy* in the particle renderer).
Colour maths is linear. Non-colour images: untick sRGB in the import settings (sRGB images keep it, Unity linearises them).
The translation is mechanical: *Custom GLSL* code goes through the same GLSL → HLSL rewrite, so GLSL-only constructs in it may need a manual fix.
*Normal* is not lit in this pass (the shader is unlit).

## Custom GLSL node

*Converter → Custom GLSL* is a function you write yourself. In its settings:
**Inputs** / **Outputs** are `name:float`, `name:vec3` or `name:color` separated by commas (up to 8 each; the node's pins follow the text),
**Code** is the function body that assigns every output, **Helpers** names built-in helpers to include
(`fbm`, `vnoise`, `voronoi`, `hash13`, `hash33`, `checker`, `fresnel`, `maprange`; call them as `bp_fbm(...)`, …).
Inside the code you can use `BP_UV`, `BP_POS`, `BP_NORMAL` and `uTime`. A GLSL error is shown in the list under the preview and points at the node.

![Custom GLSL block](docs/images/custom-glsl.png)

## three.js export

*three.js* in the toolbar saves `<project>.material.js` (details in [Exporting](docs/export.md)):

```js
import { createMaterial, update } from './Water-splash.material.js';
const material = createMaterial({ FbmNoiseBright: noiseTexture, BWGradient: gradientTexture });
// every frame: update(material, clock.elapsedTime);
```

The mesh needs `normal` and `uv` attributes. Textures: `colorSpace = THREE.NoColorSpace`, repeat wrapping (the shader converts sRGB itself).

## Textures

Drop images on the right panel (or *Add images…*); they are stored in the browser and referenced from the graph **by name**.
Click an image to add an *Image Texture* node with it, or type / pick the name in the node's *Texture* setting.
*Color space*: **sRGB** images are linearised in the shader (colour), **Non-colour** is read as data (masks, noise, height).
An empty or missing name samples white (like an unassigned texture slot). Wrapping is *repeat*, filtering is mip-mapped linear.
*Export* writes a bundle with the images the graph uses; *Import* reads either a bundle or a plain graph JSON.
Built-in images: `FbmNoiseBright`, `BWGradient`, `FbmNormal`; `FireShape`, `FireMask`, `FireNoise` for the Godot fire; and for the rain examples `RainCity`, `RainCityBlur`, `RainSky`, `RainSkyBlur`
(generated on first use; an image you delete is not added again).

## Typing values on unconnected inputs

`0.5` · `1, 0.5, 0` · `#ff8800` (sRGB hex → converted to linear) · `uv` · `pos` · `normal`.
Plain numbers are linear. A float wired to a vector input is splatted; a vector wired to a float input is averaged.

## Adding a node

A block is a blueprintsjs `NodeDef` plus a `glsl(c)` handler in `NODES` (`src/nodes.ts`), with its translations in
`ru.json` / `uk.json`; `npm run docs:nodes` adds it to the reference. Step by step, with the handler API, in
[How it works → Adding a block](docs/architecture.md#adding-a-block); the blueprintsjs limits that shaped the design are
at the end of the same page.
