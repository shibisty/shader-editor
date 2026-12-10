// Example graphs (plain blueprintsjs JSON of type `shader`).
import type { Blueprint, NodeInstance, PinRef } from '@blueprintsjs/core';
import { createShader } from '@blueprintsjs/shader';

/** [id, type, position, props?, extra fields?] */
type NodeSpec = [string, string, [number, number], Record<string, unknown>?, Partial<NodeInstance>?];
/** ['node.Pin', 'node.Pin'] */
type LinkSpec = [string, string];
type Vec2 = [number, number];

const ref = (s: string): PinRef => {
  const [node = '', pin = ''] = s.split('.');
  return [node, pin];
};

const GREEN = '#3f7a2a'; // header of "property" nodes, as in Amplify

function build(nodes: NodeSpec[], links: LinkSpec[]): Blueprint {
  const bp: Blueprint = createShader({ name: 'Shader' });
  bp.nodes = nodes.map(([id, type, pos, props, extra]) => ({ id, type, pos, ...(props ? { props } : {}), ...(extra || {}) }));
  bp.links = links.map(([a, b]) => ({ from: ref(a), to: ref(b) }));
  return bp;
}

/** Noise → Color Ramp → Output. */
export function noiseExample(): Blueprint {
  return build(
    [
      ['n1', 'in.texcoord', [40, 80]],
      ['n2', 'tex.noise', [300, 40], { Scale: 6, Detail: 4, Roughness: 0.55 }],
      ['n3', 'col.ramp', [620, 60], { stops: '0.25:#1b2a49, 0.55:#d96c2b, 0.9:#fff1c9' }],
      ['n4', 'out.material', [920, 100]],
    ],
    [
      ['n1.UV', 'n2.Vector'],
      ['n2.Fac', 'n3.Fac'],
      ['n3.Color', 'n4.Color'],
    ],
  );
}

/**
 * Fire flow: two noises, each with its own tiling and scroll speed (uv * tiling + speed * time),
 * multiplied by an intensity and saturated into the opacity. A colour ramp on the same value
 * gives the preview something to show as emission.
 */
export function fireFlowExample(): Blueprint {
  const branch = (k: number, y: number, tiling: Vec2, speed: Vec2, noiseScale: number): NodeSpec[] => [
    [`tile${k}`, 'cv.combxyz', [40, y], { X: tiling[0], Y: tiling[1] }, { title: `Noise Tiling ${k}`, color: GREEN }],
    [`speed${k}`, 'cv.combxyz', [40, y + 150], { X: speed[0], Y: speed[1] }, { title: `Noise Scroll Speed ${k}`, color: GREEN }],
    [`move${k}`, 'cv.vmath', [330, y + 150], { op: 'scale' }, { title: `Scroll ${k} (speed × time)` }],
    [`map${k}`, 'vec.mapping', [600, y], undefined, { title: `Panner ${k}` }],
    [`noise${k}`, 'tex.noise', [880, y], { Scale: noiseScale, Detail: 4, Roughness: 0.5 }, { title: `Noise ${k}` }],
  ];
  const wires = (k: number): LinkSpec[] => [
    ['uv.UV', `map${k}.Vector`],
    [`tile${k}.Vector`, `map${k}.Scale`],
    [`speed${k}.Vector`, `move${k}.A`],
    ['time.Time', `move${k}.B`],
    [`move${k}.Vector`, `map${k}.Location`],
    [`map${k}.Vector`, `noise${k}.Vector`],
  ];
  return build(
    [
      ['uv', 'in.texcoord', [40, -150], undefined, { title: 'Texture Coordinates' }],
      ['time', 'in.time', [330, -150]],
      ...branch(1, 40, [0.7, 0.8], [0.5, 0.1], 8),
      ...branch(2, 400, [0.5, 1], [0.3, -0.1], 8),
      ['mul', 'cv.math', [1180, 180], { op: 'multiply' }, { title: 'Multiply' }],
      ['intensity', 'in.value', [1180, 420], { value: 1 }, { title: 'Intensity', color: GREEN }],
      ['mul2', 'cv.math', [1440, 240], { op: 'multiply' }, { title: 'Multiply × Intensity' }],
      ['sat', 'cv.saturate', [1700, 240]],
      ['ramp', 'col.ramp', [1700, 40], { stops: '0:#1a0500, 0.15:#b32400, 0.35:#ff7a1a, 0.6:#ffe9a8' }, { title: 'Fire colour' }],
      ['out', 'out.material', [2000, 140], undefined, { title: 'VFX_FireFlow' }],
    ],
    [
      ...wires(1),
      ...wires(2),
      ['noise1.Fac', 'mul.A'],
      ['noise2.Fac', 'mul.B'],
      ['mul.Value', 'mul2.A'],
      ['intensity.Value', 'mul2.B'],
      ['mul2.Value', 'sat.Value'],
      ['sat.Value', 'ramp.Fac'],
      ['ramp.Color', 'out.Color'],
      ['sat.Value', 'out.Alpha'],
    ],
  );
}

/**
 * Fire flow, final version: vertex waves, two scrolling noises (Base), a scrolling-noise edge mask
 * (Border), colour × mask × vertex colour into the colour output, and a 6-input product,
 * saturated, into the alpha. Wired from a screenshot of the Amplify graph; the groups are
 * comment boxes, so they move their nodes along.
 */
