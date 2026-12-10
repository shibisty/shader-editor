# Development

TypeScript (strict) + Vite. Node 20.19+.

```bash
npm install
npm run browsers       # once: Playwright's Chromium for the browser and e2e tests
npm run dev            # http://localhost:5173
```

## Scripts

| Command | |
|---|---|
| `npm run dev` | Vite dev server with hot reload. |
| `npm run build` | `tsc --noEmit` + production build into `dist/`. `npm run preview` serves it. |
| `npm run typecheck` | `tsc --noEmit`. |
| `npm run lint` | ESLint (typescript-eslint). In `src/app` and `src/main.ts`, interface text written as a literal (`textContent = 'Save'`) and `alert()` are errors: use `tr()` and `dialog.ts`. |
| `npm run format` / `format:check` | Prettier (print width 160). |
| `npm test` | Unit tests in Node. |
| `npm run test:browser` | Vitest in headless Chromium (real WebGL2). |
| `npm run test:e2e` | Playwright against the dev server (port 5174). |
| `npm run coverage` | Unit tests with coverage; thresholds 80 % lines, 70 % functions and branches. |
| `npm run test:all` | Type check, lint, unit, browser, e2e. |
| `npm run golden:update` | Rewrites the golden files of the exporters (review the diff). |
| `npm run docs:nodes` | Regenerates `docs/nodes.md` from the node definitions of `@blueprintsjs/shader`. |
| `npm run docs:screenshots` | Re-renders the pictures in `docs/images/`. |

`PW_CHANNEL=chrome` (PowerShell: `$env:PW_CHANNEL='chrome'`) runs the browser tests, the e2e tests and the screenshots
in the installed Google Chrome instead of Playwright's Chromium — handy when the Chromium download is blocked.

## Tests

| Layer | Where | What it checks |
|---|---|---|
| Unit | `test/unit/` | The examples compiled and exported (PS1 plumbing, textures, custom GLSL), the texture library and projects (on fake IndexedDB), the import format, the app dictionaries, themes, settings, the docs (the node reference is current, links and images resolve). The blocks themselves — every block with every option, literals, cycles, stages, the exporters, the translations — are tested in the blueprintsjs monorepo (`packages/shader/test`). |
| Golden files | `test/unit/__golden__/` | The GLSL, three.js module and Unity shader of every example. Any change in the output fails `exports.snapshot.test.ts`; if it is intended, `npm run golden:update` and review the diff. |
| Browser | `test/browser/` | Every example and every block variant compiled **by a real WebGL2 driver** (SwiftShader), GLSL errors mapped to blocks, a rendered frame. |
| End-to-end | `test/e2e/` | Start-up, themes (incl. no flash on load), languages, projects (add, rename, switch, delete, reload), examples, import / export, the log → block link, saving on leave. |

The browser and e2e layers run with `--use-angle=swiftshader`, so they work on machines and CI runners without a GPU.

## Documentation

* `docs/nodes.md` is generated (`test/unit/node-reference.ts`) from the installed `@blueprintsjs/shader` — after
  updating the package, run `npm run docs:nodes`; `docs.test.ts` fails when it is out of date.
* `docs/images/` is rendered by `scripts/screenshots.mjs`: it starts its own Vite server, opens the app in headless
  Chromium with clean storage, freezes the shader time (`preview.opts.time`) and takes the shots, so reruns give the
  same pictures. `npm run docs:screenshots -- gallery tabs` renders only the named shots; the list is the `shots` object
  in the script. The gallery takes a couple of minutes on SwiftShader (the ray-marched effects are heavy on a CPU).
* `docs.test.ts` also checks that every relative link and image in `README.md` and `docs/*.md` exists.

## Conventions

* Interface strings go through `tr('app.…')`; add the key to all three dictionaries.
* `style.css` uses colour tokens only (`var(--…)` from `tokens.css`); a test rejects colour literals.
* Blocks: English texts in `nodes.ts`, translations in `ru.json` / `uk.json`; descriptions for anything that is not
  obvious from its name.
* Keep generated GLSL deterministic (no `Date`, no random ids) — the golden files depend on it.
