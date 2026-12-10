# How it works

```
 GraphEditor + shaderEditor() ──onChange──▶ App ──compile()──▶ { vertex, fragment, diagnostics, textures }
        ▲   (@blueprintsjs/shader nodes)    │                          │
        │                                │                          ├──▶ Preview (WebGL2)  ──GLSL error──┐
   IndexedDB projects ◀──persist()───────┘                          ├──▶ Log ◀───────────────────────────┘
                                                                    └──▶ Copy GLSL · three.js · Unity
```

The app stands on three packages of the blueprintsjs monorepo:

| Package | What the app takes from it |
|---|---|
| `@blueprintsjs/core` | The graph model: `Blueprint`, `NodeRegistry`, normalisation, the editing model behind the editor. |
| `@blueprintsjs/editor` | `GraphEditor` — palette, canvas, details panel, problems, undo, clipboard, themes — and its translations. |
| `@blueprintsjs/shader` | The blocks, the graph → GLSL compiler, the three.js and Unity exporters, `shaderEditor()` (GLSL tab, *Disabled* switch), the block texts in Russian and Ukrainian. |

The graph is a blueprint of type `shader` (`nodes`, `links`, `props`, `comments`). Every change goes to the app, which compiles the graph (debounced, 60 ms), hands the shader to the preview,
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
| `src/preview.ts` | WebGL2 renderer: meshes, uniforms, textures, GLSL error → line. |
| `src/textures.ts`, `backgrounds.ts`, `psx-images.ts` | Image library (IndexedDB) and the generated / bundled built-in images. |
| `src/examples.ts` | The example graphs and the preview settings each is meant for. |
| `src/i18n/` | The app's dictionaries (`en.json`, `ru.json`, `uk.json`), `tr()`, language detection, the editor's and the compiler's texts. |
| `src/theme/` | `tokens.css` (app colours), theme switching. |

In `@blueprintsjs/shader` (`packages/shader/src` of the monorepo): `nodes.ts` (the blocks), `compiler.ts`, `glsl-lib.ts`
(GLSL helpers: noise, fbm, voronoi, the effect scenes…, emitted once and only when used), `diagnostics.ts`,
`export-three.ts`, `export-unity.ts`, `plugin.ts`, `editor/`, `locales/`.

## The compiler

`compile(blueprint, registry, options)` of `@blueprintsjs/shader`:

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

GLSL types are `float` and `vec3`. Output pins carry the real type (`float`, `vec3`, `color` — the plugin registers them
with their socket colours); **input pins are `any`**, so any output can feed any input, and the editor shows a text field
for the value of an unconnected one (`PinTypeDef.literal: 'string'`). `c.in(pin, type)` converts: float → vec3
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
| `c.use(helper)` | Include a helper of `HELPERS` (`glsl-lib.ts`). |
| `c.fn(name, code)` | Add a function definition once per name. |
| `c.texture(name)` | The sampler uniform for a library image. |
| `c.f(n)` | A GLSL float literal. |
| `c.warn(code, params)` | Report a warning on the block. |
| `c.stage`, `c.target`, `c.node` | Which stage, `'web'` or `'unity'`, the block instance. |

### Diagnostics

A diagnostic is `{ severity, code, params, nodeId, message }`. `code` is stable (`no-output`, `many-outputs`, `cycle`,
`bad-literal`, `unknown-helper`, `unknown-node`, `no-glsl`, `compile-error`, `node-warning` + a `warning` code);
`message` is the English text for logs and tests, `shaderDiagnosticText(t, d)` translates it (`diag.shader.<code>` in the
package's dictionaries) — the log under the preview uses it. The plugin's `diagnose` gives the same problems to the
editor, so they also appear in its problem list and ⚠ counter.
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

`src/i18n/*.json` are flat dictionaries of this app's interface (`app.*`). The editor gets
`createText(shaderLocales[lang], editorLocales[lang])`: block titles, settings, options, descriptions and diagnostics
from `@blueprintsjs/shader/locales`, the editor's own interface from `@blueprintsjs/editor/locales`. English needs no
dictionary — the definitions are English. Changing the language rebuilds the editor with the same graph and view.

**Adding a language:** translate `en.json` to `xx.json` and add `xx` to `LANGS` in `src/i18n/index.ts`; add `xx` to the
locales of `@blueprintsjs/shader` and `@blueprintsjs/editor` in the monorepo (their tests check coverage).
`test/unit/i18n.test.ts` checks that the app dictionaries have the same keys and placeholders.

## Themes

`src/theme/tokens.css` holds the app colours per theme as CSS custom properties; `style.css` uses only tokens (a test
checks it). The editor has its own dark, light and auto themes (`theme` option, `setTheme()`), styled with `--bpe-*`
tokens; *System* maps to `auto`. A small inline script in `index.html` applies the saved theme before the styles load, so
there is no flash; *System* follows `prefers-color-scheme` live.

## Adding a block

Blocks live in `@blueprintsjs/shader`. Two ways to add one:

**In the package** (for everyone): in the blueprintsjs monorepo, add a definition to `NODES` in
`packages/shader/src/nodes.ts`:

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

`def()` marks it as a shader node; `inp(id, label, default)` is an input; `fo`, `vo`, `co` are float, vector and colour
outputs. Settings go in `props` (`number`, `boolean`, `string`, `select` with `options`, `code`). Larger GLSL goes into a
helper in `glsl-lib.ts` (`{ code, deps }`), pulled in with `c.use()`. Translate it in `src/locales/ru.ts` and `uk.ts`
(`node.cv.step`, new `label.*`, `desc.cv.step`) — the package's tests list what is missing and compile every block with
every option. Release the package, update it here, run `npm run docs:nodes`; the browser tests then compile the new block
with a real WebGL2 driver.

**In this app only**: pass the definition to the registry in `src/app/app.ts` — `createShaderRegistry([step])` — with
`type`, `category`, `graph: 'shader'`, pins (inputs of type `any`) and the `glsl` handler; its texts can go into the app
dictionaries, which `editorText()` would then need to include.

Run `npm run golden:update` only if an example uses the block.
