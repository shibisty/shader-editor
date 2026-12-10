# Working in the editor

The graph editor is `GraphEditor` of [`@blueprintsjs/editor`](https://www.npmjs.com/package/@blueprintsjs/editor) with the
shader blocks of [`@blueprintsjs/shader`](https://www.npmjs.com/package/@blueprintsjs/shader); Shader Blueprints compiles
what you build and shows it. This page goes through the window from the graph outwards.

## Adding blocks

* **Drag from the palette** on the left (the search field filters it, keywords included: `perlin` finds *Noise Texture*).
* **Right-click**, double-click or **Tab** on an empty spot: a search box opens where you clicked; type and press Enter.
* **Drag a wire from a pin and drop it on empty space**: the search box opens, lists only blocks that fit, and the new
  block comes connected.
* **Click a texture** in the *Textures* panel: an *Image Texture* block with that image is added.

## Wires

Drag from an output (right side of a block) to an input (left side). An input takes one wire; wiring a new one replaces the
old. **Alt + click** on a pin breaks its wires; click a wire to select it and **Del** to remove it.

Inputs accept anything: a float wired into a vector input is spread to all three components, a vector wired into a float
input is averaged. Sockets are coloured by type — grey float, violet vector, yellow colour. A wire that would close a
loop is ignored, and the log says so.

## Values on unconnected inputs

An input without a wire shows a small field with its value. It understands:

| You type | It means |
|---|---|
| `0.5` | a float (linear) |
| `1, 0.5, 0` | a vector; missing components are 0 |
| `#ff8800`, `#f80` | an sRGB colour, converted to linear |
| `uv` | the mesh UV (`vec3(uv, 0)`) |
| `pos` | the object-space position |
| `normal` | the object-space normal |

Text the compiler cannot read is reported in the log (*Cannot read "…" on input "…"*) and the input counts as 0.

## Settings and the details panel

Select a block to see its description, its **settings** (operations, modes, numbers that are not inputs) and its
**inputs** in the details panel on the right. Fields apply as you type. *Disabled* mutes a block: its outputs read as 0.
With nothing selected the panel shows the blueprint's description, the editor's shortcuts and the problem list.

![A selected block and its settings](images/node-details.png)

Some settings change the pins: the *Math* and *Vector Math* operation, *Count* of *Multiply (many)*, the pin lists of
*Custom GLSL*.

## Organising the graph

* **Drag on empty space** draws a selection frame (**Shift** adds to the selection). Drag a block's header to move it.
* **C** puts a comment box around the selection; moving the comment moves its blocks.
* **Ctrl+C / Ctrl+V / Ctrl+X / Ctrl+D** — copy, paste, cut, duplicate (the clipboard works between projects).
* **Ctrl+Z / Ctrl+Y** — undo and redo.
* **Right-drag** or **Space + drag** pans; the **wheel** zooms; **F** fits the graph (or the selection)
  to the screen; the minimap in the corner jumps on click.

## The code tab

*GLSL* in the editor bar shows the generated shader: the vertex stage, then the fragment stage, GLSL ES 3.00, exactly
what the preview runs. Each block's code starts with a `// id · Title` comment;
click that line to jump to the block. *Copy GLSL* in the toolbar copies the same text.

![The generated GLSL of the Godot fire](images/code-view.png)

## Problems and the log

The log under the preview lists what the last compilation found: a green "Shader compiled", warnings in orange, errors in
red. A line that belongs to a block is clickable and selects that block; the block is outlined in the graph.

![A problem in the graph: the log entry points at the block](images/diagnostics.png)

| Message | What to do |
|---|---|
| Add a Material Output node | Every shader ends in *Material Output*. |
| More than one Material Output | Only the first one is used; delete or disable the others. |
| The graph has a loop: the wire is ignored | A block's output leads back into itself; cut one of the wires. |
| Cannot read "…" on input "…" | Fix the typed value (see the table above). |
| Unknown node type "…" | The graph came from a newer version or was edited by hand. |
| Unknown GLSL helper "…" | *Custom GLSL → Helpers* names a helper that does not exist. |
| *Block*: *GLSL error* | The GPU driver rejected the code — usually a *Custom GLSL* body; the line is mapped back to the block. |
| A ramp needs at least two stops | Write the *Color Ramp* stops as `0:#000, 1:#fff`. |
| Normal Map / Bump works only in the fragment stage | They need screen-space derivatives; do not feed them into *Vertex Offset* or *Per Vertex*. |
| Cannot use "…" (Custom GLSL) | Pins are written `name:float`, `name:vec3` or `name:color`, unique, not a GLSL keyword. |

The same problems are listed in the details panel (with nothing selected) and counted by the ⚠ button of the editor bar.

## The preview

| Control | |
|---|---|
| **Sphere / Cube / Plane** | The mesh. The cube has one quad per face (for the PS1 affine warp); the plane fills the view and is subdivided (for vertex offsets). |
| **Lit** | Lights the result with one directional light using *Material Output → Normal*. Off = the colour as it is (emission). |
| **sRGB** | Converts the linear result for display. Off for effects that already produce display values (the full-screen examples). |
| **Spin** | Rotates the mesh slowly. |
| **Low res** | Renders 240 lines and scales up without smoothing (PS1 look). |

These switches are saved with the project. The checkerboard behind the mesh shows *Alpha*. Drag the divider between the
graph and the preview to give either more room.

## Textures

The *Textures* panel is the browser's image library. **Drop** images on the right panel or use *Add images…*; they are
stored in IndexedDB and referenced from the graph **by name**, so a renamed or deleted image samples white. Click a thumbnail
to add an *Image Texture* block with it; × deletes it from the library (a built-in image you delete is not regenerated).

In *Image Texture*: *Color space* **sRGB** linearises the colour, **Non-colour** reads data as is (masks, noise, heights,
normal maps); *Filter* **Linear** (mip-mapped) or **Closest** (texel centres, no mipmaps — pixel art, PS1).

Built-in images: `FbmNoiseBright`, `BWGradient`, `FbmNormal`, `FireShape`, `FireMask`, `FireNoise`, `RainCity`,
`RainCityBlur`, `RainSky`, `RainSkyBlur`, `PsxChecker`, `PsxBricks`, `PsxPalette`.

## Projects

![Several projects in tabs](images/tabs.png)

Each tab is a project: a graph plus its preview settings. Projects live in the browser's IndexedDB and are saved a moment
after every change (and when the page is closed or hidden), so a reload brings back all tabs and the one you were in.

* **+** — a new project with the starter graph.
* **Double-click** a tab or press **F2** — rename (the name is also the blueprint's name and the export file name).
* **×** — delete, after a confirmation.
* *Examples…* and *Import* open their graph as a new project; your projects are never overwritten.

Projects belong to this browser profile. To move them, *Export* each one and *Import* it elsewhere.

## Import and export

| Button | Saves |
|---|---|
| *Copy GLSL* | Both stages to the clipboard. |
| *three.js* | `<project>.material.js`, an ES module with a `RawShaderMaterial` factory. |
| *Unity* | `<project>.shader` for the built-in render pipeline. |
| *Export* | `<project>.blueprint.json` — the graph, plus the images it uses when there are any. |
| *Import* | Reads such a file (or a plain blueprint JSON) into a new project named after the file. |

Details of every format: [Exporting](export.md).

## Theme and language

![The interface in Russian](images/ui-ru.png)

*Theme*: **Dark** (default), **Light**, or **System**, which follows the operating system live. *Language*: English,
Russian (Русский), Ukrainian (Українська) — the toolbar, the editor, block names, settings, descriptions and the log are
all translated. Both choices are remembered; `?lang=` in the address overrides the language once.

![The light theme](images/overview-light.png)

## Shortcuts

| Keys | |
|---|---|
| Right-click, double-click, Tab | Add a block |
| Drag a pin / drop on empty space | Connect / add a connected block |
| Alt + click | Break the wires of a pin |
| Drag on empty space (+ Shift) | Frame selection (add to it) |
| Right-drag, Space + drag, wheel | Pan, zoom |
| Ctrl+C / V / X / D | Copy, paste, cut, duplicate |
| Ctrl+Z / Ctrl+Y | Undo, redo |
| Del | Delete the selection |
| C | Comment around the selection |
| F | Fit to screen |
| F2 on a tab | Rename the project |
