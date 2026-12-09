import { describe, expect, it } from 'vitest';
import { compile } from '../../src/compiler';
import { toHlsl, unityShader } from '../../src/export-unity';
import { threeModule } from '../../src/export-three';
import { psxExample } from '../../src/examples';
import { mk, registry } from '../helpers';

describe('Per Vertex (varyings)', () => {
  const bp = mk(
    [
      ['n', 'tex.noise'],
      ['pv', 'cv.pervertex', { dataType: 'float' }],
      ['o', 'out.material'],
    ],
    [
      ['n.Fac', 'pv.Value'],
      ['pv.Value', 'o.Alpha'],
    ],
  );
  const r = compile(bp, registry);
  it('computes the input in the vertex stage only and interpolates it', () => {
    expect(r.hasErrors).toBe(false);
    expect(r.vertex).toMatch(/^out float vVar_pv;$/m);
    expect(r.fragment).toMatch(/^in float vVar_pv;$/m);
    expect(r.vertex).toMatch(/vVar_pv = v_n_Fac;/);
    expect(r.vertex).toContain('bp_fbm');
    expect(r.fragment).not.toContain('bp_fbm'); // the noise is not evaluated per pixel
    expect(r.fragment).toMatch(/float v_pv_Value = vVar_pv;/);
    expect(r.parts.varyings).toEqual([{ name: 'vVar_pv', type: 'float' }]);
  });
  it('is a pass-through in the vertex stage', () => {
    const v = compile(
      mk(
        [
          ['n', 'in.value', { value: 0.3 }],
          ['pv', 'cv.pervertex'],
          ['o', 'out.material'],
        ],
        [
          ['n.Value', 'pv.Value'],
          ['pv.Value', 'o.Offset'],
        ],
      ),
      registry,
    );
    expect(v.parts.varyings).toEqual([]);
    expect(v.vertex).toMatch(/vec3 v_pv_Value = vec3\(v_n_Value\);/);
  });
  it('an unconnected Per Vertex input still compiles (its default)', () => {
    const u = compile(
      mk(
        [
          ['pv', 'cv.pervertex'],
          ['o', 'out.material'],
        ],
        [['pv.Value', 'o.Color']],
      ),
      registry,
    );
    expect(u.vertex).toMatch(/vVar_pv = vec3\(0\.0, 0\.0, 0\.0\);/);
  });
  it('Unity: a static, an interpolator, copied in vert and frag', () => {
    const { text } = unityShader(bp, registry);
    expect(text).toMatch(/static float vVar_pv;/);
    expect(text).toMatch(/float vVar_pv : TEXCOORD5;/);
    expect(text).toMatch(/o\.vVar_pv = vVar_pv;/);
    expect(text).toMatch(/vVar_pv = i\.vVar_pv;/);
  });
});