export function fireFlowFinalExample({ textures = false }: { textures?: boolean } = {}): Blueprint {
  const F = textures ? 'R' : 'Fac'; // the noise value: R channel of the image, or the procedural Fac
  const nodes: NodeSpec[] = [];
  const links: LinkSpec[] = [];
  const N = (id: string, type: string, pos: Vec2, props?: Record<string, unknown>, extra?: Partial<NodeInstance>) =>
    void nodes.push([id, type, pos, props, extra]);
  const L = (a: string, b: string) => void links.push([a, b]);

  /* ----- Waves: sin(wave * size + time * speed) * wave * amount → vertex offset */
  N('uvW', 'in.texcoord', [40, 60], undefined, { title: 'Texture Coordinates' });
  if (textures) N('waveMap', 'tex.image', [330, 40], { texture: 'BWGradient', space: 'data' }, { title: 'WaveMap' });
  else N('waveMap', 'tex.gradient', [330, 40], { kind: 'vertical' }, { title: 'WaveMap' });
  N('waveSize', 'in.value', [40, 300], { value: 4 }, { title: 'WaveSize', color: GREEN });
  N('mulA', 'cv.math', [640, 40], { op: 'multiply' }, { title: 'Multiply' });
  N('waveSpeed', 'in.value', [40, 470], { value: 2 }, { title: 'WaveSpeed', color: GREEN });
  N('time', 'in.time', [330, 470]);
  N('timeS', 'cv.math', [640, 470], { op: 'multiply' }, { title: 'Time × WaveSpeed' });
  N('addW', 'cv.math', [920, 230], { op: 'add' }, { title: 'Add' });
  N('sinW', 'cv.math', [1180, 230], { op: 'sine' }, { title: 'Sin' });
  N('waveAmount', 'in.value', [1180, 480], { value: 0 }, { title: 'WaveAmount', color: GREEN });
  N('mulW', 'cv.multiply', [1440, 300], { dataType: 'float', count: 3 }, { title: 'Multiply' });
  N('appendW', 'cv.combxyz', [1700, 300], undefined, { title: 'Append' });
  L('uvW.UV', 'waveMap.Vector');
  L(`waveMap.${F}`, 'mulA.A');
  L('waveSize.Value', 'mulA.B');
  L('time.Time', 'timeS.A');
  L('waveSpeed.Value', 'timeS.B');
  L('mulA.Value', 'addW.A');
  L('timeS.Value', 'addW.B');
  L('addW.Value', 'sinW.A');
  L('sinW.Value', 'mulW.A');
  L(`waveMap.${F}`, 'mulW.B');
  L('waveAmount.Value', 'mulW.C');
  L('mulW.Result', 'appendW.X');

  /* ----- particle stream (W, T of the vertex UV) → added to every tiling */
  N('vtx', 'in.vertexuv', [20, 1100], undefined, { title: 'Vertex TexCoord' });
  N('vtxApp', 'cv.combxyz', [20, 1370], undefined, { title: 'Append' });
  L('vtx.W', 'vtxApp.X');
  L('vtx.T', 'vtxApp.Y');

  /** tiling (+ stream) → scale, speed × time → location, of a Mapping that feeds a noise. */
  const branch = (
    id: string,
    uv: string,
    x0: number,
    y0: number,
    names: [string, string, string, string],
    tile: Vec2,
    speed: Vec2,
    scale: number,
    detail: number,
  ): void => {
    N(`${id}tile`, 'cv.combxyz', [x0, y0], { X: tile[0], Y: tile[1] }, { title: names[0], color: GREEN });
    N(`${id}add`, 'cv.vmath', [x0 + 260, y0 + 10], { op: 'add' }, { title: 'Add' });
    N(`${id}speed`, 'cv.combxyz', [x0, y0 + 190], { X: speed[0], Y: speed[1] }, { title: names[1], color: GREEN });
    N(`${id}move`, 'cv.vmath', [x0 + 260, y0 + 190], { op: 'scale' }, { title: 'Scroll (speed × time)' });
    N(`${id}map`, 'vec.mapping', [x0 + 540, y0 + 80], undefined, { title: names[2] });
    if (textures) N(`${id}noise`, 'tex.image', [x0 + 800, y0], { texture: 'FbmNoiseBright', space: 'data' }, { title: names[3] });
    else N(`${id}noise`, 'tex.noise', [x0 + 800, y0], { Scale: scale, Detail: detail, Roughness: 0.5 }, { title: names[3] });
    L(`${id}tile.Vector`, `${id}add.A`);
    L('vtxApp.Vector', `${id}add.B`);
    L(`${id}add.Vector`, `${id}map.Scale`);
    L(`${uv}.UV`, `${id}map.Vector`);
    L(`${id}speed.Vector`, `${id}move.A`);
    L('time.Time', `${id}move.B`);
    L(`${id}move.Vector`, `${id}map.Location`);
    L(`${id}map.Vector`, `${id}noise.Vector`);
  };

  /* ----- Base */
  N('uvBase', 'in.texcoord', [20, 870], undefined, { title: 'Texture Coordinates' });
  branch('b1', 'uvBase', 340, 860, ['Noise Tiling 1', 'Noise Scroll Speed 1', 'Panner 1', 'Noise 1'], [0.7, 0.8], [0.5, 0.1], 8, 4);
  branch('b2', 'uvBase', 340, 1230, ['Noise Tiling 2', 'Noise Scroll Speed 2', 'Panner 2', 'Noise 2'], [0.5, 1], [0.3, -0.1], 8, 4);
  N('intensity', 'in.value', [340, 1620], { value: textures ? 1 : 3 }, { title: 'Intensity', color: GREEN });

  /* ----- Border: (noise × noise + gradient) × intensity → smoothstep(threshold − smoothness, threshold) */
  N('uvBorder', 'in.texcoord', [20, 1900], undefined, { title: 'Texture Coordinates' });
  branch('r1', 'uvBorder', 340, 1900, ['Border Tiling 1', 'Border Scroll Speed 1', 'Border Panner 1', 'Border Noise 1'], [0.7, 1.4], [0.5, 0], 8, 3);
  branch('r2', 'uvBorder', 340, 2270, ['Border Tiling 2', 'Border Scroll Speed 2', 'Border Panner 2', 'Border Noise 2'], [1, 1.8], [0.7, 0], 8, 3);
  N('texB', 'in.texcoord', [1500, 1900], undefined, { title: 'Texture Coordinates' });
  N('borderH', 'cv.switch', [1760, 1900], { on: false }, { title: 'BorderHorizontal', color: GREEN });
  N('mulN', 'cv.math', [1500, 2150], { op: 'multiply' }, { title: 'Multiply' });
  N('addB', 'cv.math', [1760, 2150], { op: 'add' }, { title: 'Add' });
  N('borderIntensity', 'in.value', [1760, 2400], { value: 5 }, { title: 'Border Intensity', color: GREEN });
  N('m3', 'cv.multiply', [2020, 2200], { dataType: 'float', count: 2 }, { title: 'Multiply' });
  N('borderThreshold', 'in.value', [1500, 2520], { value: 2 }, { title: 'Border Threshold', color: GREEN });
  N('borderSmooth', 'in.value', [1500, 2700], { value: 1 }, { title: 'Border Smoothness', color: GREEN });
  N('sub', 'cv.math', [1760, 2620], { op: 'subtract' }, { title: 'Subtract' });
  N('ss', 'cv.smoothstep', [2280, 2350], undefined, { title: 'Smoothstep' });
  L('texB.V', 'borderH.In0');
  L('texB.U', 'borderH.In1');
  L(`r1noise.${F}`, 'mulN.A');
  L(`r2noise.${F}`, 'mulN.B');
  L('mulN.Value', 'addB.A');
  L('borderH.Result', 'addB.B');
  L('addB.Value', 'm3.A');
  L('borderIntensity.Value', 'm3.B');
  L('borderThreshold.Value', 'sub.A');
  L('borderSmooth.Value', 'sub.B');
  L('m3.Result', 'ss.Value');
  L('sub.Value', 'ss.Min');
  L('borderThreshold.Value', 'ss.Max');

  /* ----- Output */
  N('color', 'in.rgb', [2900, 40], { color: '#ffffff', alpha: 1 }, { title: 'Color', color: GREEN });
  N('mask', 'tex.image', [2900, 320], { texture: '', space: 'srgb' }, { title: 'Mask' }); // no texture assigned = white
  N('vcol', 'in.vertexcolor', [2900, 600], undefined, { title: 'Vertex Color' });
  N('mulEm', 'cv.multiply', [3220, 260], { dataType: 'color', count: 3 }, { title: 'Multiply' });
  N('mulOp', 'cv.multiply', [2900, 1000], { dataType: 'float', count: 6 }, { title: 'Multiply' });
  N('sat', 'cv.saturate', [3220, 1000], undefined, { title: 'Saturate' });
  N('out', 'out.material', [3560, 600], undefined, { title: 'VFX_FireFlow' });
  L('color.Color', 'mulEm.A');
  L('mask.Color', 'mulEm.B');
  L('vcol.Color', 'mulEm.C');
  L('mulEm.Result', 'out.Color');
  L(`b1noise.${F}`, 'mulOp.A');
  L(`b2noise.${F}`, 'mulOp.B');
  L('intensity.Value', 'mulOp.C');
  L('mask.Alpha', 'mulOp.D');
  L('ss.Result', 'mulOp.E');
  L('vcol.Alpha', 'mulOp.F');
  L('mulOp.Result', 'sat.Value');
  L('sat.Value', 'out.Alpha');
  L('appendW.Vector', 'out.Offset');

  const bp = build(nodes, links);
  bp.comments = [
    { id: 'g1', text: 'Waves', pos: [0, -60], size: [2000, 780], color: 'rgba(130, 90, 150, 0.22)' },
    { id: 'g2', text: 'Base', pos: [300, 800], size: [1180, 900], color: 'rgba(80, 115, 150, 0.22)' },
    { id: 'g3', text: 'Border', pos: [300, 1840], size: [2300, 1000], color: 'rgba(70, 130, 100, 0.22)' },
  ];
  bp.editor = { pan: [30, 40], zoom: 0.3 };
  return bp;
}

