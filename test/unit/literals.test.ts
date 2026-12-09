import { describe, expect, it } from 'vitest';
import { coerce, f, ident, parseLiteral } from '../../src/compiler';
import { parsePins } from '../../src/nodes';
import { resolveHelpers, HELPERS } from '../../src/glsl-lib';

describe('f (GLSL float literal)', () => {
  it.each([
    [0, '0.0'],
    [1, '1.0'],
    [-2, '-2.0'],
    [0.5, '0.5'],
    ['3', '3.0'],
    [1 / 3, '0.3333333'],
  ])('%s → %s', (n, s) => expect(f(n)).toBe(s));
  it('non-finite and junk read as 0.0', () => {
    for (const v of [NaN, Infinity, 'x', undefined, {}]) expect(f(v)).toBe('0.0');
  });
  it('tiny numbers never use exponent notation (invalid in GLSL ES)', () => {
    for (const v of [1e-7, 1e-9, -2.5e-8]) expect(f(v)).toMatch(/^-?\d+\.\d+$/);
  });
});

describe('parseLiteral', () => {
  it('numbers and booleans are floats', () => {
    expect(parseLiteral(0.25)).toEqual({ type: 'float', expr: '0.25' });
    expect(parseLiteral(' 2 ')).toEqual({ type: 'float', expr: '2.0' });
    expect(parseLiteral(true)).toEqual({ type: 'float', expr: '1.0' });
  });
  it('2–3 numbers are a vector (missing components are 0)', () => {
    expect(parseLiteral('1, 0.5')).toEqual({ type: 'vec3', expr: 'vec3(1.0, 0.5, 0.0)' });
    expect(parseLiteral('1 2 3')).toEqual({ type: 'vec3', expr: 'vec3(1.0, 2.0, 3.0)' });
    expect(parseLiteral('1;2;3')).toEqual({ type: 'vec3', expr: 'vec3(1.0, 2.0, 3.0)' });
  });
  it('hex colours are sRGB and become linear', () => {
    expect(parseLiteral('#ffffff')).toEqual({ type: 'vec3', expr: 'vec3(1.0, 1.0, 1.0)' });
    expect(parseLiteral('#000')).toEqual({ type: 'vec3', expr: 'vec3(0.0, 0.0, 0.0)' });
    const mid = parseLiteral('#808080')!;
    expect(Number(/vec3\(([\d.]+)/.exec(mid.expr)![1])).toBeCloseTo(0.21586, 4);
  });
  it('keywords map to stage macros', () => {
    expect(parseLiteral('UV')?.expr).toBe('vec3(BP_UV, 0.0)');
    expect(parseLiteral('position')?.expr).toBe('BP_POS');
    expect(parseLiteral('normal')?.expr).toBe('normalize(BP_NORMAL)');
  });
  it('rejects junk', () => {
    for (const v of ['', '  ', 'abc', '#12', '#gggggg', '1,2,3,4', NaN, null, undefined, {}, []]) expect(parseLiteral(v)).toBeNull();
  });
});

describe('coerce / ident', () => {
  it('splats and averages', () => {
    expect(coerce('x', 'float', 'vec3')).toBe('vec3(x)');
    expect(coerce('v', 'vec3', 'float')).toBe('dot(v, vec3(1.0 / 3.0))');
    expect(coerce('v', 'vec3', 'vec3')).toBe('v');
  });
  it('ident keeps only GLSL identifier characters', () => {
    expect(ident('a-b.c d')).toBe('a_b_c_d');
    expect(ident('узел')).toBe('____');
  });
});

describe('parsePins (Custom GLSL)', () => {
  it('reads name:type lists', () => {
    expect(parsePins('a:float, b : vec3,c:color').map((p) => [p.id, p.pinType, p.gl])).toEqual([
      ['a', 'number', 'float'],
      ['b', 'vec3', 'vec3'],
      ['c', 'color', 'vec3'],
    ]);
  });
  it('reports keywords, reserved prefixes, unknown types and duplicates with a code', () => {
    const bad: unknown[] = [];
    const pins = parsePins('float:float, gl_x:float, bp_y:float, a__b:float, x:vec4, ok:float, ok:float, 1x:float', (code, params) =>
      bad.push([code, params.pin]),
    );
    expect(pins.map((p) => p.id)).toEqual(['ok']);
    expect(bad).toEqual([
      ['bad-pin', 'float:float'],
      ['bad-pin', 'gl_x:float'],
      ['bad-pin', 'bp_y:float'],
      ['bad-pin', 'a__b:float'],
      ['bad-pin', 'x:vec4'],
      ['bad-pin', 'ok:float'],
      ['bad-pin', '1x:float'],
    ]);
  });
  it('keeps at most 8 pins; empty input is no pins', () => {
    expect(parsePins(Array.from({ length: 12 }, (_, i) => `p${i}:float`).join(','))).toHaveLength(8);
    expect(parsePins('')).toEqual([]);
    expect(parsePins(null)).toEqual([]);
  });
});

describe('resolveHelpers', () => {
  it('puts dependencies first and emits each helper once', () => {
    const order = resolveHelpers(['fbm', 'vnoise', 'fbm']);
    expect(new Set(order).size).toBe(order.length);
    expect(order.indexOf('vnoise')).toBeLessThan(order.indexOf('fbm'));
  });
  it('every declared dependency exists, and unknown names are skipped', () => {
    for (const [name, h] of Object.entries(HELPERS)) for (const d of h.deps || []) expect(HELPERS, `${name} → ${d}`).toHaveProperty(d);
    expect(resolveHelpers(['nope'])).toEqual([]);
  });
});
