import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { ProjectStore, projectName } from '../../src/app/projects';
import { fileBase } from '../../src/app/bundle';
import { noiseExample, tendrilsExample } from '../../src/examples';

const named = (name: string) => {
  const bp = noiseExample();
  bp.name = name;
  return bp;
};

describe('ProjectStore', () => {
  it('creates, lists in creation order and reloads from IndexedDB', async () => {
    const indexedDB = new IDBFactory();
    const a = new ProjectStore({ indexedDB });
    await a.init();
    expect(a.persistent).toBe(true);
    const p1 = await a.create(named('One'));
    const p2 = await a.create(tendrilsExample(), { mesh: 'plane', lit: false, srgb: false });
    const p3 = await a.create(named('Three'));
    expect(a.list().map(projectName)).toEqual(['One', 'Growing Tendrils', 'Three']);

    const b = new ProjectStore({ indexedDB });
    await b.init();
    expect(b.list().map((p) => p.id)).toEqual([p1.id, p2.id, p3.id]);
    expect(b.get(p2.id)?.preview).toEqual({ mesh: 'plane', lit: false, srgb: false });
    expect(b.get(p2.id)?.blueprint.nodes).toHaveLength(tendrilsExample().nodes.length);
  });

  it('copies the blueprint it is given, saves changes and removes', async () => {
    const indexedDB = new IDBFactory();
    const s = new ProjectStore({ indexedDB });
    await s.init();
    const bp = named('A');
    const p = await s.create(bp);
    bp.name = 'changed outside';
    expect(projectName(s.get(p.id)!)).toBe('A');
    p.blueprint.name = 'B';
    const before = p.updatedAt;
    await new Promise((r) => setTimeout(r, 2));
    await s.save(p);
    expect(p.updatedAt).toBeGreaterThan(before);
    await s.remove(p.id);
    const again = new ProjectStore({ indexedDB });
    await again.init();
    expect(again.list()).toEqual([]);
  });

  it('skips broken records', async () => {
    const indexedDB = new IDBFactory();
    const s = new ProjectStore({ indexedDB });
    await s.init();
    await s.create(named('Good'));
    // write junk straight into the store
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open('shader-blueprints-projects', 1);
      req.onsuccess = () => {
        const tx = req.result.transaction('projects', 'readwrite');
        tx.objectStore('projects').put({ id: 'bad' });
        tx.objectStore('projects').put({ id: 'worse', blueprint: 'nope' });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      };
    });
    const t = new ProjectStore({ indexedDB });
    await t.init();
    expect(t.list().map(projectName)).toEqual(['Good']);
  });

  it('works in memory without IndexedDB', async () => {
    const s = new ProjectStore({ indexedDB: null });
    await s.init();
    expect(s.persistent).toBe(false);
    await s.create(named('Mem'));
    expect(s.list().map(projectName)).toEqual(['Mem']);
  });

  it('uniqueName numbers duplicates and ignores the project being renamed', async () => {
    const s = new ProjectStore({ indexedDB: null });
    await s.init();
    const a = await s.create(named('Shader'));
    await s.create(named('Shader 2'));
    expect(s.uniqueName('Shader')).toBe('Shader 3');
    expect(s.uniqueName('Other')).toBe('Other');
    expect(s.uniqueName('Shader', a.id)).toBe('Shader');
  });
});

describe('fileBase', () => {
  it.each([
    ['Rain on Glass', 'Rain-on-Glass'],
    ['  a/b\\c:d*e?f"g<h>i|j  ', 'a-b-c-d-e-f-g-h-i-j'],
    ['Дождь на стекле', 'Дождь-на-стекле'],
    ['...', 'shader'],
    ['', 'shader'],
  ])('%j → %j', (name, out) => expect(fileBase(name)).toBe(out));
});