/** Normal-mapped relief: an image of the library → Normal Map → the output normal (turn the light on). */
export function normalMapExample() {
  const bp = build(
    [
      ['uv', 'in.texcoord', [40, 80]],
      ['map', 'vec.mapping', [300, 60], { Scale: '3, 3, 1' }],
      ['img', 'tex.image', [580, 40], { texture: 'FbmNormal', space: 'data' }, { title: 'Normal image' }],
      ['nm', 'vec.normalmap', [860, 60], { Strength: 1.6 }],
      ['out', 'out.material', [1140, 80], { Color: '#c8783c' }],
    ],
    [
      ['uv.UV', 'map.Vector'],
      ['map.Vector', 'img.Vector'],
      ['img.Color', 'nm.Color'],
      ['nm.Normal', 'out.Normal'],
    ],
  );
  bp.editor = { pan: [30, 40], zoom: 0.6 };
  return bp;
}

/** Relief from a procedural height: Noise → Bump → the output normal. */
export function bumpExample() {
  const bp = build(
    [
      ['uv', 'in.texcoord', [40, 80]],
      ['noise', 'tex.noise', [300, 40], { Scale: 7, Detail: 4, Roughness: 0.55 }],
      ['bump', 'vec.bump', [600, 60], { Strength: 0.25 }],
      ['ramp', 'col.ramp', [600, 300], { stops: '0:#3b2a1d, 0.6:#a86a3c, 1:#e9c58f' }],
      ['out', 'out.material', [900, 120]],
    ],
    [
      ['uv.UV', 'noise.Vector'],
      ['noise.Fac', 'bump.Height'],
      ['noise.Fac', 'ramp.Fac'],
      ['bump.Normal', 'out.Normal'],
      ['ramp.Color', 'out.Color'],
    ],
  );
  bp.editor = { pan: [30, 40], zoom: 0.6 };
  return bp;
}

