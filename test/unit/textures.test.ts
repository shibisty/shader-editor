import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it, vi } from 'vitest';
import { TextureLibrary, fbmAt } from '../../src/textures';

const png = (n = 1) => new Blob([new Uint8Array([137, 80, 78, 71, n])], { type: 'image/png' });

describe('TextureLibrary', () => {
  it('stores in IndexedDB and reloads', async () => {
    const indexedDB = new IDBFactory();
    const a = new TextureLibrary({ indexedDB, seed: false });
    await a.init();
    await a.put('Noise', png());
    const b = new TextureLibrary({ indexedDB, seed: false });
    await b.init();
    expect(b.names()).toEqual(['Noise']);
  });

  it('falls back to memory without IndexedDB', async () => {
    const lib = new TextureLibrary({ indexedDB: null, seed: false });
    await lib.init();
    await lib.put('x', png());
    expect(lib.has('x')).toBe(true);
  });

  it('makes names unique and strips extensions and control characters', async () => {
    const lib = new TextureLibrary({ indexedDB: null, seed: false });
    await lib.init();
    expect(lib.uniqueName('rock.png')).toBe('rock');
    await lib.put('rock', png());
    expect(lib.uniqueName('rock.jpg')).toBe('rock-2');
    expect(lib.uniqueName('\u0001.png')).toBe('Texture');
  });

  it('notifies add / remove and can unsubscribe', async () => {
    const lib = new TextureLibrary({ indexedDB: new IDBFactory(), seed: false });
    await lib.init();
    const fn = vi.fn();
    const off = lib.onChange(fn);
    await lib.put('a', png());
    await lib.remove('a');
    await lib.remove('missing');
    off();
    await lib.put('b', png());
    expect(fn.mock.calls).toEqual([
      ['add', 'a'],
      ['remove', 'a'],
    ]);
  });

  it('exports data URLs of the requested names only and imports them back', async () => {
    const lib = new TextureLibrary({ indexedDB: null, seed: false });
    await lib.init();
    await lib.put('a', png(1));
    await lib.put('b', png(2));
    const out = await lib.exportNames(['a', 'missing']);
    expect(Object.keys(out)).toEqual(['a']);
    expect(out.a).toMatch(/^data:image\/png;base64,/);
    const other = new TextureLibrary({ indexedDB: null, seed: false });
    await other.init();
    await other.importAll(out);
    expect(other.names()).toEqual(['a']);
  });
});

describe('fbmAt', () => {
  it('is in 0..1 and tiles seamlessly', () => {
    for (let i = 0; i < 64; i++) {
      const v = fbmAt(i * 3, i * 5, 256);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
    expect(fbmAt(256, 17, 256)).toBeCloseTo(fbmAt(0, 17, 256), 10);
    expect(fbmAt(9, 256, 256)).toBeCloseTo(fbmAt(9, 0, 256), 10);
  });
});
