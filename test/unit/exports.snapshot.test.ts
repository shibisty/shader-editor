// Golden files for every example: the generated GLSL, the three.js module and the Unity shader.
// They guard refactors (JS → TS, splitting modules): any change in the output shows up as a diff.
import { describe, expect, test } from 'vitest';
import { compile } from '../../src/compiler';
import { EXAMPLES } from '../../src/examples';
import { threeModule } from '../../src/export-three';
import { unityShader } from '../../src/export-unity';
import { registry } from '../helpers';

describe.each(Object.keys(EXAMPLES))('example %s', (name) => {
  const bp = EXAMPLES[name]!();
  test('GLSL', async () => {
    const r = compile(bp, registry);
    await expect(r.vertex).toMatchFileSnapshot(`./__golden__/${name}.vert.glsl`);
    await expect(r.fragment).toMatchFileSnapshot(`./__golden__/${name}.frag.glsl`);
  });
  test('three.js', async () => {
    await expect(threeModule(compile(bp, registry))).toMatchFileSnapshot(`./__golden__/${name}.three.js.txt`);
  });
  test('Unity', async () => {
    await expect(unityShader(bp, registry).text).toMatchFileSnapshot(`./__golden__/${name}.shader`);
  });
});