/** Custom GLSL: animated rings. The node's code, inputs and outputs are editable in its settings. */
export function customExample() {
  const bp = build(
    [
      ['uv', 'in.texcoord', [40, 80]],
      ['time', 'in.time', [40, 300]],
      ['cg', 'cv.custom', [330, 60], undefined, { title: 'Rings' }],
      ['out', 'out.material', [720, 120]],
    ],
    [
      ['uv.UV', 'cg.p'],
      ['time.Time', 'cg.t'],
      ['cg.c', 'out.Color'],
      ['cg.v', 'out.Alpha'],
    ],
  );
  bp.editor = { pan: [30, 40], zoom: 0.7 };
  return bp;
}

/**
 * "Growing Tendrils" (ISF generator): a ray-traced room with tendrils growing from the floor, viewed
 * full-screen. Camera Ray + Light Direction feed the Tendril Room; a frame line and a soft tone curve
 * finish it, as in the original. Colours are display values (preview: plane, unlit, no sRGB).
 */
export function tendrilsExample(): Blueprint {
  const bp = build(
    [
      ['uv', 'in.texcoord', [40, 120]],
      ['time', 'in.time', [40, 380]],
      ['speed', 'cv.math', [300, 380], { op: 'multiply', B: 0.6 }, { title: 'TIME × speed' }],
      ['cam', 'vec.cameraray', [300, 60], { Focal: 2, VanishX: 0.5, VanishY: 0.5 }],
      ['light', 'vec.lightdir', [300, 240], { Azimuth: -0.35, Elevation: 0.55 }],
      [
        'room',
        'fx.tendrils',
        [600, 60],
        {
          WallColor: '0.80, 0.81, 0.84',
          ShadowColor: '0.10, 0.10, 0.12',
          ColorA: '0.65, 0.95, 0.75',
          ColorB: '0.95, 0.55, 0.85',
        },
      ],
      ['border', 'fx.border', [900, 60], { Width: 0.02, LineColor: '1, 1, 1', Brightness: 1 }],
      ['tone', 'col.tonemap', [1180, 60], { curve: 'soft', Strength: 0.12 }],
      ['out', 'out.material', [1440, 80]],
    ],
    [
      ['uv.UV', 'cam.Vector'],
      ['time.Time', 'speed.A'],
      ['cam.Origin', 'room.Origin'],
      ['cam.Direction', 'room.Direction'],
      ['light.Direction', 'room.Light'],
      ['speed.Value', 'room.Time'],
      ['room.Color', 'border.Color'],
      ['uv.UV', 'border.Vector'],
      ['border.Color', 'tone.Color'],
      ['tone.Color', 'out.Color'],
    ],
  );
  bp.name = 'Growing Tendrils';
  return bp;
}

/**
 * Rain on glass: procedural drops refract a sharp night city; between them the city is blurred.
 * The backgrounds are the generated library images RainCity / RainCityBlur.
 */
export function rainGlassExample(): Blueprint {
  const bp = build(
    [
      ['uv', 'in.texcoord', [40, 80]],
      ['time', 'in.time', [40, 300]],
      ['rain', 'fx.rain', [300, 160], { flow: 'down', Amount: 1, Size: 1, Refraction: 0.3 }],
      ['refr', 'cv.vmath', [580, 40], { op: 'add' }, { title: 'UV + refraction' }],
      ['sharp', 'tex.image', [840, 20], { texture: 'RainCity', space: 'data' }, { title: 'City (through the drops)' }],
      ['blur', 'tex.image', [840, 260], { texture: 'RainCityBlur', space: 'data' }, { title: 'City (blurred)' }],
      ['mix', 'col.mix', [1120, 140], { blend: 'mix' }, { title: 'Drops over the blur' }],
      ['out', 'out.material', [1380, 160]],
    ],
    [
      ['uv.UV', 'rain.Vector'],
      ['time.Time', 'rain.Time'],
      ['uv.UV', 'refr.A'],
      ['rain.Offset', 'refr.B'],
      ['refr.Vector', 'sharp.Vector'],
      ['uv.UV', 'blur.Vector'],
      ['rain.Mask', 'mix.Fac'],
      ['blur.Color', 'mix.A'],
      ['sharp.Color', 'mix.B'],
      ['mix.Result', 'out.Color'],
    ],
  );
  bp.name = 'Rain on Glass';
  return bp;
}

/**
 * Rain on an umbrella: drops run outward from the centre of the dome; the city lights behind the fabric
 * slowly scroll (walking), and the ribs, panels and hub are drawn on top.
 */
