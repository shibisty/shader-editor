import { test } from 'vitest';
import assert from 'node:assert/strict';
import { compile, parsePins, threeFragment, threeModule, threeVertex, unityShader } from '@blueprintsjs/shader';
import { declaredBeforeUse, mk, registry } from '../helpers';

test('fire flow example compiles cleanly and animates with time', async () => {
  const { fireFlowExample, noiseExample } = await import('../../src/examples');
  for (const make of [fireFlowExample, noiseExample]) {
    const r = compile(make(), registry);
    assert.deepEqual(r.diagnostics, []);
    declaredBeforeUse(r.fragment);
  }
  const r = compile(fireFlowExample(), registry);
  assert.equal((r.fragment.match(/bp_fbm\(/g) || []).length, 3); // helper definition + two noises
  assert.match(r.fragment, /uTime/);
  assert.match(r.fragment, /Panner 1/);
});

test('final fire flow: both stages, groups, no diagnostics', async () => {
  const { fireFlowFinalExample } = await import('../../src/examples');
  const bp = fireFlowFinalExample();
  assert.equal(bp.comments?.length, 3);
  const r = compile(bp, registry);
  assert.deepEqual(r.diagnostics, []);
  declaredBeforeUse(r.fragment);
  declaredBeforeUse(r.vertex);
  // vertex stage: only the wave chain, ending in the offset
  assert.match(r.vertex, /vec3 bp_vertex_offset\(\) \{/);
  assert.match(r.vertex, /sin\(/);
  assert.match(r.vertex, /return v_appendW_Vector;/);
  assert.doesNotMatch(r.vertex, /bp_fbm\(v|v_b1noise/);
  // fragment stage: noises, border, no wave nodes
  assert.match(r.fragment, /v_b1noise_Fac/);
  assert.match(r.fragment, /smoothstep\(/);
  assert.doesNotMatch(r.fragment, /v_appendW|v_waveMap/);
  assert.match(r.fragment, /return vec4\(v_mulEm_Result, clamp\(v_sat_Value, 0\.0, 1\.0\)\);/);
  // every macro used is defined in its stage
  for (const [src, name] of [
    [r.vertex, 'vertex'],
    [r.fragment, 'fragment'],
  ] as const) {
    for (const m of new Set(src.match(/\bBP_[A-Z]+\b/g) || [])) assert.match(src, new RegExp(`#define ${m}\\b`), `${m} in ${name}`);
    assert.equal((src.match(/\{/g) || []).length, (src.match(/\}/g) || []).length, `braces in ${name}`);
  }
});

test('textured final example uses the library images; generators tile', async () => {
  const { fireFlowFinalExample } = await import('../../src/examples');
  const { fbmAt } = await import('../../src/textures');
  const r = compile(fireFlowFinalExample({ textures: true }), registry);
  assert.deepEqual(r.diagnostics, []);
  assert.deepEqual(r.textures, ['FbmNoiseBright', 'BWGradient']); // fragment stage first, then the vertex waves
  declaredBeforeUse(r.fragment);
  declaredBeforeUse(r.vertex);
  assert.match(r.vertex, /uniform sampler2D uTex1;/);
  assert.match(r.fragment, /uniform sampler2D uTex0;/);
  // seamless: the pixel after the last one is the first one
  for (const y of [0, 17, 100]) assert.ok(Math.abs(fbmAt(256, y, 256) - fbmAt(0, y, 256)) < 1e-9);
  for (const x of [0, 33, 200]) assert.ok(Math.abs(fbmAt(x, 256, 256) - fbmAt(x, 0, 256)) < 1e-9);
  let min = 1,
    max = 0;
  for (let i = 0; i < 4000; i++) {
    const v = fbmAt((i * 7) % 256, (i * 13) % 256, 256);
    min = Math.min(min, v);
    max = Math.max(max, v);
  }
  assert.ok(min >= 0 && max <= 1 && max - min > 0.5, `range ${min}..${max}`);
});

test('normal map / bump feed the output normal; vertex stage warns', async () => {
  const { normalMapExample, bumpExample } = await import('../../src/examples');
  for (const make of [normalMapExample, bumpExample]) {
    const r = compile(make(), registry);
    assert.deepEqual(r.diagnostics, []);
    declaredBeforeUse(r.fragment);
    assert.match(r.fragment, /bp_normal_out = v_(nm|bump)_Normal;/);
    assert.match(r.fragment, /normalize\(uNormalMat \* bp_normal_out\)/);
  }
  assert.match(compile(normalMapExample(), registry).fragment, /vec3 bp_normalmap\(/);
  assert.match(compile(bumpExample(), registry).fragment, /vec3 bp_bump\(/);
  // default output normal is the mesh normal
  assert.match(compile(mk([['o', 'out.material']], []), registry).fragment, /bp_normal_out = normalize\(BP_NORMAL\);/);
  // a derivative-based node in the vertex stage is reported, not emitted
  const bad = mk(
    [
      ['n', 'vec.normalmap'],
      ['o', 'out.material'],
    ],
    [['n.Normal', 'o.Offset']],
  );
  const r = compile(bad, registry);
  assert.ok(r.diagnostics.some((d) => d.code === 'node-warning' && d.nodeId === 'n'));
  assert.doesNotMatch(r.vertex, /dFdx/);
});

test('three.js export is a valid module with three-compatible shaders', async () => {
  const { fireFlowFinalExample } = await import('../../src/examples');
  const { writeFileSync, mkdtempSync } = await import('node:fs');
  const { execFileSync } = await import('node:child_process');
  const { tmpdir } = await import('node:os');
  const r = compile(fireFlowFinalExample({ textures: true }), registry);
  const code = threeModule(r);
  const v = threeVertex(r.vertex),
    f = threeFragment(r.fragment);
  for (const src of [v, f]) assert.doesNotMatch(src, /#version/);
  assert.match(v, /#define uMVP \(projectionMatrix \* modelViewMatrix\)/);
  assert.doesNotMatch(v, /^uniform mat4 uMVP;/m);
  assert.match(f, /#define uNormalMat normalMatrix/);
  assert.doesNotMatch(f, /^uniform mat3 uNormalMat;/m);
  assert.match(code, /uTex0: \{ value: pick\("FbmNoiseBright"\) \}/);
  assert.match(code, /uTex1: \{ value: pick\("BWGradient"\) \}/);
  const file = `${mkdtempSync(`${tmpdir()}/bp-`)}/shader-material.mjs`;
  writeFileSync(file, code);
  execFileSync(process.execPath, ['--check', file]); // throws on a syntax error
});

test('custom GLSL node: pins from text, function emitted before main, helpers first', async () => {
  const { customExample } = await import('../../src/examples');
  assert.deepEqual(
    parsePins('a:float, b : vec3,c:color').map((p) => [p.id, p.pinType, p.gl]),
    [
      ['a', 'float', 'float'],
      ['b', 'vec3', 'vec3'],
      ['c', 'color', 'vec3'],
    ],
  );
  const bad = [];
  assert.deepEqual(
    parsePins('float:float, x:vec4, ok:float, ok:float, bp_x:float', (m) => bad.push(m)).map((p) => p.id),
    ['ok'],
  );
  assert.equal(bad.length, 4);

  const r = compile(customExample(), registry);
  assert.deepEqual(r.diagnostics, []);
  assert.match(r.fragment, /void bp_custom_cg\(vec3 p, float t, out float v, out vec3 c\) \{/);
  assert.match(r.fragment, /bp_custom_cg\(v_uv_UV, v_time_Time, t\d+_v, t\d+_c\);/);
  assert.match(r.fragment, /bp_normal_out = /);
  assert.ok(r.fragment.indexOf('void bp_custom_cg') < r.fragment.indexOf('vec4 bp_surface'));
  assert.match(r.fragment, /\/\/ cg · Rings\nvoid bp_custom_cg/); // the error → node mapping relies on this comment
  declaredBeforeUse(r.fragment);

  // helpers requested by the node come before its function; pins follow the settings
  const bp = mk(
    [
      ['n', 'cv.custom', { inputs: 'x:vec3', outputs: 'r:float', uses: 'fbm', code: 'r = bp_fbm(x, 3.0, 0.5);' }],
      ['o', 'out.material'],
    ],
    [['n.r', 'o.Alpha']],
  );
  const r2 = compile(bp, registry);
  assert.deepEqual(r2.diagnostics, []);
  assert.ok(r2.fragment.indexOf('float bp_fbm') < r2.fragment.indexOf('void bp_custom_n'));
  assert.deepEqual(
    registry.ports('cv.custom', { inputs: 'x:vec3' }).inputs.map((p) => p.id),
    ['x'],
  );
  // a bad pin spec is reported on the node, the rest still compiles
  const w = compile(
    mk(
      [
        ['n', 'cv.custom', { inputs: 'x:vec9', outputs: 'r:float', code: 'r = 1.0;' }],
        ['o', 'out.material'],
      ],
      [['n.r', 'o.Alpha']],
    ),
    registry,
  );
  assert.ok(w.diagnostics.some((d) => d.code === 'node-warning' && d.nodeId === 'n'));
});

test('Unity shader for the textured fire flow has no GLSL left', async () => {
  const { fireFlowFinalExample, customExample, normalMapExample } = await import('../../src/examples');
  for (const bp of [fireFlowFinalExample({ textures: true }), fireFlowFinalExample(), customExample(), normalMapExample()]) {
    const { text, diagnostics } = unityShader(bp, registry);
    assert.deepEqual(diagnostics, []);
    assert.doesNotMatch(text, /\b(vec[234]|mat[34]|mix|fract|texture|dFdx|dFdy|inversesqrt|uTex\d|fragColor|gl_\w+)\b/);
    assert.doesNotMatch(text, /#version|precision |\bin vec|\bout vec/);
    assert.equal((text.match(/\{/g) || []).length, (text.match(/\}/g) || []).length);
    assert.equal((text.match(/\(/g) || []).length, (text.match(/\)/g) || []).length);
    assert.match(text, /Shader "ShaderBlueprints\/Shader"/);
    assert.match(text, /float4 frag \(v2f i\) : SV_Target/);
  }
  const { text } = unityShader(fireFlowFinalExample({ textures: true }), registry);
  assert.match(text, /_Tex0 \("FbmNoiseBright", 2D\) = "white" \{\}/);
  assert.match(text, /_Tex1 \("BWGradient", 2D\) = "white" \{\}/);
  assert.match(text, /sampler2D _Tex1;/);
  assert.match(text, /tex2Dlod\(_Tex1, /); // the waves sample in the vertex stage
  assert.match(text, /tex2D\(_Tex0, /); // the noises in the fragment stage
  assert.doesNotMatch(text, /pow\(t\d+_tex/); // Unity linearises sRGB images itself
  assert.match(text, /BP_UVWT\.w|g_uvwt/); // the particle stream slots exist
  // web preview still linearises
  assert.match(compile(fireFlowFinalExample({ textures: true }), registry).fragment, /uTex0/);
});
