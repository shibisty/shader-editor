// Blueprint graph (blueprintsjs JSON) → GLSL ES 3.00 fragment shader.
//
// The graph is pure data flow. Node behaviour lives in `def.glsl(c)` (see nodes.js): it asks for
// inputs through `c.in(pin, 'float' | 'vec3')` (wire source or inline literal, converted to the
// type) and returns a map `outputPin → GLSL expression`. Only outputs that something reads are
// declared, and every node is emitted once, so shared sub-graphs are not computed twice.
import type { Blueprint, NodeDef, NodeInstance, NodeRegistry } from 'blueprintsjs';
import { resolveHelpers, HELPERS } from './glsl-lib';
import { format } from './i18n/format';
import en from './i18n/en.json';
import type {
  CompileOptions,
  CompileResult,
  RasterSettings,
  Diagnostic,
  DiagnosticCode,
  DiagnosticParams,
  GlslContext,
  GlslOutputs,
  GlType,
  NodeWarningCode,
  Severity,
  ShaderNodeDef,
  ShaderStage,
} from './types';

/** English text of a diagnostic (the UI translates from `code` / `warning` and `params`). */
export function diagnosticMessage(code: DiagnosticCode, params: DiagnosticParams = {}, warning?: NodeWarningCode): string {
  const dict = en as Record<string, string>;
  const key = code === 'node-warning' && warning ? `warn.${warning}` : `diag.${code}`;
  return format(dict[key] ?? key, params);
}

/** Pin type → GLSL type. Input pins are `any`: their type comes from the wire / the literal. */
export const GL_TYPE: Record<string, GlType> = { number: 'float', vec3: 'vec3', color: 'vec3' };

/** Node type whose input is computed per vertex and interpolated for the fragment stage (a varying). */
export const PER_VERTEX = 'cv.pervertex';
/** Name of the varying a Per Vertex node writes. */
export const varyingName = (nodeId: string): string => `vVar_${ident(nodeId)}`;

export const ident = (s: unknown): string => String(s).replace(/[^A-Za-z0-9_]/g, '_');

/** GLSL float literal. */
export function f(n: unknown): string {
  const x = Number(n);
  if (!Number.isFinite(x)) return '0.0';
  let s = String(+x.toFixed(7));
  if (/e/i.test(s)) s = x.toFixed(9);
  return s.includes('.') ? s : s + '.0';
}

const srgbToLinear = (c: number): number => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

/** Parses text typed on an unconnected input. Hex colours are sRGB, plain numbers are linear. */
export interface Literal {
  type: GlType;
  expr: string;
}

export function parseLiteral(value: unknown): Literal | null {
  if (typeof value === 'number') return Number.isFinite(value) ? { type: 'float', expr: f(value) } : null;
  if (typeof value === 'boolean') return { type: 'float', expr: value ? '1.0' : '0.0' };
  if (typeof value !== 'string') return null;
  const s = value.trim().toLowerCase();
  if (!s) return null;
  if (s === 'uv') return { type: 'vec3', expr: 'vec3(BP_UV, 0.0)' };
  if (s === 'pos' || s === 'position' || s === 'object') return { type: 'vec3', expr: 'BP_POS' };
  if (s === 'normal') return { type: 'vec3', expr: 'normalize(BP_NORMAL)' };
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(s);
  if (hex) {
    let h = hex[1]!;
    if (h.length === 3)
      h = h
        .split('')
        .map((ch) => ch + ch)
        .join('');
    const rgb = [0, 2, 4].map((i) => srgbToLinear(parseInt(h.slice(i, i + 2), 16) / 255));
    return { type: 'vec3', expr: `vec3(${rgb.map((v) => f(+v.toFixed(5))).join(', ')})` };
  }
  const parts = s.split(/[\s,;]+/).filter(Boolean);
  if (parts.length && parts.length <= 3 && parts.every((p) => p !== '' && Number.isFinite(Number(p)))) {
    const n = parts.map(Number);
    if (n.length === 1) return { type: 'float', expr: f(n[0]) };
    while (n.length < 3) n.push(0);
    return { type: 'vec3', expr: `vec3(${n.map(f).join(', ')})` };
  }
  return null;
}

