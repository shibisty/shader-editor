import { describe, expect, it } from 'vitest';
import { BadImportError, makeExport, parseImport } from '../../src/app/bundle';
import { fireFlowFinalExample } from '../../src/examples';

const bp = fireFlowFinalExample();

describe('export / import files', () => {
  it('plain blueprint when no images are used, bundle otherwise', () => {
    expect(makeExport(bp, {})).toBe(bp);
    expect(makeExport(bp, { a: 'data:image/png;base64,AA==' })).toMatchObject({ format: 'shader-blueprints', version: 1, blueprint: bp });
  });
  it('round-trips both shapes', () => {
    expect(parseImport(JSON.parse(JSON.stringify(bp))).blueprint.nodes).toHaveLength(bp.nodes.length);
    const r = parseImport(JSON.parse(JSON.stringify(makeExport(bp, { a: 'data:image/png;base64,AA==' }))));
    expect(r.textures).toEqual({ a: 'data:image/png;base64,AA==' });
  });
  it('keeps only image data URLs from a bundle', () => {
    const r = parseImport({
      format: 'shader-blueprints',
      version: 1,
      blueprint: bp,
      textures: { a: 'https://evil/x.png', b: 'data:text/html,<b>', c: 5, d: 'data:image/jpeg;base64,AA==' },
    });
    expect(Object.keys(r.textures)).toEqual(['d']);
  });
  it.each([
    null,
    42,
    'x',
    [],
    {},
    { nodes: 'x' },
    { blueprint: {} },
    { format: 'other', blueprint: bp },
    { format: 'shader-blueprints', version: 99, blueprint: bp },
  ])('rejects %j', (data) => expect(() => parseImport(data)).toThrow(BadImportError));
});
