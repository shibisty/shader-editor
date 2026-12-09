# How it works

```
 blueprintsjs GraphEditor ──onChange──▶ App ──compile()──▶ { vertex, fragment, diagnostics, textures }
        ▲   (nodes.ts defs)              │                          │
        │                                │                          ├──▶ Preview (WebGL2)  ──GLSL error──┐
   IndexedDB projects ◀──persist()───────┘                          ├──▶ Log ◀───────────────────────────┘
                                                                    └──▶ Copy GLSL · three.js · Unity
```

The graph is a standard blueprintsjs blueprint (`nodes`, `links`, `props`, `comments`), edited by blueprintsjs'
`GraphEditor`. Every change goes to the app, which compiles the graph (debounced, 60 ms), hands the shader to the preview,
writes the diagnostics to the log and saves the project. Nothing runs on a server.

## Source map

| File | |
|---|---|
| `src/main.ts` | Entry: picks the language and theme, starts the app. |
| `src/app/app.ts` | Wiring: projects, editor, live recompilation, diagnostics list, preview, imports and exports. |
| `src/app/projects.ts`, `tabs.ts` | Projects (blueprint + preview settings) in IndexedDB, and the tab bar. |
| `src/app/toolbar.ts`, `textures-panel.ts`, `log.ts`, `splitter.ts`, `dialog.ts` | Interface parts. `dialog.ts` replaces `confirm` / `alert` with themed, translated dialogs. |
| `src/app/bundle.ts` | The export / import file format, with validation. |
| `src/app/settings.ts` | `localStorage` keys: last project, clipboard, theme, language, the pending save. |
| `src/types.ts` | Shared types: `ShaderNodeDef`, `GlslContext`, `Diagnostic`, `CompileResult`, … |
| `src/nodes.ts` | The blocks: blueprintsjs `NodeDef` (pins, settings, category) + a `glsl(c)` handler each. |
| `src/compiler.ts` | Blueprint → GLSL ES 3.00 (vertex + fragment), diagnostics. |
| `src/glsl-lib.ts` | GLSL helpers (noise, fbm, voronoi, the effect scenes, …), emitted once and only when used. |
| `src/preview.ts` | WebGL2 renderer: meshes, uniforms, textures, GLSL error → line. |
| `src/export-three.ts`, `export-unity.ts` | Exporters (see [Exporting](export.md)). |
| `src/textures.ts`, `backgrounds.ts`, `psx-images.ts` | Image library (IndexedDB) and the generated / bundled built-in images. |
| `src/examples.ts` | The example graphs and the preview settings each is meant for. |
| `src/i18n/` | Dictionaries (`en.json`, `ru.json`, `uk.json`), `tr()`, language detection, editor and diagnostic texts. |
| `src/theme/` | `tokens.css` (app colours), theme switching, the editor's light / auto theme until blueprintsjs 0.3.0. |

## The compiler

`compile(blueprint, registry, options)` in `src/compiler.ts`:

1. **Find the root.** The first enabled *Material Output* (no output → error, several → warning).
2. **Two stages.** The fragment stage starts from the output's *Color*, *Alpha* and *Normal* inputs; the vertex stage from
   *Vertex Offset* and from the inputs of every *Per Vertex* block the fragment stage reads.
3. **Walk.** A depth-first walk from those inputs collects the reachable blocks in dependency order. A wire that leads back
   into a block being visited is cut and reported (*cycle*). Blocks nothing reads are not emitted at all.
4. **Emit.** Each block's `glsl(c)` handler runs once per stage and returns `{ outputPin: 'GLSL expression' }`. Only outputs
   that something reads are declared, as `v_<node>_<pin>` locals, so a shared sub-graph is computed once. Every block's
   code starts with a `// <id> · <Title>` comment — the code tab and the GLSL error mapping use it.
5. **Assemble.** Helpers the handlers asked for (`c.use`) are emitted once, dependencies first; samplers are declared for
   the images the stage reads (`uTex0…`, numbered in order of first use across both stages); varyings for *Per Vertex*;
   the *Material Output* raster settings (vertex snapping, affine UVs) add their plumbing.

The result is `{ vertex, fragment, parts, textures, diagnostics, hasErrors }`. `parts` holds the raw pieces (helpers,
functions, lines, the returned expressions, varyings, raster settings) for exporters that build their own shader around
them — the Unity exporter does.

### Types and conversions

GLSL types are `float` and `vec3`. Output pins carry the real type (`number`, `vec3`, `color`); **input pins are `any`**,
because blueprintsjs' `PinType` is a closed set with a fixed connection rule. `c.in(pin, type)` converts: float → vec3
splats, vec3 → float averages (`dot(v, vec3(1/3))`). An input without a wire uses its typed value (`parseLiteral`: numbers,
vectors, sRGB hex → linear, `uv` / `pos` / `normal`) or its default.

### The handler API (`GlslContext`)

| | |
|---|---|
| `c.in(pin, 'float' \| 'vec3')` | GLSL expression of an input, converted. |
| `c.linked(pin)` | Whether a wire feeds the input. |
| `c.prop(id)` | A setting (or its default). |
| `c.line(code)` | A statement before the outputs (temporaries, loops). |
| `c.tmp(hint)` | A fresh local name. |
| `c.use(helper)` | Include a helper of `glsl-lib.ts`. |
| `c.fn(name, code)` | Add a function definition once per name. |
| `c.texture(name)` | The sampler uniform for a library image. |
| `c.f(n)` | A GLSL float literal. |
| `c.warn(code, params)` | Report a warning on the block. |
| `c.stage`, `c.target`, `c.node` | Which stage, `'web'` or `'unity'`, the block instance. |