export function rainUmbrellaExample(): Blueprint {
  const bp = build(
    [
      ['uv', 'in.texcoord', [40, 80]],
      ['time', 'in.time', [40, 340]],
      ['walkx', 'cv.math', [300, 340], { op: 'multiply', B: 0.03 }, { title: 'Walk speed' }],
      ['walkv', 'cv.combxyz', [540, 340], undefined, { title: 'Walk offset' }],
      ['walk', 'cv.vmath', [780, 300], { op: 'add' }, { title: 'UV + walk' }],
      ['rain', 'fx.rain', [300, 80], { flow: 'radial', Amount: 1, Size: 0.8, Refraction: 0.2 }],
      ['refr', 'cv.vmath', [1020, 40], { op: 'add' }, { title: 'Walk + refraction' }],
      ['sharp', 'tex.image', [1260, 20], { texture: 'RainSky', space: 'data' }, { title: 'Lights (through the drops)' }],
      ['blur', 'tex.image', [1260, 280], { texture: 'RainSkyBlur', space: 'data' }, { title: 'Lights (blurred)' }],
      ['mix', 'col.mix', [1520, 140], { blend: 'mix' }],
      ['ribs', 'fx.umbrella', [1760, 140], { ribs: 8 }],
      ['out', 'out.material', [2000, 160]],
    ],
    [
      ['time.Time', 'walkx.A'],
      ['walkx.Value', 'walkv.X'],
      ['uv.UV', 'walk.A'],
      ['walkv.Vector', 'walk.B'],
      ['uv.UV', 'rain.Vector'],
      ['time.Time', 'rain.Time'],
      ['walk.Vector', 'refr.A'],
      ['rain.Offset', 'refr.B'],
      ['refr.Vector', 'sharp.Vector'],
      ['walk.Vector', 'blur.Vector'],
      ['rain.Mask', 'mix.Fac'],
      ['blur.Color', 'mix.A'],
      ['sharp.Color', 'mix.B'],
      ['mix.Result', 'ribs.Color'],
      ['uv.UV', 'ribs.Vector'],
      ['ribs.Color', 'out.Color'],
    ],
  );
  bp.name = 'Rain on Umbrella';
  return bp;
}

/**
 * PS1 look (psx_retroshader "vertexlit"): the Material Output snaps vertices to a 160 × 120 grid and maps
 * textures affinely; the texture is point-sampled; lighting and fog are computed per vertex (Gouraud) through
 * Per Vertex nodes; colours are posterized. Best on the cube with the low-res preview.
 */
export function psxExample({ palette = false }: { palette?: boolean } = {}): Blueprint {
  const nodes: NodeSpec[] = [
    ['uv', 'in.texcoord', [40, 40]],
    ['tex', 'tex.image', [280, 20], { texture: palette ? 'PsxBricks' : 'PsxChecker', filter: 'closest' }, { title: 'Texture (point-sampled)' }],
    ['light', 'col.light', [40, 300], { Direction: '0.5, 0.8, 0.6', LightColor: '0.9, 0.85, 0.8', Ambient: '0.25, 0.25, 0.3' }],
    ['gouraud', 'cv.pervertex', [280, 300], { dataType: 'vector' }, { title: 'Gouraud (per vertex)' }],
    ['lit', 'cv.vmath', [520, 120], { op: 'multiply' }, { title: 'Texture × light' }],
    ['cam', 'in.camera', [40, 520]],
    ['dist', 'cv.pervertex', [280, 520], { dataType: 'float' }, { title: 'Distance (per vertex)' }],
    ['fog', 'col.fog', [760, 160], { FogColor: '0.12, 0.1, 0.16', Start: 2.4, End: 4.2 }],
    ['post', 'col.posterize', [1000, 160], { Levels: palette ? 8 : 32 }, { title: 'Color precision' }],
    ['out', 'out.material', palette ? [1720, 180] : [1240, 180], { snapX: 160, snapY: 120, affine: 1 }],
  ];
  const links: LinkSpec[] = [
    ['uv.UV', 'tex.Vector'],
    ['light.Color', 'gouraud.Value'],
    ['tex.Color', 'lit.A'],
    ['gouraud.Value', 'lit.B'],
    ['cam.Distance', 'dist.Value'],
    ['lit.Vector', 'fog.Color'],
    ['dist.Value', 'fog.Distance'],
    ['fog.Color', 'post.Color'],
  ];
  if (palette) {
    // cPrecision with "use palette": the average of the posterized colour picks a column of the palette
    nodes.push(
      ['pick', 'cv.combxyz', [1240, 160], undefined, { title: 'Palette coordinate (average, V)' }],
      ['pal', 'tex.image', [1480, 160], { texture: 'PsxPalette', filter: 'closest' }, { title: 'Palette' }],
    );
    links.push(['post.Color', 'pick.X'], ['uv.V', 'pick.Y'], ['pick.Vector', 'pal.Vector'], ['pal.Color', 'out.Color']);
  } else {
    links.push(['post.Color', 'out.Color']);
  }
  const bp = build(nodes, links);
  bp.name = palette ? 'PSX Palette' : 'PSX Vertex Lit';
  return bp;
}

/**
 * Godot "canvas_item" fire: two flame layers (outside = R, inside = G of FireShape) sampled through UVs that
 * a scrolling noise + normal map distort; a mask keeps the base still; colours are vertical gradients; time is
 * stepped to 12 fps. Godot's UV.y points down and ours up, so the scroll is negated and the gradients use 1 − V.
 */
