// Shader node set. Each definition is a regular blueprintsjs NodeDef (pins, settings, category)
// plus a `glsl(c)` handler used by compiler.js. A no-op `compile` keeps the editor's own
// JavaScript diagnostics quiet.
//
// Pin types: outputs carry the real type (`number` = float, `vec3` = vector, `color`), inputs are
// `any` so that a float can feed a vector input and the other way round (the compiler converts).
// Typing a value on an unconnected input: `0.5`, `1, 0.5, 0`, `#ff8800` (sRGB), or `uv`, `pos`, `normal`.
import { defineNode } from 'blueprintsjs';
import type { PinDef } from 'blueprintsjs';
import { parseLiteral, f, ident, PER_VERTEX, varyingName } from './compiler';
import { HELPERS } from './glsl-lib';
import { asPinType } from './types';
import type { DiagnosticParams, GlslContext, NodeWarningCode, ShaderNodeDef, ShaderPinType } from './types';

const inp = (id: string, label: string, def: unknown, extra?: Partial<PinDef>): PinDef => ({ id, type: 'any', label, default: def, ...extra });
const pin =
  (type: ShaderPinType) =>
  (id: string, label: string): PinDef => ({ id, type: asPinType(type), label });
const fo = pin('number');
const vo = pin('vec3');
const co = pin('color');
const opts = (table: Record<string, readonly [string, ...unknown[]]>) => Object.entries(table).map(([value, v]) => ({ value, label: v[0] }));
const def = (d: ShaderNodeDef): ShaderNodeDef => defineNode({ compile: () => ({ outputs: {} }), ...d }) as ShaderNodeDef;
const p = (x: string): string => `(${x})`;
/** A setting read as text (lookup keys of the operation tables). */
const key = (v: unknown): string => String(v ?? '');
const LETTERS = 'ABCDEFGH';
const letter = (i: number): string => LETTERS.charAt(i);

/* --------------------------------------------------------------- Custom GLSL pins */
const RESERVED = new Set<string>([
  'float',
  'int',
  'bool',
  'vec2',
  'vec3',
  'vec4',
  'mat3',
  'mat4',
  'in',
  'out',
  'inout',
  'void',
  'if',
  'else',
  'for',
  'while',
  'do',
  'return',
  'uniform',
  'const',
  'main',
  'true',
  'false',
  'discard',
  'break',
  'continue',
  'switch',
  'case',
  'default',
  'struct',
  'sampler2D',
  'highp',
  'mediump',
  'lowp',
  'precision',
  'layout',
  'flat',
  'smooth',
]);
type PinKind = 'float' | 'vec3' | 'color';
const PIN_KINDS: Record<PinKind, [ShaderPinType, 'float' | 'vec3']> = { float: ['number', 'float'], vec3: ['vec3', 'vec3'], color: ['color', 'vec3'] };
const CUSTOM_DEFAULTS = {
  inputs: 'p:vec3, t:float',
  outputs: 'v:float, c:color',
  code: 'float d = length(p.xy - vec2(0.5));\nv = 0.5 + 0.5 * sin(d * 40.0 - t * 4.0);\nc = vec3(v, v * 0.6, 1.0 - v);',
};

/** "a:float, b:vec3, c:color" → [{ id, kind, pinType, gl }] (at most 8; bad entries are reported and skipped). */
export interface CustomPin {
  id: string;
  kind: PinKind;
  pinType: ShaderPinType;
  gl: 'float' | 'vec3';
}

