import { describe, expect, it } from 'vitest';
import { toHlsl, unityShader } from '../../src/export-unity';
import { threeFragment, threeModule, threeVertex } from '../../src/export-three';
import { compile } from '../../src/compiler';
import { mk, registry } from '../helpers';

describe('toHlsl', () => {
  it('rewrites nested calls inside arguments', () => {
    expect(toHlsl('mix(vec3(0.0), texture(uTex0, vec2(mod(a, 2.0), 0.0)).rgb, 0.5)')).toBe(
      'lerp(((float3)(0.0)), tex2D(_Tex0, float2(bp_mod(a, 2.0), 0.0)).rgb, 0.5)',
    );
  });
  it('leaves identifiers that only contain the names alone', () => {
    expect(toHlsl('float vec3x = mixer + fractal + texture2;')).toBe('float vec3x = mixer + fractal + texture2;');
  });
  it('throws on unbalanced parentheses', () => {
    expect(() => toHlsl('vec3(1.0, (2.0')).toThrow(/Unbalanced/);
  });
});

describe('unityShader', () => {
  it('sanitises the shader name and texture labels', () => {
    const bp = mk(
      [
        ['i', 'tex.image', { texture: 'my "tex"' }],
        ['o', 'out.material'],
      ],
      [['i.Color', 'o.Color']],
    );
    bp.name = 'a/b"c';
    const { text } = unityShader(bp, registry);
    expect(text).toMatch(/Shader "ShaderBlueprints\/a-b-c"/);
    expect(text).toMatch(/_Tex0 \("my 'tex'", 2D\)/);
  });
  it('passes compiler diagnostics through', () => {
    expect(unityShader(mk([], []), registry).diagnostics.map((d) => d.code)).toEqual(['no-output']);
  });
});

describe('three.js export', () => {
  const r = compile(mk([['o', 'out.material']], []), registry);
  it('without textures: no sampler uniforms, says so in the doc comment', () => {
    const code = threeModule(r);
    expect(code).not.toMatch(/uTex0/);
    expect(code).toMatch(/this shader uses none/);
  });
  it('escapes template-literal syntax in node titles', () => {
    const bp = mk(
      [
        ['v', 'in.value'],
        ['o', 'out.material'],
      ],
      [['v.Value', 'o.Alpha']],
    );
    bp.nodes[0]!.title = 'cost ${x} `y` \\z Ж';
    const code = threeModule(compile(bp, registry));
    expect(code).toContain('cost \\${x} \\`y\\` \\\\z ?');
    expect(() => new Function(code.replace(/^import .*$/m, '').replace(/export /g, ''))).not.toThrow();
  });
  it('maps preview names onto three.js built-ins', () => {
    expect(threeVertex(r.vertex)).toMatch(/#define aPos position/);
    expect(threeFragment(r.fragment)).toMatch(/uniform mat3 normalMatrix;/);
  });
});