export function godotFireExample(): Blueprint {
  const nodes: NodeSpec[] = [
    ['uv', 'in.texcoord', [40, 760]],
    ['time', 'in.time', [40, 1000], { fps: 12 }, { title: 'TIME (12 fps)' }],
    ['mask', 'tex.image', [40, 1200], { texture: 'FireMask', space: 'data' }, { title: 'mask_tex' }],
    ['maskF', 'cv.math', [300, 1200], { op: 'multiply', B: 0.6 }, { title: 'mask_force' }],
  ];
  const links: LinkSpec[] = [
    ['uv.UV', 'mask.Vector'],
    ['mask.R', 'maskF.A'],
  ];
  // one flame layer: scroll → noise → normal map → distorted UV → (mask) → shape channel
  const layer = (k: 'out' | 'in', y: number, o: { phase: number; noise: number; normal: number; distortion: number }) => {
    const id = (n: string) => `${k}_${n}`;
    const scrollTime: NodeSpec[] =
      o.phase !== 0
        ? [
            [id('phase'), 'cv.math', [300, y + 180], { op: 'add', B: o.phase }, { title: 'TIME + 0.5' }],
            [id('t'), 'cv.math', [520, y + 180], { op: 'multiply', B: -0.5 }, { title: '× −speed (y up)' }],
          ]
        : [[id('t'), 'cv.math', [520, y + 180], { op: 'multiply', B: -0.5 }, { title: 'TIME × −speed (y up)' }]];
    nodes.push(
      ...scrollTime,
      [id('scrollv'), 'cv.combxyz', [740, y + 180], undefined, { title: 'Scroll (0, t)' }],
      [id('uv'), 'vec.mapping', [960, y], undefined, { title: `uv_${k}` }],
      [id('nuv'), 'vec.mapping', [1180, y], { Scale: o.noise }, { title: `× noise_scl_${k}` }],
      [id('noise'), 'tex.image', [1400, y], { texture: 'FireNoise', space: 'data' }, { title: 'noise_tex' }],
      [id('noi'), 'vec.mapping', [1620, y], { Scale: 2, Location: -1 }, { title: `noi_${k} = rg · 2 − 1` }],
      [id('nmuv'), 'vec.mapping', [1840, y], { Scale: o.normal }, { title: `× normal_scl_${k} + noi` }],
      [id('normal'), 'tex.image', [2060, y], { texture: 'FbmNormal', space: 'data' }, { title: 'normal_tex' }],
      [id('nrm'), 'vec.mapping', [2280, y], { Scale: 2, Location: -1 }, { title: `nrm_${k} = rgb · 2 − 1` }],
      [id('dist'), 'vec.mapping', [2500, y], { Scale: o.distortion }, { title: `UV + nrm · distortion_scl_${k}` }],
      [id('final'), 'col.mix', [2720, y], { dataType: 'vector' }, { title: `final_uv_${k} (mask)` }],
      [id('shape'), 'tex.image', [2940, y], { texture: 'FireShape', space: 'data' }, { title: `draw_tex.${k === 'out' ? 'r' : 'g'}` }],
    );
    links.push(
      [o.phase !== 0 ? 'time.Time' : 'time.Time', o.phase !== 0 ? `${id('phase')}.A` : `${id('t')}.A`],
      ...(o.phase !== 0 ? ([[`${id('phase')}.Value`, `${id('t')}.A`]] as LinkSpec[]) : []),
      [`${id('t')}.Value`, `${id('scrollv')}.Y`],
      ['uv.UV', `${id('uv')}.Vector`],
      [`${id('scrollv')}.Vector`, `${id('uv')}.Location`],
      [`${id('uv')}.Vector`, `${id('nuv')}.Vector`],
      [`${id('nuv')}.Vector`, `${id('noise')}.Vector`],
      [`${id('noise')}.Color`, `${id('noi')}.Vector`],
      [`${id('uv')}.Vector`, `${id('nmuv')}.Vector`],
      [`${id('noi')}.Vector`, `${id('nmuv')}.Location`],
      [`${id('nmuv')}.Vector`, `${id('normal')}.Vector`],
      [`${id('normal')}.Color`, `${id('nrm')}.Vector`],
      [`${id('nrm')}.Vector`, `${id('dist')}.Vector`],
      ['uv.UV', `${id('dist')}.Location`],
      ['maskF.Value', `${id('final')}.Fac`],
      [`${id('dist')}.Vector`, `${id('final')}.A`],
      ['uv.UV', `${id('final')}.B`],
      [`${id('final')}.Result`, `${id('shape')}.Vector`],
    );
  };
  layer('out', 40, { phase: 0, noise: 0.4, normal: 1.5, distortion: 0.1 });
  layer('in', 440, { phase: 0.5, noise: 0.2, normal: 2.0, distortion: 0.08 });
  nodes.push(
    ['grad', 'cv.math', [3160, 760], { op: 'subtract', A: 1 }, { title: 'Godot UV.y = 1 − V' }],
    ['colOut', 'col.mix', [3380, 100], { A: '#ff0000', B: '#ff4000' }, { title: 'color_out_a → b' }],
    ['outside', 'cv.vmath', [3600, 100], { op: 'scale' }, { title: 'outside · colour' }],
    ['colIn', 'col.mix', [3600, 500], { A: '#ffff00', B: '#ffff80' }, { title: 'color_in_a → b' }],
    ['color', 'col.mix', [3840, 260], undefined, { title: 'mix by inside' }],
    ['alpha', 'col.mix', [3840, 560], { dataType: 'float', B: 1 }, { title: 'alpha' }],
    ['out', 'out.material', [4080, 300]],
  );
  links.push(
    ['uv.V', 'grad.B'],
    ['grad.Value', 'colOut.Fac'],
    ['colOut.Result', 'outside.A'],
    ['out_shape.R', 'outside.B'],
    ['grad.Value', 'colIn.Fac'],
    ['out_shape.R', 'alpha.A'],
    ['in_shape.G', 'alpha.Fac'],
    ['outside.Vector', 'color.A'],
    ['colIn.Result', 'color.B'],
    ['in_shape.G', 'color.Fac'],
    ['color.Result', 'out.Color'],
    ['alpha.Result', 'out.Alpha'],
  );
  const bp = build(nodes, links);
  bp.comments = [
    { id: 'c_out', text: 'Outside flame (draw_tex.r)', pos: [280, -20], size: [2900, 380], color: 'rgba(200, 80, 40, 0.18)' },
    { id: 'c_in', text: 'Inside flame (draw_tex.g)', pos: [280, 380], size: [2900, 380], color: 'rgba(220, 180, 40, 0.18)' },
    { id: 'c_col', text: 'Colour', pos: [3140, 40], size: [1180, 760], color: 'rgba(120, 120, 120, 0.15)' },
  ];
  bp.name = 'Godot Fire';
  return bp;
}

