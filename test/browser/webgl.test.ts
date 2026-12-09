// The generated shaders compiled by a real WebGL2 driver (the unit tests only look at the text).
import { afterAll, describe, expect, it } from 'vitest';
import { NodeRegistry } from 'blueprintsjs';
import { NODES } from '../../src/nodes';
import { compile } from '../../src/compiler';
import { EXAMPLES } from '../../src/examples';
import { Preview, errorLine, nodeAtLine } from '../../src/preview';
import { threeFragment, threeVertex } from '../../src/export-three';
import { createBlueprint } from 'blueprintsjs';
import type { Blueprint } from 'blueprintsjs';

const registry = new NodeRegistry(NODES);
const canvas = Object.assign(document.createElement('canvas'), { width: 64, height: 64 });
canvas.style.cssText = 'width:64px;height:64px';
document.body.append(canvas);
const preview = new Preview(canvas, { animate: false });
afterAll(() => preview.destroy());

const single = (type: string, pin: string | undefined, props?: Record<string, unknown>): Blueprint => {
  const bp = createBlueprint({ name: 't' });
  bp.nodes = [
    { id: 'x', type, pos: [0, 0], props },
    { id: 'o', type: 'out.material', pos: [0, 0] },
  ];
  bp.links = pin ? [{ from: ['x', pin], to: ['o', 'Color'] }] : [];
  return bp;
};

const build = (bp: Blueprint) => {
  const r = compile(bp, registry);
  const res = preview.setShader(r.vertex, r.fragment, r.textures);
  return { r, res };
};

describe('real WebGL2 compile', () => {
  it.each(Object.keys(EXAMPLES))('example %s compiles and links', (name) => {
    const { res } = build(EXAMPLES[name]!());
    expect(res.ok ? '' : res.log).toBe('');
  });

  for (const def of NODES) {
    if (def.type === 'out.material') continue;
    // every option of every select setting, so each code path of the node reaches the driver
    const variants: Record<string, unknown>[] = [{}];
    for (const p of def.props || []) if (p.type === 'select') for (const o of p.options || []) variants.push({ [p.id]: o.value });
    it(`node ${def.type} (${variants.length} variant${variants.length > 1 ? 's' : ''})`, () => {
      for (const props of variants) {
        for (const out of registry.ports(def.type, props).outputs) {
          const { r, res } = build(single(def.type, out.id, props));
          expect(r.hasErrors, `${def.type} ${JSON.stringify(props)} ${out.id}`).toBe(false);
          expect(res.ok ? '' : res.log, `${def.type} ${JSON.stringify(props)} → ${out.id}`).toBe('');
        }
      }
    });
  }

  it('a GLSL error in a Custom GLSL node points back at the node', () => {
    const bp = single('cv.custom', 'v', { inputs: 'p:vec3', outputs: 'v:float', code: 'v = undefinedThing;' });
    bp.nodes[0]!.id = 'cg';
    bp.links = [{ from: ['cg', 'v'], to: ['o', 'Alpha'] }];
    const { r, res } = build(bp);
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.stage).toBe('fragment');
    const line = errorLine(res.log);
    expect(line).not.toBeNull();
    expect(nodeAtLine(r.fragment, line!)).toBe('cg');
  });

  it('three.js variants of the shaders are valid GLSL 3 with three’s prefix', () => {
    const prefixV =
      '#version 300 es\nprecision highp float;\nin vec3 position;\nin vec3 normal;\nin vec2 uv;\nuniform mat4 modelViewMatrix;\nuniform mat4 projectionMatrix;\nuniform mat3 normalMatrix;\n';
    const r = compile(EXAMPLES.finalTex!(), registry);
    const v = threeVertex(r.vertex).replace(
      /^in vec3 position;\nin vec3 normal;\nin vec2 uv;\nuniform mat4 modelViewMatrix;\nuniform mat4 projectionMatrix;\n/m,
      '',
    );
    const f = threeFragment(r.fragment).replace(/^uniform mat3 normalMatrix;\n/m, '');
    const gl = preview.gl;
    for (const [type, src] of [
      [gl.VERTEX_SHADER, prefixV + v],
      [gl.FRAGMENT_SHADER, '#version 300 es\nprecision highp float;\nuniform mat3 normalMatrix;\n' + f],
    ] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      expect(gl.getShaderInfoLog(s) || '', src.slice(0, 200)).not.toMatch(/ERROR/);
      gl.deleteShader(s);
    }
  });

  it('draws something: the noise example covers the sphere with non-transparent pixels', () => {
    const { res } = build(EXAMPLES.noise!());
    expect(res.ok).toBe(true);
    preview.set('time', 0);
    preview.render();
    const gl = preview.gl;
    const px = new Uint8Array(4);
    gl.readPixels(32, 32, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    expect(px[3]).toBeGreaterThan(200); // the centre of the canvas is on the sphere
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    expect(px[3]).toBe(0); // the corner is background
  });
});