export function parsePins(text: unknown, report?: (code: NodeWarningCode, params: DiagnosticParams) => void): CustomPin[] {
  const out: CustomPin[] = [];
  const seen = new Set<string>();
  for (const part of String(text == null ? '' : text).split(',')) {
    const t = part.trim();
    if (!t) continue;
    const m = /^([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(float|vec3|color)$/.exec(t);
    const name = m?.[1];
    if (!m || !name || RESERVED.has(name) || /^(gl_|bp_|BP_)/.test(name) || name.includes('__') || seen.has(name)) {
      if (report) report('bad-pin', { pin: t });
      continue;
    }
    seen.add(name);
    const kind = m[2] as PinKind;
    out.push({ id: name, kind, pinType: PIN_KINDS[kind][0], gl: PIN_KINDS[kind][1] });
  }
  return out.slice(0, 8);
}

/** Names of the images in the texture library; main.js keeps this array in sync (the editor reads it as suggestions). */
export const IMAGE_OPTIONS: { value: string; label?: string }[] = [];

/* ------------------------------------------------------------------ Math */
type Op = (a: string, b: string) => string;
const MATH: Record<string, [string, 1 | 2, Op]> = {
  add: ['Add', 2, (a, b) => `${a} + ${b}`],
  subtract: ['Subtract', 2, (a, b) => `${a} - ${b}`],
  multiply: ['Multiply', 2, (a, b) => `${a} * ${b}`],
  divide: ['Divide', 2, (a, b) => `(${b} != 0.0 ? ${a} / ${b} : 0.0)`],
  power: ['Power', 2, (a, b) => `pow(max(${a}, 0.0), ${b})`],
  modulo: ['Modulo', 2, (a, b) => `(${b} != 0.0 ? mod(${a}, ${b}) : 0.0)`],
  minimum: ['Minimum', 2, (a, b) => `min(${a}, ${b})`],
  maximum: ['Maximum', 2, (a, b) => `max(${a}, ${b})`],
  less: ['Less Than', 2, (a, b) => `(${a} < ${b} ? 1.0 : 0.0)`],
  greater: ['Greater Than', 2, (a, b) => `(${a} > ${b} ? 1.0 : 0.0)`],
  sqrt: ['Square Root', 1, (a) => `sqrt(max(${a}, 0.0))`],
  abs: ['Absolute', 1, (a) => `abs(${a})`],
  sine: ['Sine', 1, (a) => `sin(${a})`],
  cosine: ['Cosine', 1, (a) => `cos(${a})`],
  tangent: ['Tangent', 1, (a) => `tan(${a})`],
  floor: ['Floor', 1, (a) => `floor(${a})`],
  ceil: ['Ceil', 1, (a) => `ceil(${a})`],
  round: ['Round', 1, (a) => `floor(${a} + 0.5)`],
  fract: ['Fraction', 1, (a) => `fract(${a})`],
  sign: ['Sign', 1, (a) => `sign(${a})`],
};

const VMATH: Record<string, [string, 1 | 2, 'v' | 'f', Op]> = {
  add: ['Add', 2, 'v', (a, b) => `${a} + ${b}`],
  subtract: ['Subtract', 2, 'v', (a, b) => `${a} - ${b}`],
  multiply: ['Multiply', 2, 'v', (a, b) => `${a} * ${b}`],
  divide: ['Divide', 2, 'v', (a, b) => `${a} / ${b}`],
  scale: ['Scale', 2, 'v', (a, b) => `${a} * ${b}`],
  cross: ['Cross Product', 2, 'v', (a, b) => `cross(${a}, ${b})`],
  reflect: ['Reflect', 2, 'v', (a, b) => `reflect(${a}, normalize(${b}))`],
  minimum: ['Minimum', 2, 'v', (a, b) => `min(${a}, ${b})`],
  maximum: ['Maximum', 2, 'v', (a, b) => `max(${a}, ${b})`],
  dot: ['Dot Product', 2, 'f', (a, b) => `dot(${a}, ${b})`],
  distance: ['Distance', 2, 'f', (a, b) => `distance(${a}, ${b})`],
  length: ['Length', 1, 'f', (a) => `length(${a})`],
  normalize: ['Normalize', 1, 'v', (a) => `(length(${a}) > 0.0 ? normalize(${a}) : vec3(0.0))`],
  abs: ['Absolute', 1, 'v', (a) => `abs(${a})`],
  floor: ['Floor', 1, 'v', (a) => `floor(${a})`],
  fract: ['Fraction', 1, 'v', (a) => `fract(${a})`],
};

const BLEND: Record<string, [string, Op]> = {
  mix: ['Mix', (a, b) => b],
  add: ['Add', (a, b) => `${a} + ${b}`],
  multiply: ['Multiply', (a, b) => `${a} * ${b}`],
  subtract: ['Subtract', (a, b) => `${a} - ${b}`],
  screen: ['Screen', (a, b) => `1.0 - (1.0 - ${a}) * (1.0 - ${b})`],
  difference: ['Difference', (a, b) => `abs(${a} - ${b})`],
  darken: ['Darken', (a, b) => `min(${a}, ${b})`],
  lighten: ['Lighten', (a, b) => `max(${a}, ${b})`],
};

/** "0:#000000, 0.6:#ff8800, 1:#fff" → [{ pos, expr }] sorted by position. */
function parseStops(text: unknown, c: GlslContext): { pos: number; expr: string }[] {
  const out: { pos: number; expr: string }[] = [];
  String(text || '')
    .split(',')
    .forEach((part) => {
      const i = part.indexOf(':');
      if (i < 0) return;
      const pos = Number(part.slice(0, i).trim());
      const lit = parseLiteral(part.slice(i + 1).trim());
      if (!Number.isFinite(pos) || !lit) return c.warn('bad-stop', { stop: part.trim() });
      out.push({ pos, expr: lit.type === 'vec3' ? lit.expr : `vec3(${lit.expr})` });
    });
  return out.sort((a, b) => a.pos - b.pos);
}

export const NODES: ShaderNodeDef[] = [
  /* ---------------------------------------------------------------- Input */
  def({
    type: 'in.texcoord',
    category: 'input',
    title: 'Texture Coordinate',
    keywords: ['uv', 'position', 'normal', 'coords'],
    ports: { inputs: [], outputs: [vo('UV', 'UV'), fo('U', 'U'), fo('V', 'V'), vo('Object', 'Object'), vo('Normal', 'Normal')] },
    glsl: () => ({ UV: 'vec3(BP_UV, 0.0)', U: 'BP_UV.x', V: 'BP_UV.y', Object: 'BP_POS', Normal: 'normalize(BP_NORMAL)' }),
  }),
  def({
    type: 'in.time',
    category: 'input',
    title: 'Time',
    keywords: ['animation', 'seconds', 'fps', 'frame rate', 'stepped'],
    description: 'Seconds since start. Frame Rate > 0 steps the time (e.g. 12 for a choppy, hand-drawn look).',
    props: [{ id: 'fps', type: 'number', label: 'Frame Rate', default: 0 }],
    ports: { inputs: [], outputs: [fo('Time', 'Time')] },
    glsl: (c) => {
      const fps = Number(c.prop('fps'));
      return { Time: Number.isFinite(fps) && fps > 0 ? `(floor(uTime * ${f(fps)}) / ${f(fps)})` : 'uTime' };
    },
  }),
  def({
    type: 'in.value',
    category: 'input',
    title: 'Value',
    keywords: ['float', 'number', 'constant'],
    props: [{ id: 'value', type: 'number', label: 'Value', default: 0.5 }],
    ports: { inputs: [], outputs: [fo('Value', 'Value')] },
    glsl: (c) => ({ Value: f(c.prop('value')) }),
  }),
  def({
    type: 'in.rgb',
    category: 'input',
    title: 'RGB',
    keywords: ['color', 'colour', 'constant'],
    props: [
      { id: 'color', type: 'string', label: 'Color', default: '#c8783c' },
      { id: 'alpha', type: 'number', label: 'Alpha', default: 1 },
    ],
    ports: { inputs: [], outputs: [co('Color', 'Color'), fo('Alpha', 'Alpha')] },
    glsl: (c) => {
      const lit = parseLiteral(c.prop('color'));
      if (!lit) c.warn('bad-color', { color: String(c.prop('color')) });
      return { Color: lit ? (lit.type === 'vec3' ? lit.expr : `vec3(${lit.expr})`) : 'vec3(0.8)', Alpha: f(c.prop('alpha')) };
    },
  }),
  def({
    type: 'in.fresnel',
    category: 'input',
    title: 'Fresnel',
    keywords: ['rim', 'edge', 'angle'],
    ports: { inputs: [inp('IOR', 'IOR', 1.45)], outputs: [fo('Fac', 'Fac')] },
    glsl: (c) => {
      c.use('fresnel');
      return { Fac: `bp_fresnel(${c.in('IOR', 'float')}, BP_NORMALV, BP_VIEWDIR)` };
    },
  }),

  def({
    type: 'in.vertexuv',
    category: 'input',
    title: 'Vertex TexCoord',
    keywords: ['uvwt', 'particle', 'custom data', 'stream'],
    description: 'Mesh UV. W and T are the particle custom-data slots (UV stream in Unity): 0 in this preview.',
    ports: { inputs: [], outputs: [fo('U', 'U'), fo('V', 'V'), fo('W', 'W'), fo('T', 'T')] },
    glsl: () => ({ U: 'BP_UVWT.x', V: 'BP_UVWT.y', W: 'BP_UVWT.z', T: 'BP_UVWT.w' }),
  }),
  def({
    type: 'in.vertexcolor',
    category: 'input',
    title: 'Vertex Color',
    keywords: ['particle', 'tint'],
    description: 'Per-vertex colour (particle colour in Unity). The preview meshes have none, so it is white.',
    ports: { inputs: [], outputs: [co('Color', 'Color'), fo('Alpha', 'Alpha')] },
    glsl: () => ({ Color: 'BP_VCOLOR.rgb', Alpha: 'BP_VCOLOR.a' }),
  }),

  /* -------------------------------------------------------------- Texture */
  def({
    type: 'tex.image',
    category: 'texture',
    title: 'Image Texture',
    keywords: ['texture', 'png', 'jpg', 'sampler', 'image', 'bitmap'],
    description: 'Samples an image of the texture library with the UV in Vector. Empty name = white.',
    props: [
      { id: 'texture', type: 'string', label: 'Texture', default: '', options: IMAGE_OPTIONS },
      {
        id: 'space',
        type: 'select',
        label: 'Color space',
        default: 'srgb',
        options: [
          { value: 'srgb', label: 'sRGB (colour)' },
          { value: 'data', label: 'Non-colour (data)' },
        ],
      },
      {
        id: 'filter',
        type: 'select',
        label: 'Filter',
        default: 'linear',
        options: [
          { value: 'linear', label: 'Linear' },
          { value: 'closest', label: 'Closest' },
        ],
      },
    ],
    ports: {
      inputs: [inp('Vector', 'Vector', 'uv')],
      outputs: [co('Color', 'Color'), fo('R', 'R'), fo('G', 'G'), fo('B', 'B'), fo('Alpha', 'Alpha')],
    },
    glsl: (c) => {
      const name = String(c.prop('texture') || '').trim();
      if (!name) return { Color: 'vec3(1.0)', R: '1.0', G: '1.0', B: '1.0', Alpha: '1.0' };
      const t = c.tmp('tex');
      const sampler = c.texture(name);
      const uv = `(${c.in('Vector', 'vec3')}).xy`;
      if (c.prop('filter') === 'closest') {
        // point sampling (PS1 look): snap the UV to texel centres
        const ts = c.tmp('size');
        c.line(`vec2 ${ts} = vec2(textureSize(${sampler}, 0));`);
        // level 0 only: snapped UVs have jumping derivatives, and the PS1 had no mipmaps anyway
        c.line(`vec4 ${t} = textureLod(${sampler}, (floor(${uv} * ${ts}) + 0.5) / ${ts}, 0.0);`);
      } else {
        c.line(`vec4 ${t} = texture(${sampler}, ${uv});`);
      }
      const lin =
        c.prop('space') === 'data' || c.target === 'unity' ? (e: string) => e : (e: string) => `pow(${e}, ${e.includes('.rgb') ? 'vec3(2.2)' : '2.2'})`;
      return { Color: lin(`${t}.rgb`), R: lin(`${t}.r`), G: lin(`${t}.g`), B: lin(`${t}.b`), Alpha: `${t}.a` };
    },
  }),
  def({
    type: 'tex.noise',
    category: 'texture',
    title: 'Noise Texture',
    keywords: ['fbm', 'perlin', 'clouds'],
    ports: {
      inputs: [inp('Vector', 'Vector', 'uv'), inp('Scale', 'Scale', 5), inp('Detail', 'Detail', 2), inp('Roughness', 'Roughness', 0.5)],
      outputs: [fo('Fac', 'Fac'), co('Color', 'Color')],
    },
    glsl: (c) => {
      c.use('fbm');
      const q = c.tmp('p');
      c.line(`vec3 ${q} = ${c.in('Vector', 'vec3')} * ${c.in('Scale', 'float')};`);
      const d = c.in('Detail', 'float');
      const r = c.in('Roughness', 'float');
      const n = (off: string) => `bp_fbm(${q}${off}, ${d}, ${r})`;
      return { Fac: n(''), Color: `vec3(${n('')}, ${n(' + vec3(13.5)')}, ${n(' + vec3(27.1)')})` };
    },
  }),
  def({
    type: 'tex.voronoi',
    category: 'texture',
    title: 'Voronoi Texture',
    keywords: ['cells', 'worley', 'cellular'],
    ports: {
      inputs: [inp('Vector', 'Vector', 'uv'), inp('Scale', 'Scale', 5), inp('Randomness', 'Randomness', 1)],
      outputs: [fo('Distance', 'Distance'), co('Color', 'Color')],
    },
    glsl: (c) => {
      c.use('voronoi');
      const t = c.tmp('vor');
      c.line(`vec4 ${t} = bp_voronoi(${c.in('Vector', 'vec3')} * ${c.in('Scale', 'float')}, clamp(${c.in('Randomness', 'float')}, 0.0, 1.0));`);
      return { Distance: `${t}.x`, Color: `${t}.yzw` };
    },
  }),
  def({
    type: 'tex.gradient',
    category: 'texture',
    title: 'Gradient Texture',
    keywords: ['linear', 'radial', 'ramp'],
    props: [
      {
        id: 'kind',
        type: 'select',
        label: 'Type',
        default: 'linear',
        options: [
          { value: 'linear', label: 'Linear' },
          { value: 'quadratic', label: 'Quadratic' },
          { value: 'easing', label: 'Easing' },
          { value: 'vertical', label: 'Vertical' },
          { value: 'diagonal', label: 'Diagonal' },
          { value: 'radial', label: 'Outward' },
          { value: 'spherical', label: 'Spherical' },
        ],
      },
    ],
    ports: { inputs: [inp('Vector', 'Vector', 'uv')], outputs: [fo('Fac', 'Fac'), co('Color', 'Color')] },
    glsl: (c) => {
      const v = c.tmp('g');
      c.line(`vec3 ${v} = ${c.in('Vector', 'vec3')};`);
      const E: Record<string, string> = {
        linear: `clamp(${v}.x, 0.0, 1.0)`,
        quadratic: `pow(clamp(${v}.x, 0.0, 1.0), 2.0)`,
        easing: `smoothstep(0.0, 1.0, ${v}.x)`,
        vertical: `clamp(${v}.y, 0.0, 1.0)`,
        diagonal: `clamp((${v}.x + ${v}.y) * 0.5, 0.0, 1.0)`,
        radial: `(atan(${v}.y, ${v}.x) / 6.2831853 + 0.5)`,
        spherical: `max(1.0 - length(${v}), 0.0)`,
      };
      const e = E[key(c.prop('kind'))] || E.linear!;
      return { Fac: e, Color: `vec3(${e})` };
    },
  }),
  def({
    type: 'tex.checker',
    category: 'texture',
    title: 'Checker Texture',
    keywords: ['chess', 'tiles'],
    ports: {
      inputs: [inp('Vector', 'Vector', 'uv'), inp('Color1', 'Color1', '#cccccc'), inp('Color2', 'Color2', '#333333'), inp('Scale', 'Scale', 5)],
      outputs: [co('Color', 'Color'), fo('Fac', 'Fac')],
    },
    glsl: (c) => {
      c.use('checker');
      const t = c.tmp('chk');
      c.line(`float ${t} = bp_checker(${c.in('Vector', 'vec3')} * ${c.in('Scale', 'float')});`);
      return { Color: `mix(${c.in('Color2', 'vec3')}, ${c.in('Color1', 'vec3')}, ${t})`, Fac: t };
    },
  }),

  /* ---------------------------------------------------------------- Color */
  def({
    type: 'col.mix',
    category: 'color',
    title: 'Mix',
    keywords: ['blend', 'lerp', 'multiply', 'add'],
    props: [
      {
        id: 'dataType',
        type: 'select',
        label: 'Data type',
        default: 'color',
        options: [
          { value: 'color', label: 'Color' },
          { value: 'vector', label: 'Vector' },
          { value: 'float', label: 'Float' },
        ],
      },
      { id: 'blend', type: 'select', label: 'Blend', default: 'mix', options: opts(BLEND) },
      { id: 'clamp', type: 'boolean', label: 'Clamp result', default: false },
    ],
    ports: (pr) => {
      const t = pr.dataType || 'color';
      const isF = t === 'float';
      return {
        inputs: [inp('Fac', 'Factor', 0.5), inp('A', 'A', isF ? 0 : '#808080'), inp('B', 'B', isF ? 1 : '#cccccc')],
        outputs: [t === 'float' ? fo('Result', 'Result') : t === 'vector' ? vo('Result', 'Result') : co('Result', 'Result')],
      };
    },
    glsl: (c) => {
      const T = c.prop('dataType') === 'float' ? 'float' : 'vec3';
      const a = c.in('A', T);
      const b = c.in('B', T);
      const blended = (BLEND[key(c.prop('blend'))] || BLEND.mix!)[1](a, b);
      let e = `mix(${a}, ${p(blended)}, clamp(${c.in('Fac', 'float')}, 0.0, 1.0))`;
      if (c.prop('clamp')) e = `clamp(${e}, 0.0, 1.0)`;
      return { Result: e };
    },
  }),
  def({
    type: 'col.invert',
    category: 'color',
    title: 'Invert Color',
    keywords: ['negative'],
    ports: { inputs: [inp('Fac', 'Factor', 1), inp('Color', 'Color', '#000000')], outputs: [co('Color', 'Color')] },
    glsl: (c) => {
      const col = c.in('Color', 'vec3');
      return { Color: `mix(${col}, vec3(1.0) - ${col}, clamp(${c.in('Fac', 'float')}, 0.0, 1.0))` };
    },
  }),
  def({
    type: 'col.ramp',
    category: 'color',
    title: 'Color Ramp',
    keywords: ['gradient', 'colorramp', 'stops', 'map'],
    props: [
      { id: 'stops', type: 'string', label: 'Stops (position:color, …)', default: '0:#000000, 1:#ffffff' },
      {
        id: 'interp',
        type: 'select',
        label: 'Interpolation',
        default: 'linear',
        options: [
          { value: 'linear', label: 'Linear' },
          { value: 'ease', label: 'Ease' },
          { value: 'constant', label: 'Constant' },
        ],
      },
    ],
    ports: { inputs: [inp('Fac', 'Fac', 0.5)], outputs: [co('Color', 'Color')] },
    glsl: (c) => {
      const stops = parseStops(c.prop('stops'), c);
      if (stops.length < 2) {
        c.warn('ramp-stops');
        return { Color: stops[0] ? stops[0].expr : 'vec3(0.0)' };
      }
      const t = c.tmp('fac');
      c.line(`float ${t} = ${c.in('Fac', 'float')};`);
      const mode = c.prop('interp');
      let r = stops[0]!.expr;
      for (let i = 1; i < stops.length; i++) {
        const a = stops[i - 1]!.pos;
        const b = stops[i]!.pos;
        let k = mode === 'constant' ? `step(${f(b)}, ${t})` : `clamp((${t} - ${f(a)}) / ${f(Math.max(b - a, 1e-5))}, 0.0, 1.0)`;
        if (mode === 'ease') k = `smoothstep(0.0, 1.0, ${k})`;
        r = `mix(${r}, ${stops[i]!.expr}, ${k})`;
      }
      return { Color: r };
    },
  }),

  /* ------------------------------------------------------------ Converter */
  def({
    type: 'cv.math',
    category: 'converter',
    title: 'Math',
    keywords: ['add', 'multiply', 'sine', 'power', 'float'],
    props: [
      { id: 'op', type: 'select', label: 'Operation', default: 'add', options: opts(MATH) },
      { id: 'clamp', type: 'boolean', label: 'Clamp result', default: false },
    ],
    ports: (pr) => {
      const m = MATH[key(pr.op || 'add')] || MATH.add!;
      return { inputs: [inp('A', 'A', 0.5), ...(m[1] === 2 ? [inp('B', 'B', 0.5)] : [])], outputs: [fo('Value', 'Value')] };
    },
    glsl: (c) => {
      const m = MATH[key(c.prop('op'))] || MATH.add!;
      let e = m[2](c.in('A', 'float'), m[1] === 2 ? c.in('B', 'float') : '0.0');
      e = p(e);
      return { Value: c.prop('clamp') ? `clamp(${e}, 0.0, 1.0)` : e };
    },
  }),
  def({
    type: 'cv.maprange',
    category: 'converter',
    title: 'Map Range',
    keywords: ['remap', 'scale', 'normalize'],
    props: [{ id: 'clamp', type: 'boolean', label: 'Clamp', default: true }],
    ports: {
      inputs: [inp('Value', 'Value', 1), inp('FromMin', 'From Min', 0), inp('FromMax', 'From Max', 1), inp('ToMin', 'To Min', 0), inp('ToMax', 'To Max', 1)],
      outputs: [fo('Result', 'Result')],
    },
    glsl: (c) => {
      c.use('maprange');
      const lo = c.in('ToMin', 'float');
      const hi = c.in('ToMax', 'float');
      const e = `bp_maprange(${c.in('Value', 'float')}, ${c.in('FromMin', 'float')}, ${c.in('FromMax', 'float')}, ${lo}, ${hi})`;
      return { Result: c.prop('clamp') ? `clamp(${e}, min(${lo}, ${hi}), max(${lo}, ${hi}))` : e };
    },
  }),
  def({
    type: 'cv.saturate',
    category: 'converter',
    title: 'Saturate',
    keywords: ['clamp', '0-1', 'limit'],
    ports: { inputs: [inp('Value', 'Value', 0.5)], outputs: [fo('Value', 'Value')] },
    glsl: (c) => ({ Value: `clamp(${c.in('Value', 'float')}, 0.0, 1.0)` }),
  }),
  def({
    type: 'cv.smoothstep',
    category: 'converter',
    title: 'Smoothstep',
    keywords: ['edge', 'threshold', 'step', 'hermite'],
    ports: { inputs: [inp('Value', 'Value', 0.5), inp('Min', 'Min', 0), inp('Max', 'Max', 1)], outputs: [fo('Result', 'Result')] },
    glsl: (c) => {
      const lo = c.in('Min', 'float');
      const hi = c.in('Max', 'float');
      const v = c.in('Value', 'float');
      return { Result: `(${hi} > ${lo} ? smoothstep(${lo}, ${hi}, ${v}) : step(${lo}, ${v}))` };
    },
  }),
  def({
    type: 'cv.switch',
    category: 'converter',
    title: 'Switch',
    keywords: ['static switch', 'keyword', 'toggle', 'if'],
    description: 'Compile-time switch: only the chosen input is used.',
    props: [{ id: 'on', type: 'boolean', label: 'Enabled', default: false }],
    ports: { inputs: [inp('In0', 'In 0', 0), inp('In1', 'In 1', 1)], outputs: [fo('Result', 'Result')] },
    glsl: (c) => ({ Result: c.in(c.prop('on') ? 'In1' : 'In0', 'float') }),
  }),
  def({
    type: 'cv.multiply',
    category: 'converter',
    title: 'Multiply (many)',
    keywords: ['product', 'times', 'mul'],
    props: [
      {
        id: 'dataType',
        type: 'select',
        label: 'Data type',
        default: 'float',
        options: [
          { value: 'float', label: 'Float' },
          { value: 'color', label: 'Color' },
          { value: 'vector', label: 'Vector' },
        ],
      },
      { id: 'count', type: 'number', label: 'Count', default: 3 },
    ],
    ports: (pr) => {
      const t = pr.dataType || 'float';
      const n = Math.max(2, Math.min(8, Math.round(Number(pr.count) || 3)));
      const def0 = t === 'float' ? 1 : '#ffffff';
      return {
        inputs: Array.from({ length: n }, (_, i) => inp(letter(i), letter(i), def0)),
        outputs: [t === 'float' ? fo('Result', 'Result') : t === 'vector' ? vo('Result', 'Result') : co('Result', 'Result')],
      };
    },
    glsl: (c) => {
      const T = c.prop('dataType') === 'float' || c.prop('dataType') == null ? 'float' : 'vec3';
      const n = Math.max(2, Math.min(8, Math.round(Number(c.prop('count')) || 3)));
      return { Result: `(${Array.from({ length: n }, (_, i) => c.in(letter(i), T)).join(' * ')})` };
    },
  }),
  def({
    type: 'cv.custom',
    category: 'converter',
    title: 'Custom GLSL',
    keywords: ['code', 'script', 'function', 'snippet', 'hlsl'],
    description:
      'Your own GLSL. Pins are declared as "name:float, name:vec3, name:color"; the code is a function body that assigns every output. BP_UV, BP_POS, BP_NORMAL, uTime are available; Helpers = names from the built-in library (fbm, vnoise, voronoi, hash13, hash33, checker, fresnel, maprange).',
    props: [
      { id: 'inputs', type: 'string', label: 'Inputs', default: CUSTOM_DEFAULTS.inputs },
      { id: 'outputs', type: 'string', label: 'Outputs', default: CUSTOM_DEFAULTS.outputs },
      { id: 'uses', type: 'string', label: 'Helpers', default: '', options: Object.keys(HELPERS).map((value) => ({ value })) },
      { id: 'code', type: 'code', label: 'Code', default: CUSTOM_DEFAULTS.code },
    ],
    ports: (pr) => ({
      inputs: parsePins(pr.inputs ?? CUSTOM_DEFAULTS.inputs).map((q) => inp(q.id, q.id, q.kind === 'float' ? 0 : q.kind === 'color' ? '#ffffff' : '0,0,0')),
      outputs: parsePins(pr.outputs ?? CUSTOM_DEFAULTS.outputs).map((q) => ({ id: q.id, type: asPinType(q.pinType), label: q.id })),
    }),
    glsl: (c) => {
      const ins = parsePins(c.prop('inputs'), c.warn);
      const outs = parsePins(c.prop('outputs'), c.warn);
      String(c.prop('uses') || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .forEach((n) => c.use(n));
      const fn = `bp_custom_${ident(c.node.id)}`;
      const params = [...ins.map((q) => `${q.gl} ${q.id}`), ...outs.map((q) => `out ${q.gl} ${q.id}`)].join(', ');
      const body = String(c.prop('code') == null ? '' : c.prop('code'))
        .split('\n')
        .map((l) => `  ${l}`)
        .join('\n');
      c.fn(fn, `// ${c.node.id} · ${c.node.title || 'Custom GLSL'}\nvoid ${fn}(${params}) {\n${body}\n}`);
      const vars = outs.map((q) => c.tmp(q.id));
      outs.forEach((q, i) => c.line(`${q.gl} ${vars[i]} = ${q.gl === 'vec3' ? 'vec3(0.0)' : '0.0'};`));
      c.line(`${fn}(${[...ins.map((q) => c.in(q.id, q.gl)), ...vars].join(', ')});`);
      return Object.fromEntries(outs.map((q, i) => [q.id, vars[i]!]));
    },
  }),
  def({
    type: 'cv.vmath',
    category: 'converter',
    title: 'Vector Math',
    keywords: ['dot', 'cross', 'normalize', 'length', 'scale'],
    props: [{ id: 'op', type: 'select', label: 'Operation', default: 'add', options: opts(VMATH) }],
    ports: (pr) => {
      const op = key(pr.op || 'add');
      const m = VMATH[op] || VMATH.add!;
      const second = op === 'scale' ? [inp('B', 'Scale', 1)] : [inp('B', 'B', '0,0,0')];
      return { inputs: [inp('A', 'A', '0,0,0'), ...(m[1] === 2 ? second : [])], outputs: [vo('Vector', 'Vector'), fo('Value', 'Value')] };
    },
    glsl: (c) => {
      const op = key(c.prop('op'));
      const m = VMATH[op] || VMATH.add!;
      const a = c.in('A', 'vec3');
      const b = m[1] === 2 ? c.in('B', op === 'scale' ? 'float' : 'vec3') : 'vec3(0.0)';
      const e = p(m[3](a, b));
      return m[2] === 'f' ? { Value: e, Vector: `vec3${e}` } : { Vector: e, Value: '0.0' };
    },
  }),
  def({
    type: 'cv.sepxyz',
    category: 'converter',
    title: 'Separate XYZ',
    keywords: ['split', 'components'],
    ports: { inputs: [inp('Vector', 'Vector', '0,0,0')], outputs: [fo('X', 'X'), fo('Y', 'Y'), fo('Z', 'Z')] },
    glsl: (c) => {
      const v = c.tmp('sep');
      c.line(`vec3 ${v} = ${c.in('Vector', 'vec3')};`);
      return { X: `${v}.x`, Y: `${v}.y`, Z: `${v}.z` };
    },
  }),
  def({
    type: 'cv.combxyz',
    category: 'converter',
    title: 'Combine XYZ',
    keywords: ['merge', 'vec3', 'make vector'],
    ports: { inputs: [inp('X', 'X', 0), inp('Y', 'Y', 0), inp('Z', 'Z', 0)], outputs: [vo('Vector', 'Vector')] },
    glsl: (c) => ({ Vector: `vec3(${c.in('X', 'float')}, ${c.in('Y', 'float')}, ${c.in('Z', 'float')})` }),
  }),

  /* --------------------------------------------------------------- Vector */
  def({
    type: 'vec.mapping',
    category: 'vector',
    title: 'Mapping',
    keywords: ['transform', 'offset', 'tile', 'scale'],
    ports: { inputs: [inp('Vector', 'Vector', 'uv'), inp('Location', 'Location', '0,0,0'), inp('Scale', 'Scale', '1,1,1')], outputs: [vo('Vector', 'Vector')] },
    glsl: (c) => ({ Vector: `${c.in('Vector', 'vec3')} * ${c.in('Scale', 'vec3')} + ${c.in('Location', 'vec3')}` }),
  }),

  def({
    type: 'vec.normalmap',
    category: 'vector',
    title: 'Normal Map',
    keywords: ['bump', 'relief', 'tangent'],
    description: 'Tangent-space normal map → normal for the output. Fragment stage only; read the image as Non-colour.',
    ports: { inputs: [inp('Strength', 'Strength', 1), inp('Color', 'Color', '0.5, 0.5, 1')], outputs: [vo('Normal', 'Normal')] },
    glsl: (c) => {
      if (c.stage !== 'fragment') {
        c.warn('normalmap-vertex');
        return { Normal: 'normalize(BP_NORMAL)' };
      }
      c.use('normalmap');
      return { Normal: `bp_normalmap(${c.in('Color', 'vec3')}, ${c.in('Strength', 'float')}, normalize(BP_NORMAL), BP_POS, BP_UV)` };
    },
  }),
  def({
    type: 'vec.bump',
    category: 'vector',
    title: 'Bump',
    keywords: ['height', 'relief', 'displace', 'normal'],
    description: 'Height → normal from screen-space derivatives. Fragment stage only.',
    ports: { inputs: [inp('Strength', 'Strength', 0.2), inp('Height', 'Height', 0)], outputs: [vo('Normal', 'Normal')] },
    glsl: (c) => {
      if (c.stage !== 'fragment') {
        c.warn('bump-vertex');
        return { Normal: 'normalize(BP_NORMAL)' };
      }
      c.use('bump');
      return { Normal: `bp_bump(${c.in('Height', 'float')}, ${c.in('Strength', 'float')}, normalize(BP_NORMAL), BP_POS)` };
    },
  }),

  def({
    type: 'col.tonemap',
    category: 'color',
    title: 'Tone Map',
    keywords: ['hdr', 'exposure', 'reinhard', 'aces', 'compress'],
    description: 'Compresses bright colours. Soft: c / (1 + c · Strength); Reinhard: c / (1 + c); ACES: filmic curve.',
    props: [
      {
        id: 'curve',
        type: 'select',
        label: 'Curve',
        default: 'soft',
        options: [
          { value: 'soft', label: 'Soft' },
          { value: 'reinhard', label: 'Reinhard' },
          { value: 'aces', label: 'ACES' },
        ],
      },
    ],
    ports: { inputs: [inp('Color', 'Color', '#ffffff'), inp('Strength', 'Strength', 0.12)], outputs: [co('Color', 'Color')] },
    glsl: (c) => {
      const v = c.tmp('tm');
      c.line(`vec3 ${v} = max(${c.in('Color', 'vec3')}, vec3(0.0));`);
      const curve = c.prop('curve');
      if (curve === 'reinhard') return { Color: `(${v} / (1.0 + ${v}))` };
      if (curve === 'aces') return { Color: `clamp((${v} * (2.51 * ${v} + 0.03)) / (${v} * (2.43 * ${v} + 0.59) + 0.14), 0.0, 1.0)` };
      return { Color: `(${v} / (1.0 + ${v} * ${c.in('Strength', 'float')}))` };
    },
  }),
  def({
    type: PER_VERTEX,
    category: 'converter',
    title: 'Per Vertex',
    keywords: ['vertex', 'gouraud', 'varying', 'interpolate', 'interpolator', 'psx', 'ps1'],
    description:
      'Computes its input once per vertex and interpolates it across each triangle (a varying): Gouraud lighting, per-vertex fog, cheaper maths. In the vertex stage it passes the value through.',
    props: [
      {
        id: 'dataType',
        type: 'select',
        label: 'Data type',
        default: 'vector',
        options: [
          { value: 'float', label: 'Float' },
          { value: 'vector', label: 'Vector' },
        ],
      },
    ],
    ports: (pr) => ({
      inputs: [inp('Value', 'Value', pr.dataType === 'float' ? 0 : '0,0,0')],
      outputs: [pr.dataType === 'float' ? fo('Value', 'Value') : vo('Value', 'Value')],
    }),
    glsl: (c) => {
      const T = c.prop('dataType') === 'float' ? 'float' : 'vec3';
      return { Value: c.stage === 'fragment' ? varyingName(c.node.id) : c.in('Value', T) };
    },
  }),
  def({
    type: 'in.camera',
    category: 'input',
    title: 'Camera Data',
    keywords: ['distance', 'depth', 'view', 'eye', 'fog', 'camera'],
    description: 'Distance from the camera to the point (view space), and the direction from the point towards the camera.',
    ports: { inputs: [], outputs: [fo('Distance', 'Distance'), vo('View', 'View Vector')] },
    glsl: () => ({ Distance: 'length(BP_VIEWDIR)', View: 'normalize(BP_VIEWDIR)' }),
  }),
  def({
    type: 'col.fog',
    category: 'color',
    title: 'Distance Fog',
    keywords: ['fog', 'mist', 'depth', 'psx', 'ps1', 'linear fog'],
    description: 'Linear fog: full colour before Start, full fog colour after End. Distance defaults to the camera distance.',
    ports: {
      inputs: [
        inp('Color', 'Color', '#ffffff'),
        inp('FogColor', 'Fog Color', '#808080'),
        inp('Start', 'Start', 2),
        inp('End', 'End', 6),
        inp('Distance', 'Distance', 0),
      ],
      outputs: [co('Color', 'Color'), fo('Fog', 'Fog')],
    },
    glsl: (c) => {
      const d = c.linked('Distance') ? c.in('Distance', 'float') : 'length(BP_VIEWDIR)';
      const s = c.tmp('start');
      const e = c.tmp('end');
      const k = c.tmp('fog');
      c.line(`float ${s} = ${c.in('Start', 'float')};`);
      c.line(`float ${e} = ${c.in('End', 'float')};`);
      c.line(`float ${k} = 1.0 - clamp((${e} - ${d}) / max(${e} - ${s}, 0.0001), 0.0, 1.0);`);
      return { Color: `mix(${c.in('Color', 'vec3')}, ${c.in('FogColor', 'vec3')}, ${k})`, Fog: k };
    },
  }),
  def({
    type: 'col.light',
    category: 'color',
    title: 'Simple Light',
    keywords: ['lambert', 'diffuse', 'lighting', 'shade', 'gouraud', 'vertex lit'],
    description:
      'Lambert lighting from one directional light (direction in view space) plus ambient. Put it through a Per Vertex node for PS1-style Gouraud shading; turn the preview Light off when the graph lights itself.',
    ports: {
      inputs: [inp('Direction', 'Direction', '0.5, 0.8, 0.6'), inp('LightColor', 'Light Color', '#ffffff'), inp('Ambient', 'Ambient', '0.3, 0.3, 0.35')],
      outputs: [co('Color', 'Color'), fo('Diffuse', 'Diffuse')],
    },
    glsl: (c) => {
      const k = c.tmp('ndotl');
      c.line(`float ${k} = max(dot(normalize(BP_NORMALV), normalize(${c.in('Direction', 'vec3')})), 0.0);`);
      return { Color: `(${c.in('Ambient', 'vec3')} + ${c.in('LightColor', 'vec3')} * ${k})`, Diffuse: k };
    },
  }),
  def({
    type: 'col.posterize',
    category: 'color',
    title: 'Posterize',
    keywords: ['quantize', 'color depth', 'bits', 'banding', 'psx', 'ps1', 'retro', 'precision'],
    description:
      'Rounds each channel down to a number of levels (colour precision), like a 15-bit console framebuffer at 32. Display: in sRGB, as the screen shows it (no coloured specks in the darks); Linear: on the raw values.',
    props: [
      {
        id: 'space',
        type: 'select',
        label: 'Space',
        default: 'display',
        options: [
          { value: 'display', label: 'Display (sRGB)' },
          { value: 'linear', label: 'Linear' },
        ],
      },
    ],
    ports: { inputs: [inp('Color', 'Color', '#ffffff'), inp('Levels', 'Levels', 32)], outputs: [co('Color', 'Color')] },
    glsl: (c) => {
      const n = c.tmp('levels');
      c.line(`float ${n} = max(${c.in('Levels', 'float')}, 1.0);`);
      if (c.prop('space') === 'linear') return { Color: `(floor(${c.in('Color', 'vec3')} * ${n}) / ${n})` };
      return { Color: `pow(floor(pow(max(${c.in('Color', 'vec3')}, vec3(0.0)), vec3(1.0 / 2.2)) * ${n}) / ${n}, vec3(2.2))` };
    },
  }),
  /* --------------------------------------------------------------- Scenes / effects */
  def({
    type: 'vec.cameraray',
    category: 'vector',
    title: 'Camera Ray',
    keywords: ['ray', 'raytrace', 'raymarch', 'perspective', 'view', 'camera'],
    description: 'A pinhole camera looking at the unit cube (0..1) from z = -Focal Length: one ray per UV. Vanish X / Y move the vanishing point.',
    ports: {
      inputs: [inp('Vector', 'Vector', 'uv'), inp('Focal', 'Focal Length', 2), inp('VanishX', 'Vanish X', 0.5), inp('VanishY', 'Vanish Y', 0.5)],
      outputs: [vo('Origin', 'Origin'), vo('Direction', 'Direction')],
    },
    glsl: (c) => {
      const v = c.tmp('vp');
      const fl = c.tmp('focal');
      c.line(`vec2 ${v} = vec2(${c.in('VanishX', 'float')}, ${c.in('VanishY', 'float')});`);
      c.line(`float ${fl} = ${c.in('Focal', 'float')};`);
      return { Origin: `vec3(${v}, -${fl})`, Direction: `normalize(vec3(${c.in('Vector', 'vec3')}.xy - ${v}, ${fl}))` };
    },
  }),
  def({
    type: 'vec.lightdir',
    category: 'vector',
    title: 'Light Direction',
    keywords: ['sun', 'light', 'azimuth', 'elevation', 'direction'],
    description: 'Unit direction towards the light from Azimuth (x) and Elevation (y), -1..1; the light is in front (z < 0).',
    ports: { inputs: [inp('Azimuth', 'Azimuth', -0.35), inp('Elevation', 'Elevation', 0.55)], outputs: [vo('Direction', 'Direction')] },
    glsl: (c) => {
      const a = c.tmp('az');
      const e = c.tmp('el');
      c.line(`float ${a} = ${c.in('Azimuth', 'float')};`);
      c.line(`float ${e} = ${c.in('Elevation', 'float')};`);
      return { Direction: `normalize(vec3(${a}, ${e}, -sqrt(max(0.1, 1.0 - ${a} * ${a} - ${e} * ${e}))))` };
    },
  }),
  def({
    type: 'fx.tendrils',
    category: 'effect',
    title: 'Tendril Room',
    keywords: ['tendril', 'raytrace', 'room', 'chamber', 'beads', 'organic', 'growing'],
    description:
      'Ray-traced room (the unit cube) with organic tendrils that grow from the floor, wriggle and retract; soft shadows on every wall and an optional mirror bounce. Feed it a Camera Ray and a Light Direction.',
    props: [
      { id: 'count', type: 'number', label: 'Tendrils', default: 6 },
      { id: 'baseRadius', type: 'number', label: 'Base Radius', default: 0.04 },
      { id: 'tipRadius', type: 'number', label: 'Tip Radius', default: 0.012 },
      { id: 'flowAmp', type: 'number', label: 'Flow Amplitude', default: 0.18 },
      { id: 'flowFreq', type: 'number', label: 'Flow Frequency', default: 3 },
      { id: 'flowSpeed', type: 'number', label: 'Flow Speed', default: 1 },
      { id: 'growthSpeed', type: 'number', label: 'Growth Speed', default: 0.08 },
      { id: 'grow', type: 'number', label: 'Grow Fraction', default: 0.4 },
      { id: 'hold', type: 'number', label: 'Hold Fraction', default: 0.15 },
      { id: 'retract', type: 'number', label: 'Retract Fraction', default: 0.3 },
      { id: 'ambient', type: 'number', label: 'Wall Ambient', default: 0.38 },
      { id: 'bright', type: 'number', label: 'Wall Brightness', default: 0.95 },
      { id: 'reflection', type: 'number', label: 'Wall Reflection', default: 0 },
      { id: 'ao', type: 'number', label: 'Corner AO', default: 0.45 },
      { id: 'specular', type: 'number', label: 'Specular', default: 0.4 },
      { id: 'glow', type: 'number', label: 'Glow', default: 0.25 },
      { id: 'shadow', type: 'number', label: 'Shadow Strength', default: 0.75 },
      { id: 'softness', type: 'number', label: 'Shadow Softness', default: 0.6 },
      { id: 'shadowRadius', type: 'number', label: 'Shadow Radius', default: 1.1 },
    ],
    ports: {
      inputs: [
        inp('Origin', 'Origin', '0.5,0.5,-2'),
        inp('Direction', 'Direction', '0,0,1'),
        inp('Light', 'Light', '-0.35,0.55,-0.76'),
        inp('Time', 'Time', 0),
        inp('WallColor', 'Wall Color', '#cecfd6'),
        inp('ShadowColor', 'Shadow Color', '#1a1a1f'),
        inp('ColorA', 'Color A', '#a6f2bf'),
        inp('ColorB', 'Color B', '#f28cd9'),
      ],
      outputs: [co('Color', 'Color')],
    },
    glsl: (c) => {
      c.use('tendrils');
      const n = (id: string, lo: number, hi: number, d: number) => {
        const v = Number(c.prop(id));
        return f(Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
      };
      const count = f(Math.round(Number(n('count', 1, 16, 6))));
      const geo = `vec4(${count}, ${n('baseRadius', 0.001, 0.5, 0.04)}, ${n('tipRadius', 0.001, 0.5, 0.012)}, 0.0)`;
      const flow = `vec4(${n('flowAmp', 0, 1, 0.18)}, ${n('flowFreq', 0, 50, 3)}, ${n('flowSpeed', 0, 20, 1)}, ${n('growthSpeed', 0, 5, 0.08)})`;
      const ph = `vec3(${n('grow', 0.01, 1, 0.4)}, ${n('hold', 0, 1, 0.15)}, ${n('retract', 0.01, 1, 0.3)})`;
      const wall = `vec4(${n('ambient', 0, 2, 0.38)}, ${n('bright', 0, 4, 0.95)}, ${n('reflection', 0, 1, 0)}, ${n('ao', 0, 1, 0.45)})`;
      const tsh = `vec2(${n('specular', 0, 4, 0.4)}, ${n('glow', 0, 4, 0.25)})`;
      const shp = `vec3(${n('shadow', 0, 1, 0.75)}, ${n('softness', 0, 5, 0.6)}, ${n('shadowRadius', 0.05, 5, 1.1)})`;
      const col = c.tmp('room');
      c.line(
        `vec3 ${col} = bp_tendril_room(${c.in('Origin', 'vec3')}, normalize(${c.in('Direction', 'vec3')}), normalize(${c.in('Light', 'vec3')}), ${c.in('Time', 'float')}, ${geo}, ${flow}, ${ph}, ${wall}, ${tsh}, ${shp}, ${c.in('WallColor', 'vec3')}, ${c.in('ShadowColor', 'vec3')}, ${c.in('ColorA', 'vec3')}, ${c.in('ColorB', 'vec3')});`,
      );
      return { Color: col };
    },
  }),
  def({
    type: 'fx.rain',
    category: 'effect',
    title: 'Rain Drops',
    keywords: ['rain', 'water', 'drops', 'glass', 'window', 'refraction', 'umbrella', 'wet'],
    description:
      'Procedural rain on glass: sliding drops that leave trails and small droplets that come and go. Add Offset to the UV of a sharp image for the refraction, mix it over a blurred one by Mask. Flow "Outward" runs the drops outward from the centre (an umbrella).',
    props: [
      {
        id: 'flow',
        type: 'select',
        label: 'Flow',
        default: 'down',
        options: [
          { value: 'down', label: 'Down' },
          { value: 'radial', label: 'Outward' },
        ],
      },
      { id: 'aspect', type: 'number', label: 'Aspect', default: 1 },
    ],
    ports: {
      inputs: [
        inp('Vector', 'Vector', 'uv'),
        inp('Time', 'Time', 0),
        inp('Amount', 'Amount', 1),
        inp('Size', 'Size', 1),
        inp('Refraction', 'Refraction', 0.05),
      ],
      outputs: [vo('Offset', 'Offset'), fo('Mask', 'Mask'), fo('Trail', 'Trail')],
    },
    glsl: (c) => {
      c.use('rain');
      const r = c.tmp('rain');
      const aspect = Number(c.prop('aspect'));
      c.line(
        `vec4 ${r} = bp_rain(${c.in('Vector', 'vec3')}.xy, ${c.in('Time', 'float')}, clamp(${c.in('Amount', 'float')}, 0.0, 1.0), ${c.in('Size', 'float')}, ${f(Number.isFinite(aspect) && aspect > 0 ? aspect : 1)}, ${c.prop('flow') === 'radial' ? '1.0' : '0.0'});`,
      );
      return { Offset: `vec3(${r}.xy * ${c.in('Refraction', 'float')}, 0.0)`, Mask: `${r}.z`, Trail: `${r}.w` };
    },
  }),
  def({
    type: 'fx.flame',
    category: 'effect',
    title: 'Flame',
    keywords: ['fire', 'campfire', 'bonfire', 'flame', 'burn', 'heat', 'torch'],
    description:
      'Campfire flame: rising turbulence cut into a teardrop. Intensity 1 = tall, bright fire; lower = a wide bed of short, broken tongues (catching or dying). Heat → a colour ramp (black → red → orange → yellow-white), Glow = halo, Flicker = light level for the surroundings.',
    ports: {
      inputs: [
        inp('Vector', 'Vector', 'uv'),
        inp('Origin', 'Origin', '0.5, 0.3, 0'),
        inp('Time', 'Time', 0),
        inp('Intensity', 'Intensity', 1),
        inp('Height', 'Height', 0.5),
        inp('Width', 'Width', 0.12),
        inp('Turbulence', 'Turbulence', 1),
        inp('Speed', 'Speed', 1),
      ],
      outputs: [fo('Heat', 'Heat'), fo('Glow', 'Glow'), fo('Flicker', 'Flicker')],
    },
    glsl: (c) => {
      c.use('flame');
      const r = c.tmp('flame');
      c.line(
        `vec4 ${r} = bp_flame(${c.in('Vector', 'vec3')}.xy, ${c.in('Origin', 'vec3')}.xy, ${c.in('Time', 'float')}, ${c.in('Intensity', 'float')}, ${c.in('Height', 'float')}, ${c.in('Width', 'float')}, ${c.in('Turbulence', 'float')}, ${c.in('Speed', 'float')});`,
      );
      return { Heat: `${r}.x`, Glow: `${r}.y`, Flicker: `${r}.z` };
    },
  }),
  def({
    type: 'fx.sparks',
    category: 'effect',
    title: 'Sparks',
    keywords: ['sparks', 'embers', 'particles', 'fire', 'campfire', 'cinders'],
    description: 'Embers rising from Origin in a widening cone (Spread), streaked by motion and blinking out on the way up (Height).',
    ports: {
      inputs: [
        inp('Vector', 'Vector', 'uv'),
        inp('Origin', 'Origin', '0.5, 0.35, 0'),
        inp('Time', 'Time', 0),
        inp('Amount', 'Amount', 1),
        inp('Speed', 'Speed', 0.35),
        inp('Spread', 'Spread', 0.12),
        inp('Height', 'Height', 0.6),
      ],
      outputs: [fo('Sparks', 'Sparks')],
    },
    glsl: (c) => {
      c.use('sparks');
      return {
        Sparks: `bp_sparks(${c.in('Vector', 'vec3')}.xy, ${c.in('Origin', 'vec3')}.xy, ${c.in('Time', 'float')}, ${c.in('Amount', 'float')}, ${c.in('Speed', 'float')}, ${c.in('Spread', 'float')}, ${c.in('Height', 'float')})`,
      };
    },
  }),
  def({
    type: 'fx.smoke',
    category: 'effect',
    title: 'Smoke',
    keywords: ['smoke', 'haze', 'plume', 'mist', 'fire', 'campfire'],
    description: 'A plume of smoke from Origin that widens and leans sideways (Drift) as it rises. Density 0..1 to mix a smoke colour over the scene.',
    ports: {
      inputs: [
        inp('Vector', 'Vector', 'uv'),
        inp('Origin', 'Origin', '0.5, 0.4, 0'),
        inp('Time', 'Time', 0),
        inp('Density', 'Density', 0.5),
        inp('Drift', 'Drift', 0.4),
        inp('Height', 'Height', 0.7),
        inp('Width', 'Width', 0.12),
      ],
      outputs: [fo('Density', 'Density')],
    },
    glsl: (c) => {
      c.use('smoke');
      return {
        Density: `bp_smoke(${c.in('Vector', 'vec3')}.xy, ${c.in('Origin', 'vec3')}.xy, ${c.in('Time', 'float')}, ${c.in('Density', 'float')}, ${c.in('Drift', 'float')}, ${c.in('Height', 'float')}, ${c.in('Width', 'float')})`,
      };
    },
  }),
  def({
    type: 'fx.campground',
    category: 'effect',
    title: 'Campfire Ground',
    keywords: ['ground', 'logs', 'embers', 'coals', 'firewood', 'campfire', 'firelight'],
    description:
      'The ground around a fire, seen from the side: the pool of firelight on gritty soil below Horizon, logs leaning into the fire, and glowing embers among them (brighter as the flames die down).',
    props: [{ id: 'logs', type: 'number', label: 'Logs', default: 7 }],
    ports: {
      inputs: [
        inp('Vector', 'Vector', 'uv'),
        inp('Origin', 'Origin', '0.5, 0.3, 0'),
        inp('Time', 'Time', 0),
        inp('Intensity', 'Intensity', 1),
        inp('Horizon', 'Horizon', 0.45),
        inp('Radius', 'Radius', 0.45),
      ],
      outputs: [fo('Light', 'Light'), fo('Embers', 'Embers'), fo('Logs', 'Logs'), fo('Ground', 'Ground')],
    },
    glsl: (c) => {
      c.use('campground');
      const n = Math.round(Number(c.prop('logs')));
      const r = c.tmp('ground');
      c.line(
        `vec4 ${r} = bp_campground(${c.in('Vector', 'vec3')}.xy, ${c.in('Origin', 'vec3')}.xy, ${c.in('Time', 'float')}, ${c.in('Intensity', 'float')}, ${c.in('Horizon', 'float')}, ${c.in('Radius', 'float')}, ${f(Number.isFinite(n) ? Math.min(12, Math.max(0, n)) : 7)});`,
      );
      return { Light: `${r}.x`, Embers: `${r}.y`, Logs: `${r}.z`, Ground: `${r}.w` };
    },
  }),
  def({
    type: 'fx.splash',
    category: 'effect',
    title: 'Water Splash',
    keywords: ['water', 'drop', 'splash', 'crown', 'droplet', 'ripple', 'liquid', 'raymarch'],
    description:
      'A water drop falling onto a wet surface and splashing into a crown with spikes, throwing droplets and leaving rings, ray-marched. Feed it a Camera Ray and a Light Direction; Center is the impact point (the surface is at its y). Repeats every Cycle seconds.',
    props: [
      { id: 'cycle', type: 'number', label: 'Cycle (s)', default: 2.6 },
      { id: 'size', type: 'number', label: 'Size', default: 0.25 },
      { id: 'crown', type: 'number', label: 'Crown Height', default: 1.3 },
      { id: 'spikes', type: 'number', label: 'Spikes', default: 16 },
      { id: 'droplets', type: 'number', label: 'Droplets', default: 22 },
      { id: 'ripples', type: 'number', label: 'Ripples', default: 1 },
      { id: 'detail', type: 'number', label: 'Surface Detail', default: 1 },
    ],
    ports: {
      inputs: [
        inp('Origin', 'Origin', '0.5, 0.5, -2'),
        inp('Direction', 'Direction', '0, 0, 1'),
        inp('Light', 'Light', '0.5, 0.6, 0.6'),
        inp('Time', 'Time', 0),
        inp('Center', 'Center', '0.5, 0.25, 1.2'),
        inp('Tint', 'Water Tint', '#e6eef5'),
        inp('GroundColor', 'Ground Color', '#2a2f36'),
        inp('Sky', 'Sky Color', '0.03, 0.04, 0.055'),
        inp('LightColor', 'Light Color', '#d8e6ff'),
      ],
      outputs: [co('Color', 'Color')],
    },
    glsl: (c) => {
      c.use('splash');
      const num = (id: string, lo: number, hi: number, d: number) => {
        const v = Number(c.prop(id));
        return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d;
      };
      const shp = `vec4(${f(num('size', 0.02, 2, 0.25))}, ${f(num('crown', 0, 4, 1.3))}, ${f(Math.round(num('spikes', 3, 48, 16)))}, ${f(Math.round(num('droplets', 0, 32, 22)))})`;
      const sim = `vec3(${f(num('cycle', 0.2, 60, 2.6))}, ${f(num('ripples', 0, 4, 1))}, ${f(num('detail', 0, 4, 1))})`;
      const col = c.tmp('splash');
      c.line(
        `vec3 ${col} = bp_splash(${c.in('Origin', 'vec3')}, normalize(${c.in('Direction', 'vec3')}), normalize(${c.in('Light', 'vec3')}), ${c.in('Time', 'float')}, ${c.in('Center', 'vec3')}, ${shp}, ${sim}, ${c.in('Tint', 'vec3')}, ${c.in('GroundColor', 'vec3')}, ${c.in('Sky', 'vec3')}, ${c.in('LightColor', 'vec3')});`,
      );
      return { Color: col };
    },
  }),
  def({
    type: 'fx.umbrella',
    category: 'effect',
    title: 'Umbrella Ribs',
    keywords: ['umbrella', 'ribs', 'dome', 'canopy', 'fabric'],
    description: 'Shades a colour as the inside of an umbrella seen from below: ribs, sagging fabric panels, the hub and a dome vignette.',
    props: [
      { id: 'ribs', type: 'number', label: 'Ribs', default: 8 },
      { id: 'aspect', type: 'number', label: 'Aspect', default: 1 },
    ],
    ports: { inputs: [inp('Color', 'Color', '#808080'), inp('Vector', 'Vector', 'uv')], outputs: [co('Color', 'Color')] },
    glsl: (c) => {
      c.use('umbrella');
      const ribs = Math.round(Number(c.prop('ribs')));
      const aspect = Number(c.prop('aspect'));
      return {
        Color: `bp_umbrella(${c.in('Color', 'vec3')}, ${c.in('Vector', 'vec3')}.xy, ${f(Number.isFinite(ribs) ? Math.min(32, Math.max(3, ribs)) : 8)}, ${f(Number.isFinite(aspect) && aspect > 0 ? aspect : 1)})`,
      };
    },
  }),
  def({
    type: 'fx.border',
    category: 'effect',
    title: 'Frame Border',
    keywords: ['hairline', 'outline', 'edge', 'frame', 'projection'],
    description: 'Draws a thin line along the edges of the UV square (e.g. the outline of a projection surface).',
    ports: {
      inputs: [
        inp('Color', 'Color', '#000000'),
        inp('Vector', 'Vector', 'uv'),
        inp('Width', 'Width', 0.02),
        inp('LineColor', 'Line Color', '#ffffff'),
        inp('Brightness', 'Brightness', 1),
      ],
      outputs: [co('Color', 'Color')],
    },
    glsl: (c) => {
      const uv = c.tmp('uv');
      const w = c.tmp('w');
      const e = c.tmp('edge');
      c.line(`vec2 ${uv} = ${c.in('Vector', 'vec3')}.xy;`);
      c.line(`float ${w} = ${c.in('Width', 'float')};`);
      c.line(`float ${e} = ${w} > 0.0 ? 1.0 - smoothstep(${w} * 0.6, ${w}, min(min(${uv}.x, 1.0 - ${uv}.x), min(${uv}.y, 1.0 - ${uv}.y))) : 0.0;`);
      return { Color: `mix(${c.in('Color', 'vec3')}, ${c.in('LineColor', 'vec3')} * ${c.in('Brightness', 'float')}, ${e})` };
    },
  }),

  /* --------------------------------------------------------------- Output */
  def({
    type: 'out.material',
    category: 'output',
    title: 'Material Output',
    keywords: ['result', 'surface', 'final', 'psx', 'ps1', 'affine', 'snap'],
    description:
      'The result. Vertex Snap X / Y round vertices to a clip-space grid (PS1: 160 × 120; 0 = off). Affine Mapping 1 interpolates UVs linearly in screen space, like the PS1 (textures swim and bend on large polygons).',
    props: [
      { id: 'snapX', type: 'number', label: 'Vertex Snap X', default: 0 },
      { id: 'snapY', type: 'number', label: 'Vertex Snap Y', default: 0 },
      { id: 'affine', type: 'number', label: 'Affine Mapping', default: 0 },
    ],
    ports: {
      inputs: [inp('Color', 'Color', '#cccccc'), inp('Alpha', 'Alpha', 1), inp('Offset', 'Vertex Offset', '0,0,0'), inp('Normal', 'Normal', 'normal')],
      outputs: [],
    },
    glsl: () => ({}),
  }),
];

/** Palette order. */
export const CATEGORIES = ['input', 'texture', 'color', 'converter', 'vector', 'effect', 'output'];

/** Blender-like colours: header of a category, and the sockets. */
export const CATEGORY_COLORS: Record<string, string> = {
  input: '#8a3b3b',
  texture: '#a35f22',
  color: '#8c8a24',
  converter: '#2f6f86',
  vector: '#5252a3',
  effect: '#2e7d5b',
  output: '#9b2f2f',
};
export const SOCKET_COLORS: Record<string, string> = { number: '#a1a1a1', vec3: '#7b7bd6', color: '#d9d233', any: '#a1a1a1' };