/**
 * Campfire at night, after two photos: a tall fire with sparks and a haze of smoke (Fire Strength 1), and a low
 * bed of flames over the logs while it catches or dies down (≈ 0.3). `cycle` drives the strength slowly from embers
 * to full fire and back. Everything is lit by one firelight colour × the flame's flicker.
 */
export function campfireExample({ cycle = false }: { cycle?: boolean } = {}): Blueprint {
  const nodes: NodeSpec[] = [
    ['uv', 'in.texcoord', [40, 300]],
    ['time', 'in.time', [40, 520]],
    ['flame', 'fx.flame', [600, 40], { Origin: '0.5, 0.3, 0', Height: 0.48, Width: 0.17, Turbulence: 1, Speed: 1 }],
    [
      'heat',
      'col.ramp',
      [880, 40],
      { stops: '0:#000000, 0.08:#000000, 0.2:#8a1500, 0.38:#ff5000, 0.58:#ffa020, 0.8:#ffe080, 1:#fffbe8' },
      { title: 'Heat → colour' },
    ],
    ['ground', 'fx.campground', [600, 420], { Origin: '0.5, 0.3, 0', Horizon: 0.5, Radius: 0.36, logs: 8 }],
    ['sparks', 'fx.sparks', [600, 760], { Origin: '0.5, 0.38, 0', Speed: 0.35, Spread: 0.12, Height: 0.62 }],
    ['smokeAmt', 'cv.math', [340, 980], { op: 'multiply', B: 0.7 }, { title: 'Smoke density' }],
    ['smoke', 'fx.smoke', [600, 1040], { Origin: '0.52, 0.42, 0', Drift: 0.35, Height: 0.62, Width: 0.12 }],
    ['firelight', 'in.rgb', [880, 300], { color: '#ff8a40' }, { title: 'Firelight' }],
    ['lightAmt', 'cv.math', [1120, 420], { op: 'multiply' }, { title: 'Light × flicker' }],
    ['lightPow', 'cv.math', [1340, 420], { op: 'multiply' }, { title: '× strength' }],
    ['lightLvl', 'cv.math', [1340, 560], { op: 'multiply', B: 0.55 }, { title: 'Light level' }],
    ['groundLit', 'cv.vmath', [1560, 340], { op: 'scale' }, { title: 'Lit ground' }],
    ['sky', 'col.mix', [1780, 300], { A: '0.004, 0.004, 0.008' }, { title: 'Night / ground' }],
    ['logLit', 'cv.vmath', [1780, 520], { op: 'scale', B: 0.35 }, { title: 'Logs lit by the fire' }],
    ['logs', 'col.mix', [2000, 300], undefined, { title: 'Logs' }],
    ['embers', 'col.mix', [2220, 300], { blend: 'add', B: '3.0, 0.7, 0.12' }, { title: '+ embers' }],
    ['smokeCol', 'col.mix', [1780, 700], { A: '0.06, 0.06, 0.07', B: '0.6, 0.32, 0.16' }, { title: 'Smoke lit by the fire' }],
    ['smokeMix', 'col.mix', [2440, 300], undefined, { title: 'Smoke over' }],
    ['haze', 'col.mix', [2660, 300], { blend: 'add', B: '0.3, 0.1, 0.025' }, { title: '+ haze' }],
    ['fireHdr', 'cv.vmath', [1120, 40], { op: 'scale', B: 2.6 }, { title: 'Flame brightness' }],
    ['logShade', 'cv.math', [2660, 40], { op: 'multiply', B: 0.55 }, { title: 'Logs in front' }],
    ['fireOcc', 'col.mix', [2880, 40], { B: '0, 0, 0' }, { title: 'Flames behind logs' }],
    ['fire', 'col.mix', [2880, 300], { blend: 'add', Fac: 1 }, { title: '+ flames' }],
    ['spark', 'col.mix', [3100, 300], { blend: 'add', B: '3.0, 1.1, 0.25' }, { title: '+ sparks' }],
    ['tone', 'col.tonemap', [3320, 300], { curve: 'aces' }],
    ['out', 'out.material', [3540, 320]],
  ];
  const links: LinkSpec[] = [
    ['uv.UV', 'flame.Vector'],
    ['time.Time', 'flame.Time'],
    ['flame.Heat', 'heat.Fac'],
    ['heat.Color', 'fireHdr.A'],
    ['uv.UV', 'ground.Vector'],
    ['time.Time', 'ground.Time'],
    ['uv.UV', 'sparks.Vector'],
    ['time.Time', 'sparks.Time'],
    ['uv.UV', 'smoke.Vector'],
    ['time.Time', 'smoke.Time'],
    ['smokeAmt.Value', 'smoke.Density'],
    ['ground.Light', 'lightAmt.A'],
    ['flame.Flicker', 'lightAmt.B'],
    ['lightAmt.Value', 'lightPow.A'],
    ['firelight.Color', 'groundLit.A'],
    ['lightPow.Value', 'lightLvl.A'],
    ['lightLvl.Value', 'groundLit.B'],
    ['ground.Ground', 'sky.Fac'],
    ['groundLit.Vector', 'sky.B'],
    ['sky.Result', 'logs.A'],
    ['groundLit.Vector', 'logLit.A'],
    ['logLit.Vector', 'logs.B'],
    ['ground.Logs', 'logs.Fac'],
    ['logs.Result', 'embers.A'],
    ['ground.Embers', 'embers.Fac'],
    ['flame.Glow', 'smokeCol.Fac'],
    ['embers.Result', 'smokeMix.A'],
    ['smokeCol.Result', 'smokeMix.B'],
    ['smoke.Density', 'smokeMix.Fac'],
    ['smokeMix.Result', 'haze.A'],
    ['flame.Glow', 'haze.Fac'],
    ['haze.Result', 'fire.A'],
    ['ground.Logs', 'logShade.A'],
    ['logShade.Value', 'fireOcc.Fac'],
    ['fireHdr.Vector', 'fireOcc.A'],
    ['fireOcc.Result', 'fire.B'],
    ['fire.Result', 'spark.A'],
    ['sparks.Sparks', 'spark.Fac'],
    ['spark.Result', 'tone.Color'],
    ['tone.Color', 'out.Color'],
  ];
  // Fire Strength: a constant, or a slow cycle embers → full fire → embers
  if (cycle) {
    nodes.push(
      ['cycT', 'cv.math', [40, 780], { op: 'multiply', B: 0.25 }, { title: 'Cycle speed' }],
      ['cycS', 'cv.math', [40, 940], { op: 'sine' }],
      ['power', 'cv.maprange', [300, 760], { FromMin: -1, FromMax: 1, ToMin: 0.12, ToMax: 1.05 }, { title: 'Fire strength' }],
    );
    links.push(['time.Time', 'cycT.A'], ['cycT.Value', 'cycS.A'], ['cycS.Value', 'power.Value']);
  } else {
    nodes.push(['power', 'in.value', [300, 760], { value: 1 }, { title: 'Fire strength' }]);
  }
  const P = cycle ? 'power.Result' : 'power.Value';
  links.push([P, 'flame.Intensity'], [P, 'ground.Intensity'], [P, 'sparks.Amount'], [P, 'smokeAmt.A'], [P, 'lightPow.B']);
  const bp = build(nodes, links);
  bp.name = cycle ? 'Campfire: catching and dying' : 'Campfire';
  return bp;
}