/** Converts an expression between GLSL types (float splats, vec3 averages). */
export function coerce(expr: string, from: GlType, to: GlType): string {
  if (from === to) return expr;
  if (from === 'float' && to === 'vec3') return `vec3(${expr})`;
  if (from === 'vec3' && to === 'float') return `dot(${expr}, vec3(1.0 / 3.0))`;
  return expr;
}

const zero = (t: GlType): string => (t === 'vec3' ? 'vec3(0.0)' : '0.0');

/**
 * Compiles a blueprint to a GLSL ES 3.00 shader pair.
 * `options.target`: 'web' (default) or 'unity' (images are sampled as Unity delivers them).
 */
export function compile(bp: Blueprint, registry: NodeRegistry, options: CompileOptions = {}): CompileResult {
  const diagnostics: Diagnostic[] = [];
  const seen = new Set<string>();
  const report = (severity: Severity, code: DiagnosticCode, params: DiagnosticParams, nodeId: string | undefined, warning?: NodeWarningCode) => {
    const message = diagnosticMessage(code, params, warning);
    const k = `${code}|${nodeId || ''}|${message}`;
    if (seen.has(k)) return;
    seen.add(k);
    const d: Diagnostic = { severity, code, message, nodeId };
    if (warning) d.warning = warning;
    if (Object.keys(params).length) d.params = params;
    diagnostics.push(d);
  };
  const nodes = new Map<string, NodeInstance>(bp.nodes.map((n) => [n.id, n]));
  const incoming = new Map<string, [string, string]>();
  for (const l of bp.links) {
    if (nodes.has(l.from[0]) && nodes.has(l.to[0])) incoming.set(`${l.to[0]}\0${l.to[1]}`, l.from);
  }

  const outputs = bp.nodes.filter((n) => n.type === 'out.material' && !n.disabled);
  if (!outputs.length) report('error', 'no-output', {}, undefined);
  if (outputs.length > 1) report('warning', 'many-outputs', {}, outputs[1]!.id);
  const root = outputs[0];

  const varName = (id: string, pin: string): string => `v_${ident(id)}_${ident(pin)}`;
  const pinGlType = (node: NodeInstance | undefined, side: 'in' | 'out', pinId: string): GlType => {
    const p = node && registry.pin(node, side, pinId);
    return p ? GL_TYPE[p.type] || 'float' : 'float';
  };
  // Texture names → sampler index (shared by both stages): `uTex0`, `uTex1`, …
  const texIndex = new Map<string, number>();
  const texId = (name: string): number => {
    let i = texIndex.get(name);
    if (i == null) texIndex.set(name, (i = texIndex.size));
    return i;
  };
  const samplerDecl = (set: Set<number>): string =>
    [...set]
      .sort((a, b) => a - b)
      .map((i) => `uniform sampler2D uTex${i};`)
      .join('\n');
  const titleOf = (def: NodeDef | undefined, node: NodeInstance): string =>
    node.title || (def ? (options.title ? options.title(def, node) : def.title) : node.type);

  /**
   * Emits what feeds the given inputs of the Material Output: reachable nodes in dependency
   * order, declaring only the outputs that are read. Fragment and vertex stages run separately.
   */
  function stage(pinIds: string[], stageName: ShaderStage, extraRoots: [string, string][] = []) {
    const order: string[] = [];
    const done = new Set<string>();
    const visiting = new Set<string>();
    const used = new Set<string>();
    const cut = new Set<string>(); // wires removed because they close a cycle
    const helpers = new Set<string>();
    const samplers = new Set<number>();
    const functions = new Map<string, string>();
    const lines: string[] = [];
    /** Per Vertex nodes the fragment stage reads (their inputs are computed in the vertex stage). */
    const varyings: string[] = [];
    let tmpCounter = 0;

    const visit = (id: string): void => {
      if (done.has(id)) return;
      visiting.add(id);
      const node = nodes.get(id)!;
      if (stageName === 'fragment' && node.type === PER_VERTEX && !node.disabled) {
        // the fragment stage only reads the interpolated value: the inputs belong to the vertex stage
        visiting.delete(id);
        done.add(id);
        order.push(id);
        varyings.push(id);
        return;
      }
      for (const pin of registry.ports(node).inputs) {
        const key = `${id}\0${pin.id}`;
        const src = incoming.get(key);
        if (!src) continue;
        if (visiting.has(src[0])) {
          cut.add(key);
          report('error', 'cycle', {}, id);
          continue;
        }
        used.add(`${src[0]}\0${src[1]}`);
        visit(src[0]);
      }
      visiting.delete(id);
      done.add(id);
      order.push(id);
    };
    const roots: [string, string][] = [...(root ? pinIds.map((pin): [string, string] => [root.id, pin]) : []), ...extraRoots];
    for (const [nodeId, pin] of roots) {
      const src = incoming.get(`${nodeId}\0${pin}`);
      if (!src) continue;
      used.add(`${src[0]}\0${src[1]}`);
      visit(src[0]);
    }

    const makeContext = (node: NodeInstance, body: string[]): GlslContext => {
      const def = registry.get(node.type);
      const ports = registry.ports(node);
      return {
        node,
        f,
        stage: stageName,
        target: options.target || 'web',
        prop(id: string): unknown {
          if (node.props && id in node.props) return node.props[id];
          const pd = def && (def.props || []).find((p) => p.id === id);
          return pd ? pd.default : undefined;
        },
        /** GLSL expression of an input converted to `type` ('float' | 'vec3'). */
        in(pinId: string, type: GlType = 'float'): string {
          const pin = ports.inputs.find((p) => p.id === pinId);
          const key = `${node.id}\0${pinId}`;
          const src = incoming.get(key);
          if (src && !cut.has(key)) {
            return coerce(varName(src[0], src[1]), pinGlType(nodes.get(src[0]), 'out', src[1]), type);
          }
          const raw = node.props && pinId in node.props ? node.props[pinId] : pin && pin.default;
          const lit = parseLiteral(raw);
          if (!lit) {
            if (raw != null && String(raw).trim() !== '') report('warning', 'bad-literal', { value: String(raw), pin: (pin && pin.label) || pinId }, node.id);
            return zero(type);
          }
          return coerce(lit.expr, lit.type, type);
        },
        linked: (pinId: string): boolean => incoming.has(`${node.id}\0${pinId}`) && !cut.has(`${node.id}\0${pinId}`),
        use(name: string): void {
          if (!HELPERS[name]) report('error', 'unknown-helper', { name }, node.id);
          helpers.add(name);
        },
        /** Sampler uniform name for an image of the texture library. */
        texture(name: string): string {
          const i = texId(String(name));
          samplers.add(i);
          return `uTex${i}`;
        },
        /** Adds a GLSL function definition (once per name) before the stage's main function. */
        fn(name: string, code: string): void {
          functions.set(name, code);
        },
        line: (code: string): void => void body.push(code),
        tmp: (hint = 't'): string => `t${tmpCounter++}_${ident(hint)}`,
        warn: (code: NodeWarningCode, params: DiagnosticParams = {}): void => report('warning', 'node-warning', params, node.id, code),
      };
    };

    for (const id of order) {
      const node = nodes.get(id)!;
      const def = registry.get(node.type) as ShaderNodeDef | undefined;
      const title = titleOf(def, node);
      const ports = def ? registry.ports(node) : { inputs: [], outputs: [] };
      const body: string[] = [];
      let result: GlslOutputs = {};
      if (!def) {
        report('error', 'unknown-node', { type: node.type }, id);
      } else if (node.disabled) {
        /* muted: every output reads as zero */
      } else if (typeof def.glsl !== 'function') {
        report('warning', 'no-glsl', { title }, id);
      } else {
        try {
          result = def.glsl(makeContext(node, body)) || {};
        } catch (e) {
          report('error', 'compile-error', { title, error: e instanceof Error ? e.message : String(e) }, id);
          body.length = 0;
          result = {};
        }
      }
      const decl: string[] = [];
      for (const pin of ports.outputs) {
        if (!used.has(`${id}\0${pin.id}`)) continue;
        const t = GL_TYPE[pin.type] || 'float';
        decl.push(`${t} ${varName(id, pin.id)} = ${result[pin.id] != null ? result[pin.id] : zero(t)};`);
      }
      if (!body.length && !decl.length) continue;
      lines.push(`  // ${id} · ${title}`);
      [...body, ...decl].forEach((l) => lines.push('  ' + l));
    }
    return {
      lines,
      helpers,
      samplers,
      functions,
      varyings,
      ctx: root ? makeContext(root, []) : null,
      contextOf: (node: NodeInstance) => makeContext(node, []),
    };
  }

  // ---- fragment stage: Color + Alpha
  const fs = stage(['Color', 'Alpha', 'Normal'], 'fragment');
  let ret = 'return vec4(0.0, 0.0, 0.0, 1.0);';
  if (root && fs.ctx) {
    fs.lines.push(`  // ${root.id} · ${titleOf(registry.get(root.type), root)}`);
    fs.lines.push(`  bp_normal_out = ${fs.ctx.in('Normal', 'vec3')};`);
    ret = `return vec4(${fs.ctx.in('Color', 'vec3')}, clamp(${fs.ctx.in('Alpha', 'float')}, 0.0, 1.0));`;
  }
  const fragHelpers = resolveHelpers(fs.helpers)
    .map((n) => HELPERS[n]!.code)
    .join('\n\n');

  // ---- vertex stage: Vertex Offset, and the inputs of the Per Vertex nodes the fragment stage reads
  const varyingNodes = fs.varyings.map((id) => nodes.get(id)!);
  const varyingType = (n: NodeInstance): GlType => pinGlType(n, 'out', 'Value');
  const vs = stage(
    ['Offset'],
    'vertex',
    varyingNodes.map((n): [string, string] => [n.id, 'Value']),
  );
  for (const n of varyingNodes) {
    vs.lines.push(`  // ${n.id} · ${titleOf(registry.get(n.type), n)} (per vertex)`);
    vs.lines.push(`  ${varyingName(n.id)} = ${vs.contextOf(n).in('Value', varyingType(n))};`);
  }
  const varyings = varyingNodes.map((n) => ({ name: varyingName(n.id), type: varyingType(n) }));
  const varyingDecl = (q: 'in' | 'out'): string => varyings.map((v) => `${q} ${v.type} ${v.name};`).join('\n');
  const offset = root && vs.ctx ? vs.ctx.in('Offset', 'vec3') : 'vec3(0.0)';

  // ---- Material Output settings: PS1-style vertex snapping and affine texture mapping
  const num = (v: unknown, lo: number, hi: number): number => {
    const x = Number(v);
    return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : 0;
  };
  const rootProp = (id: string): unknown => (root && fs.ctx ? fs.ctx.prop(id) : undefined);
  const snapX = num(rootProp('snapX'), 0, 4096);
  const snapY = num(rootProp('snapY'), 0, 4096);
  const raster: RasterSettings = {
    snap: snapX > 0 || snapY > 0 ? [snapX || snapY, snapY || snapX] : null,
    affine: num(rootProp('affine'), 0, 1),
  };
  const vertHelpers = resolveHelpers(vs.helpers)
    .map((n) => HELPERS[n]!.code)
    .join('\n\n');
  const fnText = (st: { functions: Map<string, string> }): string => (st.functions.size ? `\n${[...st.functions.values()].join('\n\n')}\n` : '');

  const vertex = `#version 300 es
precision highp float;
precision highp sampler2D;

in vec3 aPos;
in vec3 aNormal;
in vec2 aUV;

uniform mat4 uMVP;
uniform mat4 uModelView;
uniform float uTime;
${samplerDecl(vs.samplers)}

out vec2 vUV;
out vec3 vPos;
out vec3 vNormal;
out vec3 vNormalV;
out vec3 vViewDir;
${raster.affine > 0 ? 'out vec3 vAffine; // UV · w and w: their ratio interpolates linearly in screen space (affine mapping)\n' : ''}${varyingDecl('out') ? varyingDecl('out') + '\n' : ''}
#define BP_UV aUV
#define BP_POS aPos
#define BP_NORMAL aNormal
#define BP_NORMALV (mat3(uModelView) * aNormal)
#define BP_VIEWDIR (-(uModelView * vec4(aPos, 1.0)).xyz)
#define BP_UVWT vec4(BP_UV, 0.0, 0.0)
#define BP_VCOLOR vec4(1.0)
${vertHelpers ? '\n' + vertHelpers + '\n' : ''}${fnText(vs)}
vec3 bp_vertex_offset() {
${vs.lines.join('\n')}
  return ${offset};
}

void main() {
  vec3 pos = aPos + bp_vertex_offset();
  vUV = aUV;
  vPos = aPos;
  vNormal = aNormal;
  vNormalV = mat3(uModelView) * aNormal;
  vViewDir = -(uModelView * vec4(pos, 1.0)).xyz;
  gl_Position = uMVP * vec4(pos, 1.0);${
    raster.snap
      ? `
  // PS1-style vertex snapping to a ${raster.snap[0]} × ${raster.snap[1]} grid per clip-space unit
  vec2 bp_grid = vec2(${f(raster.snap[0])}, ${f(raster.snap[1])});
  gl_Position.xy = floor(bp_grid * gl_Position.xy / gl_Position.w) / bp_grid * gl_Position.w;`
      : ''
  }${raster.affine > 0 ? '\n  vAffine = vec3(aUV * gl_Position.w, gl_Position.w);' : ''}
}
`;

  const fragment = `#version 300 es
precision highp float;
precision highp sampler2D;

in vec2 vUV;
in vec3 vPos;
in vec3 vNormal;
in vec3 vNormalV;
in vec3 vViewDir;
${raster.affine > 0 ? 'in vec3 vAffine;\n' : ''}${varyingDecl('in') ? varyingDecl('in') + '\n' : ''}
uniform float uTime;
uniform float uLit;
uniform float uSRGB;
uniform mat3 uNormalMat;
${samplerDecl(fs.samplers)}

out vec4 fragColor;

#define BP_UV ${raster.affine >= 1 ? '(vAffine.xy / vAffine.z)' : raster.affine > 0 ? `mix(vUV, vAffine.xy / vAffine.z, ${f(raster.affine)})` : 'vUV'}
#define BP_POS vPos
#define BP_NORMAL vNormal
#define BP_NORMALV vNormalV
#define BP_VIEWDIR vViewDir
#define BP_UVWT vec4(BP_UV, 0.0, 0.0)
#define BP_VCOLOR vec4(1.0)
${fragHelpers ? '\n' + fragHelpers + '\n' : ''}${fnText(fs)}
vec3 bp_normal_out = vec3(0.0, 0.0, 1.0); // object-space normal chosen by the graph

vec4 bp_surface() {
${fs.lines.join('\n')}
  ${ret}
}

void main() {
  vec4 s = bp_surface();
  vec3 col = s.rgb;
  if (uLit > 0.5) {
    vec3 L = normalize(vec3(0.5, 0.8, 0.6));
    col *= 0.35 + 0.65 * max(dot(normalize(uNormalMat * bp_normal_out), L), 0.0);
  }
  if (uSRGB > 0.5) col = pow(max(col, vec3(0.0)), vec3(1.0 / 2.2));
  fragColor = vec4(col, s.a);
}
`;
  // raw GLSL pieces, for exporters that build their own shader around them (Unity)
  const parts: CompileResult['parts'] = {
    vertex: { helpers: [...vs.helpers], functions: [...vs.functions.values()], lines: vs.lines, offset },
    fragment: { helpers: [...fs.helpers], functions: [...fs.functions.values()], lines: fs.lines, ret },
    varyings,
    raster,
  };
  return { vertex, fragment, parts, textures: [...texIndex.keys()], diagnostics, hasErrors: diagnostics.some((d) => d.severity === 'error') };
}
