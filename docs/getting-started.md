# Getting started

## Install and run

You need Node.js 20.19 or newer (22/24 are fine).

```bash
npm install
npm run dev            # http://localhost:5173
```

Open the address in Chrome, Edge or Firefox (WebGL2 is required). `?lang=en`, `?lang=ru` or `?lang=uk` in the address
picks the interface language; after that the choice in the toolbar is remembered.

`npm run build` type-checks and writes a static production build into `dist/`; it can be served by any web server
(`npm run preview` serves it locally). Everything is stored in the browser, there is no back end.

## The window

![The window: projects, palette, graph, details, preview, toolbar, textures, log](images/overview-dark.png)

| Area | |
|---|---|
| **Project tabs** (top left) | Every tab is a separate shader with its own preview settings. **+** adds one, double-click renames, **×** deletes. |
| **Editor bar** | The project name, the *Shader* badge, *Graph* / *GLSL* tabs (the second one shows the generated shader), undo / redo, comment, fit, problems. |
| **Palette** (left) | All blocks by category, with a search field. Drag a block onto the graph. |
| **Graph** (middle) | The shader itself. A minimap and the zoom level are in the corners. |
| **Details** (right of the graph) | Settings and input values of the selected block, its description; with nothing selected — the editor's shortcuts and problems. |
| **Preview** (right) | The shader on a sphere, a cube or a plane, redrawn live. The divider between the graph and the preview can be dragged. |
| **Toolbar** | Preview mesh and switches (*Lit*, *sRGB*, *Spin*, *Low res*), *Examples…*, *Copy GLSL*, *three.js*, *Unity*, *Export*, *Import*, theme and language. |
| **Textures** | The image library of the browser: built-in images and the ones you add. |
| **Log** (bottom right) | "Shader compiled", or the problems of the graph and GLSL errors. Click a line to jump to its block. |

## Your first shader

A new project (**+**) starts with four blocks: *Texture Coordinate → Noise Texture → Color Ramp → Material Output*.
That is already a complete shader — clouds of noise coloured by a ramp. Things to try:

1. Select **Noise Texture** and change *Scale* in the details panel (or directly on the block): the preview follows as you type.
2. Select **Color Ramp** and edit *Stops*: `0:#000, 0.5:#ff6a00, 1:#fff2c0` — position from 0 to 1, a colour after the colon.
3. Make it move: right-click on an empty spot, type `time`, press Enter — a **Time** block appears.
   Add a **Vector Math** block (*Add*), wire *Texture Coordinate → UV* into its first input, *Time* into the second,
   and the result into the noise's *Vector*. The clouds now drift diagonally.
4. Drag from the **Noise Texture**'s *Fac* output to *Material Output → Alpha*: the thin parts of the clouds become
   transparent and the checkerboard behind the preview shows through. (A float on a vector input is spread to all three
   components, so *Time* in step 3 moved the clouds along the diagonal.)
5. Switch the preview to **Plane** and turn **Spin** off to see the texture flat.

Everything is saved as you go. Open the *GLSL* tab to see the shader the graph became, and *Copy GLSL* to take it
with you. When a value cannot be read or a wire makes a loop, the block is outlined in red and the log says why
(see [Problems](editor.md#problems-and-the-log)).

## Where next

* [Working in the editor](editor.md) — everything the graph, the panels and the toolbar can do.
* [Examples](examples.md) — sixteen ready graphs, from a single noise to a ray-marched water splash.
* [Node reference](nodes.md) — what each block takes and gives.
