import { describe, expect, it } from 'vitest';
import { createBlueprint } from 'blueprintsjs';
import { NODES } from '../../src/nodes';
import { compile } from '../../src/compiler';
import { declaredBeforeUse, registry } from '../helpers';

// Every option of every select setting, through every output: the generated GLSL is well-formed
// (the browser tests additionally compile it with a real driver).
describe.each(NODES.filter((d) => d.type !== 'out.material').map((d) => [d.type, d] as const))('%s', (type, def) => {
  const variants: Record<string, unknown>[] = [{}];
  for (const p of def.props || []) if (p.type === 'select') for (const o of p.options || []) variants.push({ [p.id]: o.value });
  it.each(variants.map((v) => [JSON.stringify(v), v] as const))('props %s', (_, props) => {
    for (const out of registry.ports(type, props).outputs) {
      for (const target of ['Color', 'Offset'] as const) {
        const bp = createBlueprint({ name: 't' });
        bp.nodes = [
          { id: 'x', type, pos: [0, 0], props },
          { id: 'o', type: 'out.material', pos: [0, 0] },
        ];
        bp.links = [{ from: ['x', out.id], to: ['o', target] }];
        const r = compile(bp, registry);
        expect(r.hasErrors, `${out.id} → ${target}`).toBe(false);
        declaredBeforeUse(r.fragment);
        declaredBeforeUse(r.vertex);
        for (const src of [r.vertex, r.fragment]) {
          expect((src.match(/\(/g) || []).length).toBe((src.match(/\)/g) || []).length);
          expect(src).not.toMatch(/undefined|NaN|\[object/);
        }
      }
    }
  });
});

describe('node warnings', () => {
  const one = (type: string, props: Record<string, unknown>, pin: string, target = 'Color') => {
    const bp = createBlueprint({ name: 't' });
    bp.nodes = [
      { id: 'x', type, pos: [0, 0], props },
      { id: 'o', type: 'out.material', pos: [0, 0] },
    ];
    bp.links = [{ from: ['x', pin], to: ['o', target] }];
    return compile(bp, registry).diagnostics.map((d) => [d.code, d.warning, d.params]);
  };
  it('bad RGB colour, bad ramp stops, too few stops', () => {
    expect(one('in.rgb', { color: 'nope' }, 'Color')).toEqual([['node-warning', 'bad-color', { color: 'nope' }]]);
    expect(one('col.ramp', { stops: '0:#000, x:#fff, 1:zz' }, 'Color')).toEqual([
      ['node-warning', 'bad-stop', { stop: 'x:#fff' }],
      ['node-warning', 'bad-stop', { stop: '1:zz' }],
      ['node-warning', 'ramp-stops', undefined],
    ]);
  });
  it('derivative nodes warn in the vertex stage', () => {
    expect(one('vec.bump', {}, 'Normal', 'Offset')).toEqual([['node-warning', 'bump-vertex', undefined]]);
  });
  it('bad literal on an input and an unknown helper are reported with parameters', () => {
    expect(one('cv.math', { A: 'what' }, 'Value')).toEqual([['bad-literal', undefined, { value: 'what', pin: 'A' }]]);
    expect(one('cv.custom', { inputs: '', outputs: 'r:float', uses: 'nope', code: 'r = 1.0;' }, 'r')).toEqual([
      ['unknown-helper', undefined, { name: 'nope' }],
    ]);
  });
});

describe('ported effects', () => {
  const one = (type: string, props: Record<string, unknown>) => {
    const bp = createBlueprint({ name: 't' });
    bp.nodes = [
      { id: 'x', type, pos: [0, 0], props },
      { id: 'o', type: 'out.material', pos: [0, 0] },
    ];
    bp.links = [{ from: ['x', type === 'fx.rain' ? 'Offset' : 'Color'], to: ['o', 'Color'] }];
    return compile(bp, registry);
  };
  it('Tendril Room clamps its settings into the ranges the shader supports', () => {
    const r = one('fx.tendrils', { count: 99, baseRadius: -1, reflection: 7, grow: 0 });
    expect(r.fragment).toMatch(/bp_tendril_room\(.*vec4\(16\.0, 0\.001, 0\.012, 0\.0\)/);
    expect(r.fragment).toMatch(/vec3\(0\.01, 0\.15, 0\.3\)/); // grow fraction ≥ 0.01
    expect(r.fragment).toMatch(/vec4\(0\.38, 0\.95, 1\.0, 0\.45\)/); // reflection ≤ 1
  });
  it('Rain Drops: flow and aspect reach the helper; bad aspect falls back to 1', () => {
    expect(one('fx.rain', { flow: 'radial', aspect: 1.5 }).fragment).toMatch(/bp_rain\([^;]*, 1\.5, 1\.0\);/);
    expect(one('fx.rain', { aspect: -3 }).fragment).toMatch(/bp_rain\([^;]*, 1\.0, 0\.0\);/);
  });
  it('Umbrella Ribs keeps the rib count in 3..32', () => {
    expect(one('fx.umbrella', { ribs: 100 }).fragment).toMatch(/bp_umbrella\([^;]*, 32\.0, 1\.0\)/);
    expect(one('fx.umbrella', { ribs: 1 }).fragment).toMatch(/bp_umbrella\([^;]*, 3\.0, 1\.0\)/);
  });
});

describe('Time frame rate', () => {
  const t = (props: Record<string, unknown>) => {
    const bp = createBlueprint({ name: 't' });
    bp.nodes = [
      { id: 'x', type: 'in.time', pos: [0, 0], props },
      { id: 'o', type: 'out.material', pos: [0, 0] },
    ];
    bp.links = [{ from: ['x', 'Time'], to: ['o', 'Alpha'] }];
    return compile(bp, registry).fragment;
  };
  it('steps the time when Frame Rate > 0, smooth otherwise', () => {
    expect(t({ fps: 12 })).toMatch(/float v_x_Time = \(floor\(uTime \* 12\.0\) \/ 12\.0\);/);
    expect(t({})).toMatch(/float v_x_Time = uTime;/);
    expect(t({ fps: -3 })).toMatch(/float v_x_Time = uTime;/);
  });
});
