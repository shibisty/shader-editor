# Examples

*Examples…* in the toolbar opens a ready graph as a new project (your projects are not touched). Each example opens with
the preview settings it was made for — the full-screen effects switch to the plane with the light off. The pictures below
are rendered by the app itself (`npm run docs:screenshots`).

![All examples](images/gallery.png)

## Basics

### Noise → ramp

<img src="images/example-noise.png" width="240" align="right" alt="Noise → ramp">

The starter graph of a new project: *Texture Coordinate → Noise Texture → Color Ramp → Material Output*. The smallest
complete shader — read it first.

**Try:** *Scale* and *Detail* of the noise; replace the ramp's stops; wire *Fac* into *Alpha*.

<br clear="right">

### Fire flow, simple / final / final on textures

<img src="images/example-final.png" width="240" align="right" alt="Fire flow, final">

Three steps of a stylised fire for particles, wired from an Amplify Shader Editor graph. *Simple*: two noises, each with
its own tiling and scroll speed (`uv × tiling + speed × time`), multiplied into the opacity. *Final* adds vertex waves
(*Vertex Offset*), a scrolling edge mask (*Border*), colour × mask × *Vertex Color*, and a six-input *Multiply (many)*
into the alpha; the groups are comment boxes. *On textures* is the same graph sampling the library images
`FbmNoiseBright` and `BWGradient` instead of procedural noise — the form that exports cheaply to Unity.

**Try:** the *Speed* inputs; switch the preview to *Plane* to see the vertex waves.

<br clear="right">

### Relief: normal map / bump from noise

<img src="images/example-bump.png" width="240" align="right" alt="Bump from noise">

Lighting with *Material Output → Normal* (turn **Lit** on). *Normal map* reads the tangent-space image `FbmNormal`
(Non-colour) through *Normal Map*; *Bump* builds the normal from a procedural height (a noise) with screen-space
derivatives.

**Try:** *Strength* of Bump between 0.1 and 0.5; feed a *Voronoi Texture* into its *Height*.

<br clear="right">

### Custom GLSL: rings

<img src="images/example-custom.png" width="240" align="right" alt="Custom GLSL rings">

One *Custom GLSL* block with inputs `p:vec3, t:float`, outputs `v:float, c:color` and a three-line body. Its pins follow
the text of its settings.

![The Custom GLSL block and its code](images/custom-glsl.png)

**Try:** change the code — `sin(d * 40.0 - t * 4.0)` → `sin(d * 80.0 + t)` — or add `n:float` to the inputs and wire a
noise into it. A typo shows the driver's error in the log, pointing at the block.

<br clear="right">

## Ported effects

### Growing Tendrils

<img src="images/example-tendrils.png" width="240" align="right" alt="Growing Tendrils">

An ISF generator rebuilt as a graph: *Camera Ray* and *Light Direction* feed *Tendril Room* — a ray-traced room where
tendrils of beads grow from the floor, wriggle and retract, with soft shadows on the walls and an optional mirror bounce —
then *Frame Border* and *Tone Map*.

**Try:** *Tendrils*, *Growth Speed*, *Flow Amplitude*, *Color A* / *Color B*; *Wall Reflection* up for the mirror bounce.

<br clear="right">

### Rain on Glass

<img src="images/example-rainGlass.png" width="240" align="right" alt="Rain on Glass">

*Rain Drops* produces a refraction **Offset**, a drop **Mask** and wiped **Trails**. The offset is added to the UV of the
sharp night city (`RainCity`), which is mixed over the blurred one (`RainCityBlur`) by the mask — so the city is sharp
only inside the drops, like through a real window.

**Try:** *Amount*, *Size*, *Refraction*; swap the backgrounds for your own photos (sharp + blurred).

<br clear="right">

### Rain on Umbrella

<img src="images/example-rainUmbrella.png" width="240" align="right" alt="Rain on Umbrella">

The same drops with *Flow: Outward*, running from the centre of the dome; the lights behind the fabric (`RainSky`,
`RainSkyBlur`) scroll slowly — you are walking — and *Umbrella Ribs* draws ribs, sagging panels and the hub on top.

<br clear="right">

### PSX: vertex lit / palette

<img src="images/example-psx.png" width="240" align="right" alt="PSX vertex lit">

The PlayStation look of [psx_retroshader](https://github.com/dsoft20/psx_retroshader): *Material Output* snaps vertices
to a 160 × 120 grid and maps the texture affinely (the warp along the cube's faces), the texture is point-sampled
(*Filter: Closest*), light and fog are computed per vertex through *Per Vertex* blocks, colours are posterized. *Palette*
looks the colour up in the original 1-D palette image instead. Opens on the cube with *Low res*.

**Try:** *Affine Mapping* 0 ↔ 1; *Vertex Snap* 0 (off); *Posterize* levels; *Low res* off.

<br clear="right">

### Fire (Godot canvas_item)

<img src="images/example-godotFire.png" width="240" align="right" alt="Godot fire">

A Godot 2D fire shader, one block per line of the original: two flame layers (outside = R, inside = G of `FireShape`)
sampled through UVs that a scrolling noise and a normal map distort, a mask keeping the base still, vertical colour
gradients, and *Time* stepped to 12 fps (*Frame Rate*).

**Try:** *Frame Rate* 0 for smooth motion; the gradient colours.

<br clear="right">

## Scenes after photos

### Campfire / Campfire: catching and dying

<img src="images/example-campfire.png" width="240" align="right" alt="Campfire">

A night campfire: *Flame* (rising turbulence cut into tongues), *Sparks* (embers streaking up in a widening cone),
*Smoke* (a plume leaning with the wind) and *Campfire Ground* (logs, glowing embers, a pool of firelight on the soil), all
lit by one firelight colour × the flame's flicker, tone-mapped with ACES. One **Fire strength** value drives everything;
in *catching and dying* a slow sine moves it from embers to full fire and back.

<img src="images/example-campfireCycle.png" width="240" align="right" alt="Campfire, low">

**Try:** *Fire strength* 0.3 (a low bed of flames), 1 (tall fire); *Drift* of the smoke; the firelight colour.

<br clear="right">

### Water splash

<img src="images/example-splash.png" width="240" align="right" alt="Water splash">

A drop falls onto a dark wet stone and splashes into a crown. *Water Splash* ray-marches the whole scene for the *Camera
Ray* and the *Light Direction* and repeats every *Cycle* seconds: the falling drop, the crown rising with spikes and beads
on their tips, droplets on ballistic paths, the collapse, rings spreading on the surface. The water is shaded as clear
glass (Fresnel reflection of a dim studio, a view through the thin sheet, fine ripples), and the wet stone mirrors it.
It is a procedural crown, not a fluid simulation — every cycle is the same. It is the heaviest example; on a weak GPU
lower *Droplets* and *Surface Detail*.

**Try:** *Crown Height*, *Spikes*, *Cycle (s)* 6 for slow motion; *Sky Color* `0.01, 0.012, 0.02` for a darker studio.

<br clear="right">

## Making your own from an example

Examples are ordinary projects: change anything, rename the tab, *Export* the result. To start a new effect from one,
open the example and delete what you do not need — the blocks keep their settings when copied (**Ctrl+C**) into
another project.