### Diagnostics

A diagnostic is `{ severity, code, params, nodeId, message }`. `code` is stable (`no-output`, `many-outputs`, `cycle`,
`bad-literal`, `unknown-helper`, `unknown-node`, `no-glsl`, `compile-error`, `node-warning` + a `warning` code); the
interface translates `diag.<code>` / `warn.<code>` with the params, `message` is the English text for logs and tests.
When the GPU driver rejects the shader, `errorLine()` reads the line number from the info log and `nodeAtLine()` finds the
closest `// <id> · ` comment above it, so the error points at a block too.

## The preview

`src/preview.ts` is a small WebGL2 renderer: a sphere, a cube (one quad per face) or a subdivided plane; `uTime` (or a
fixed time, for tests and screenshots: `preview.opts.time`); the optional light and sRGB encoding; the library images as
mip-mapped, repeating textures (sRGB decoding is done by the shader, so data images stay exact). *Low res* renders 240
lines and scales up with `image-rendering: pixelated`. GPU resources are freed on `destroy()`; when WebGL2 is unavailable
the log says so and the editor keeps working.

## Storage

| Where | What |
|---|---|
| IndexedDB `shader-blueprints-projects` | Projects: id, blueprint, preview settings, created / updated time. Saved 300 ms after a change. |
| IndexedDB (texture library) | Images by name, as blobs. Built-ins are generated once per version flag. |
| `localStorage` | Theme, language, last open project, the editor clipboard, and a *pending* copy of the open project written synchronously on `pagehide` / `visibilitychange` — IndexedDB writes can be cut off when a tab closes, so the next start applies the pending copy first. |

Without IndexedDB (private modes of some browsers) both fall back to memory for the session.

## Translations

`src/i18n/*.json` are flat dictionaries. `app.*` is this app's interface, `diag.*` / `warn.*` the diagnostics, and the
block texts for the editor: `node.<type>` (title), `cat.<category>`, `label.<English label>` (pins, settings, select
options), `desc.<type>`. English needs no block keys — the definitions in `nodes.ts` are English. The editor's own
interface comes from `blueprintsjs/locales`. Changing the language rebuilds the editor with the same graph and view.

**Adding a language:** copy `en.json` plus the block keys of `ru.json` to `xx.json`, translate, add `xx` to `LANGS` in
`src/i18n/index.ts`. `test/unit/i18n.test.ts` checks that every dictionary has the same keys and placeholders and covers
every block.

## Themes

`src/theme/tokens.css` holds the app colours per theme as CSS custom properties; `style.css` uses only tokens (a test
checks it). The editor is themed through blueprintsjs' `--bpe-*` tokens. A small inline script in `index.html` applies the
saved theme before the styles load, so there is no flash; *System* follows `prefers-color-scheme` live.

blueprintsjs 0.2.0 on npm has a dark-only stylesheet: `src/theme/editor-theme.ts` adds the token-based stylesheet of 0.3.0
on top of it. When 0.3.0 is published, update the dependency and delete that file (the app already calls the native
`setTheme()` when it exists).

## Adding a block

1. Add a definition to `NODES` in `src/nodes.ts`. `def()` adds the no-op `compile` that keeps the editor's JavaScript
   checks quiet:

   ```ts
   def({
     type: 'cv.step',
     category: 'converter',
     title: 'Step',
     keywords: ['threshold', 'edge'],
     description: 'Returns 0 below Edge and 1 from Edge up.',
     ports: { inputs: [inp('Value', 'Value', 0.5), inp('Edge', 'Edge', 0.5)], outputs: [fo('Result', 'Result')] },
     glsl: (c) => ({ Result: `step(${c.in('Edge', 'float')}, ${c.in('Value', 'float')})` }),
   }),
   ```

   `inp(id, label, default)` is an input; `fo`, `vo`, `co` are float, vector and colour outputs. Settings go in `props`
   (`number`, `boolean`, `string`, `select` with `options`, `code`). Larger GLSL goes into a helper in `glsl-lib.ts`
   (`{ code, deps }`) and is pulled in with `c.use()`.
2. Translate it: `node.cv.step`, new `label.*`, `desc.cv.step` in `ru.json` and `uk.json` — `npm test` lists what is
   missing.
3. `npm run docs:nodes` regenerates [the node reference](nodes.md).
4. The unit tests compile every block with every option; the browser tests compile them with a real WebGL2 driver — new
   blocks are picked up automatically. Run `npm run golden:update` only if an example uses the block.

## Limits of blueprintsjs that shaped this

* `PinType` is closed and `canConnect` is fixed, so inputs are `any` and the compiler converts; socket colours come from
  `PIN_COLORS`. In TypeScript the shader pin types go through `asPinType()`.
* Inline editors exist only for `string | number | boolean | element(s) | any`: vectors and colours are typed as text.
* The editor's *JavaScript* tab name and its "no event node" check come from blueprintsjs' scripting use.

Small upstream changes that would remove the workarounds: an open `PinType`, a per-registry connect rule, pluggable
inline editors per pin type (colour picker, vec3), and a configurable code-tab label.