describe('Material Output: vertex snapping and affine UVs', () => {
  const plain = compile(mk([['o', 'out.material']], []), registry);
  const psx = compile(mk([['o', 'out.material', { snapX: 160, snapY: 120, affine: 1 }]], []), registry);
  const half = compile(mk([['o', 'out.material', { snapX: 64, affine: 0.5 }]], []), registry);
  it('off by default: no extra code', () => {
    expect(plain.vertex).not.toMatch(/bp_grid|vAffine/);
    expect(plain.fragment).toMatch(/#define BP_UV vUV/);
    expect(plain.parts.raster).toEqual({ snap: null, affine: 0 });
  });
  it('snaps clip-space positions to the grid and passes UV·w and w', () => {
    expect(psx.vertex).toMatch(/vec2 bp_grid = vec2\(160\.0, 120\.0\);/);
    expect(psx.vertex).toMatch(/gl_Position\.xy = floor\(bp_grid \* gl_Position\.xy \/ gl_Position\.w\) \/ bp_grid \* gl_Position\.w;/);
    expect(psx.vertex).toMatch(/vAffine = vec3\(aUV \* gl_Position\.w, gl_Position\.w\);/);
    expect(psx.fragment).toMatch(/#define BP_UV \(vAffine\.xy \/ vAffine\.z\)/);
  });
  it('one snap value is used for both axes; a partial affine blends', () => {
    expect(half.parts.raster).toEqual({ snap: [64, 64], affine: 0.5 });
    expect(half.fragment).toMatch(/#define BP_UV mix\(vUV, vAffine\.xy \/ vAffine\.z, 0\.5\)/);
  });
  it('Unity gets the same', () => {
    const { text } = unityShader(mk([['o', 'out.material', { snapX: 160, snapY: 120, affine: 1 }]], []), registry);
    expect(text).toMatch(/o\.pos\.xy = floor\(grid \* o\.pos\.xy \/ o\.pos\.w\) \/ grid \* o\.pos\.w;/);
    expect(text).toMatch(/float3 affine : TEXCOORD5;/);
    expect(text).toMatch(/g_uvwt\.xy = lerp\(i\.uvwt\.xy, i\.affine\.xy \/ i\.affine\.z, 1\);/);
  });
  it('three.js keeps them', () => {
    expect(threeModule(psx)).toMatch(/vAffine/);
  });
});

describe('PS1 helpers', () => {
  it('closest filter: texel-centre UVs from level 0; Unity uses the texel size', () => {
    const bp = mk(
      [
        ['t', 'tex.image', { texture: 'X', filter: 'closest' }],
        ['o', 'out.material'],
      ],
      [['t.Color', 'o.Color']],
    );
    expect(compile(bp, registry).fragment).toMatch(/textureLod\(uTex0, \(floor\(.*\) \+ 0\.5\) \/ t\d+_size, 0\.0\)/);
    const { text } = unityShader(bp, registry);
    expect(text).toMatch(/float4 _Tex0_TexelSize;/);
    expect(text).toMatch(/tex2Dlod\(_Tex0, float4\(/);
    expect(text).not.toMatch(/textureSize|textureLod/);
  });
  it('toHlsl rewrites textureSize and textureLod', () => {
    expect(toHlsl('vec2 s = vec2(textureSize(uTex2, 0)); vec4 c = textureLod(uTex2, uv, 0.0);')).toBe(
      'float2 s = ((float2)(_Tex2_TexelSize.zw)); float4 c = tex2Dlod(_Tex2, float4(uv, 0.0, 0.0));',
    );
  });
  it('fog reads the camera distance unless Distance is wired', () => {
    const own = compile(
      mk(
        [
          ['f', 'col.fog'],
          ['o', 'out.material'],
        ],
        [['f.Color', 'o.Color']],
      ),
      registry,
    );
    expect(own.fragment).toMatch(/length\(BP_VIEWDIR\)/);
    const wired = compile(
      mk(
        [
          ['d', 'in.value', { value: 3 }],
          ['f', 'col.fog'],
          ['o', 'out.material'],
        ],
        [
          ['d.Value', 'f.Distance'],
          ['f.Color', 'o.Color'],
        ],
      ),
      registry,
    );
    expect(wired.fragment).not.toMatch(/length\(BP_VIEWDIR\)/);
  });
  it('posterize: display space by default, linear on request', () => {
    const one = (space?: string) =>
      compile(
        mk(
          [
            ['p', 'col.posterize', space ? { space } : {}],
            ['o', 'out.material'],
          ],
          [['p.Color', 'o.Color']],
        ),
        registry,
      ).fragment;
    expect(one()).toMatch(/pow\(floor\(pow\(max\(/);
    expect(one('linear')).not.toMatch(/pow\(floor/);
  });
  it('the PSX example lights and fogs per vertex and enables snapping + affine mapping', () => {
    const r = compile(psxExample(), registry);
    expect(r.hasErrors).toBe(false);
    expect(r.parts.varyings.map((v) => v.name).sort()).toEqual(['vVar_dist', 'vVar_gouraud']);
    expect(r.parts.raster).toEqual({ snap: [160, 120], affine: 1 });
  });
});
