# Exporting

A graph leaves the editor in four ways. All exports are named after the project (`Water splash` →
`Water-splash.material.js`, …).

## Copy GLSL

*Copy GLSL* copies both stages, GLSL ES 3.00 — the same text as the editor's code tab. To run it in your own WebGL2 code,
provide what the preview provides:

| Stage | Name | |
|---|---|---|
| vertex | `in vec3 aPos`, `in vec3 aNormal`, `in vec2 aUV` | Object-space position, normal, UV. |
| vertex | `uniform mat4 uMVP`, `uniform mat4 uModelView` | Projection × model-view, model-view. |
| both | `uniform float uTime` | Seconds. |
| fragment | `uniform float uLit` | 1 = apply the preview's single directional light to *Material Output → Normal*, 0 = emission. |
| fragment | `uniform float uSRGB` | 1 = encode the linear result to sRGB, 0 = write it as is. |
| fragment | `uniform mat3 uNormalMat` | Normal matrix (for the light). |
| fragment | `uniform sampler2D uTex0, uTex1, …` | The images of the graph, in the order they first appear. Linear filtering, repeat wrap, *without* sRGB decoding (the shader linearises sRGB images itself). |

The fragment stage writes `out vec4 fragColor` with straight (non-premultiplied) alpha; draw with
`blend(SRC_ALPHA, ONE_MINUS_SRC_ALPHA)`. Inside the code, `BP_UV`, `BP_POS`, `BP_NORMAL`, `BP_NORMALV`, `BP_VIEWDIR`,
`BP_UVWT` and `BP_VCOLOR` are `#define`s, so the same block code works in both stages.

## three.js

*three.js* saves `<project>.material.js`, an ES module:

```js
import * as THREE from 'three';
import { createMaterial, update } from './Water-splash.material.js';

const loader = new THREE.TextureLoader();
const noise = loader.load('noise.png');
noise.colorSpace = THREE.NoColorSpace;            // the shader converts sRGB itself
noise.wrapS = noise.wrapT = THREE.RepeatWrapping;

const material = createMaterial({ FbmNoiseBright: noise }); // keys = texture names of the graph
const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32), material);

renderer.setAnimationLoop(() => {
  update(material, clock.getElapsedTime());
  renderer.render(scene, camera);
});
```

It is a `RawShaderMaterial` (GLSL3), transparent and double-sided; the preview's attribute and matrix names are mapped
onto three's (`position`, `normal`, `uv`, `modelViewMatrix`, `projectionMatrix`, `normalMatrix`). A texture you do not
pass reads as white. `material.uniforms.uLit` / `uSRGB` work as above (defaults 0 and 1). The mesh needs `normal` and `uv`
attributes.

## Unity

*Unity* saves `<project>.shader`: ShaderLab with a CG/HLSL pass for the **built-in render pipeline**, unlit,
`Queue = Transparent`, `Blend SrcAlpha OneMinusSrcAlpha`, `ZWrite Off`, `Cull Off` (change the render state at the top of
the file if you need something else). Drop it into `Assets/`, create a material with it, and assign the images to the
properties `_Tex0`, `_Tex1`, … (their names in the inspector are the texture names of the graph).

What maps to what:

| Graph | Unity |
|---|---|
| *Time* | `_Time.y` |
| *Vertex Color* | the vertex / particle colour (`COLOR`) |
| *Vertex TexCoord* U V W T | `TEXCOORD0.xyzw` — for particles add the Custom Vertex Streams *UV* and *Custom1.xy* |
| Image textures | `sampler2D _TexN`; `_TexN_TexelSize` when *Closest* filtering needs the size |
| *Per Vertex*, *Vertex Snap*, *Affine Mapping* | extra interpolators, clip-space snapping, the same affine trick |
| Colour maths | linear; untick *sRGB* in the import settings of Non-colour images |

The GLSL → HLSL translation is mechanical (`vec3` → `float3`, `mix` → `lerp`, `texture` → `tex2D`, `textureLod` →
`tex2Dlod`, `mod` and `atan` rewritten, matrices via `mul`). Built-in blocks are covered by tests; code you typed into a
*Custom GLSL* block goes through the same rewrite, so GLSL-only constructs in it may need a manual touch. *Material Output
→ Normal* is not lit (the pass is unlit). URP / HDRP need a Shader Graph *Custom Function* or a hand port.

## Project file

*Export* saves `<project>.blueprint.json`, *Import* reads it back as a new project. If the graph uses no images it is the
plain blueprintsjs JSON:

```json
{
  "version": 1,
  "id": "bp",
  "name": "Noise",
  "nodes": [
    { "id": "n2", "type": "tex.noise", "pos": [300, 40], "props": { "Scale": 6, "Detail": 4 } },
    { "id": "n4", "type": "out.material", "pos": [920, 100] }
  ],
  "links": [{ "from": ["n2", "Fac"], "to": ["n4", "Alpha"] }],
  "comments": []
}
```

Values typed on inputs are stored in `props` under the pin id; settings under their own ids. When images are used, the file
is a bundle that carries them as data URLs:

```json
{
  "format": "shader-blueprints",
  "version": 1,
  "blueprint": { "...": "as above" },
  "textures": { "FireShape": "data:image/png;base64,…" }
}
```

On import the images are added to the library (an image with the same name is replaced) and the graph opens in a new tab.
Anything else — another JSON, a newer bundle version — is refused with a message, nothing is changed.