/**
 * A water drop splashing into a crown on a wet dark surface (after a photo): Camera Ray (horizon raised) and a light
 * from the upper right feed the Water Splash, then ACES. The cycle repeats every 2.6 s.
 */
export function splashExample(): Blueprint {
  const bp = build(
    [
      ['uv', 'in.texcoord', [40, 80]],
      ['time', 'in.time', [40, 420]],
      ['cam', 'vec.cameraray', [300, 40], { Focal: 2.6, VanishX: 0.5, VanishY: 0.68 }],
      ['light', 'vec.lightdir', [300, 260], { Azimuth: 0.45, Elevation: 0.62 }],
      ['splash', 'fx.splash', [600, 40], { Center: '0.5, 0.18, 1.1' }],
      ['tone', 'col.tonemap', [900, 80], { curve: 'aces' }],
      ['out', 'out.material', [1140, 100]],
    ],
    [
      ['uv.UV', 'cam.Vector'],
      ['cam.Origin', 'splash.Origin'],
      ['cam.Direction', 'splash.Direction'],
      ['light.Direction', 'splash.Light'],
      ['time.Time', 'splash.Time'],
      ['splash.Color', 'tone.Color'],
      ['tone.Color', 'out.Color'],
    ],
  );
  bp.name = 'Water Splash';
  return bp;
}

export const EXAMPLES: Record<string, () => Blueprint> = {
  custom: customExample,
  normal: normalMapExample,
  bump: bumpExample,
  final: fireFlowFinalExample,
  finalTex: () => fireFlowFinalExample({ textures: true }),
  fire: fireFlowExample,
  noise: noiseExample,
  tendrils: tendrilsExample,
  rainGlass: rainGlassExample,
  rainUmbrella: rainUmbrellaExample,
  psx: psxExample,
  psxPalette: () => psxExample({ palette: true }),
  godotFire: godotFireExample,
  campfire: campfireExample,
  campfireCycle: () => campfireExample({ cycle: true }),
  splash: splashExample,
};

/** Preview settings an example is meant to be seen with (full-screen 2D effects: plane, unlit, no sRGB). */
export const EXAMPLE_PREVIEW: Record<string, { mesh?: 'sphere' | 'cube' | 'plane'; lit?: boolean; srgb?: boolean; spin?: boolean; lowres?: boolean }> = {
  tendrils: { mesh: 'plane', lit: false, srgb: false },
  rainGlass: { mesh: 'plane', lit: false, srgb: false },
  rainUmbrella: { mesh: 'plane', lit: false, srgb: false },
  psx: { mesh: 'cube', lit: false, spin: true, lowres: true },
  psxPalette: { mesh: 'cube', lit: false, spin: true, lowres: true },
  godotFire: { mesh: 'plane', lit: false },
  campfire: { mesh: 'plane', lit: false },
  campfireCycle: { mesh: 'plane', lit: false },
  splash: { mesh: 'plane', lit: false },
};
