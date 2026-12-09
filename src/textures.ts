// Texture library: images the Image Texture node can sample. Kept in IndexedDB (falls back to memory),
// referenced from the graph by name. Two data textures are generated on the first run.
import { drawCity, drawFlameMask, drawFlameShapes, drawSky, toBlob } from './backgrounds';
import { PSX_IMAGES } from './psx-images';

const DB_NAME = 'shader-blueprints';
const STORE = 'textures';
const SEED_FLAG = 'shader-blueprints:seeded:v2';
/** Second set of built-in images (rain backgrounds), added once to libraries that already have the first. */
const SEED_FLAG_RAIN = 'shader-blueprints:seeded:v3';
/** Third set: the PS1-style textures of the PSX examples. */
const SEED_FLAG_PSX = 'shader-blueprints:seeded:v4';
/** Fourth set: the textures of the Godot fire example. */
const SEED_FLAG_FIRE = 'shader-blueprints:seeded:v5';

const dataUrlBlob = async (url: string): Promise<Blob> => (await fetch(url)).blob();

/* ---------------------------------------------------------- generators (pure, seamless tiling) */
function hash2(ix: number, iy: number, seed: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

/** Value noise on a lattice that wraps every `period` cells. */
function periodicNoise(u: number, v: number, period: number, seed: number): number {
  const x0 = Math.floor(u),
    y0 = Math.floor(v);
  const fx = u - x0,
    fy = v - y0;
  const sx = fx * fx * (3 - 2 * fx),
    sy = fy * fy * (3 - 2 * fy);
  const w = (i: number): number => ((i % period) + period) % period;
  const a = hash2(w(x0), w(y0), seed),
    b = hash2(w(x0 + 1), w(y0), seed);
  const c = hash2(w(x0), w(y0 + 1), seed),
    d = hash2(w(x0 + 1), w(y0 + 1), seed);
  const top = a + (b - a) * sx,
    bottom = c + (d - c) * sx;
  return top + (bottom - top) * sy;
}

/** fBm noise of a `size`² image at pixel (px, py), 0..1; px = size gives the same value as px = 0. */
export interface FbmOptions {
  octaves?: number;
  base?: number;
  rough?: number;
  seed?: number;
  gamma?: number;
}

export function fbmAt(px: number, py: number, size: number, { octaves = 5, base = 4, rough = 0.55, seed = 1, gamma = 0.8 }: FbmOptions = {}): number {
  let sum = 0,
    amp = 1,
    norm = 0,
    period = base;
  for (let o = 0; o < octaves; o++) {
    sum += amp * periodicNoise((px / size) * period, (py / size) * period, period, seed + o * 17);
    norm += amp;
    amp *= rough;
    period *= 2;
  }
  const t = Math.min(1, Math.max(0, (sum / norm - 0.2) / 0.6)); // stretch the narrow fBm range
  return Math.pow(t, gamma);
}

type Pixels = Uint8ClampedArray;

function canvasBlob(w: number, h: number, fill: (d: Pixels) => void): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.reject(new Error('no 2D canvas'));
  const img = ctx.createImageData(w, h);
  fill(img.data);
  ctx.putImageData(img, 0, 0);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/png'));
}
const noiseBlob = (size = 256) =>
  canvasBlob(size, size, (d) => {
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const v = Math.round(255 * fbmAt(x, y, size)),
          i = (y * size + x) * 4;
        d[i] = d[i + 1] = d[i + 2] = v;
        d[i + 3] = 255;
      }
  });
/** Tangent-space normal map (OpenGL convention: +Y = up in the image) from the same seamless fBm height. */
const normalBlob = (size = 256, strength = 0.35) =>
  canvasBlob(size, size, (d) => {
    const wrap = (i: number): number => ((i % size) + size) % size;
    const h = (x: number, y: number): number => fbmAt(wrap(x), wrap(y), size, { gamma: 1 });
    const k = (strength * size) / 2;
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const nx = -(h(x + 1, y) - h(x - 1, y)) * k,
          ny = (h(x, y + 1) - h(x, y - 1)) * k;
        const len = Math.hypot(nx, ny, 1),
          i = (y * size + x) * 4;
        d[i] = Math.round(255 * (0.5 + (0.5 * nx) / len));
        d[i + 1] = Math.round(255 * (0.5 + (0.5 * ny) / len));
        d[i + 2] = Math.round(255 * (0.5 + 0.5 / len));
        d[i + 3] = 255;
      }
  });
/** White at the top (v = 1), black at the bottom (v = 0). */
/** Seamless two-channel noise (R and G independent), for UV distortion. */
const fireNoiseBlob = (size = 256) =>
  canvasBlob(size, size, (d) => {
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const i = (y * size + x) * 4;
        d[i] = Math.round(255 * fbmAt(x, y, size, { seed: 7, gamma: 1 }));
        d[i + 1] = Math.round(255 * fbmAt(x, y, size, { seed: 23, gamma: 1 }));
        d[i + 2] = 0;
        d[i + 3] = 255;
      }
  });

const gradientBlob = (h = 256) =>
  canvasBlob(8, h, (d) => {
    for (let y = 0; y < h; y++)
      for (let x = 0; x < 8; x++) {
        const v = Math.round(255 * (1 - y / (h - 1))),
          i = (y * 8 + x) * 4;
        d[i] = d[i + 1] = d[i + 2] = v;
        d[i + 3] = 255;
      }
  });

/* ------------------------------------------------------------------------------ IndexedDB */
const idb = <T>(req: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
function openDb(factory: IDBFactory | undefined): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!factory) return reject(new Error('no IndexedDB'));
    const req = factory.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
const store = (db: IDBDatabase, mode: IDBTransactionMode): IDBObjectStore => db.transaction(STORE, mode).objectStore(STORE);
const readAsDataUrl = async (blob: Blob): Promise<string> => {
  if (typeof FileReader === 'undefined') {
    const b64 = Buffer.from(await blob.arrayBuffer()).toString('base64');
    return `data:${blob.type || 'application/octet-stream'};base64,${b64}`;
  }
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
};

export type LibraryChange = 'add' | 'remove';
export type LibraryListener = (kind: LibraryChange, name: string) => void | Promise<void>;

export interface TextureLibraryOptions {
  /** IndexedDB to use (default: the page's; tests pass fake-indexeddb). `null` keeps images in memory. */
  indexedDB?: IDBFactory | null;
  /** Generate the built-in data textures on the first run (needs a 2D canvas; default true). */
  seed?: boolean;
}

export class TextureLibrary {
  private readonly blobs = new Map<string, Blob>();
  private readonly urls = new Map<string, string>();
  private db: IDBDatabase | null = null;
  private readonly listeners = new Set<LibraryListener>();
  private readonly factory: IDBFactory | undefined;
  private readonly seed: boolean;

  constructor({ indexedDB: factory, seed = true }: TextureLibraryOptions = {}) {
    this.factory = factory === null ? undefined : (factory ?? (typeof indexedDB === 'undefined' ? undefined : indexedDB));
    this.seed = seed;
  }

  /** Subscribes to additions and removals; returns the unsubscribe function. */
  onChange(fn: LibraryListener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private emit(kind: LibraryChange, name: string): void {
    this.listeners.forEach((fn) => void fn(kind, name));
  }
  names(): string[] {
    return [...this.blobs.keys()];
  }
  has(name: string): boolean {
    return this.blobs.has(name);
  }

  async init(): Promise<void> {
    try {
      this.db = await openDb(this.factory);
    } catch {
      this.db = null;
    }
    if (this.db) {
      const s = store(this.db, 'readonly');
      const [keys, values] = await Promise.all([idb(s.getAllKeys()), idb(s.getAll())]);
      keys.forEach((k, i) => {
        const v = values[i];
        if (v instanceof Blob) this.blobs.set(String(k), v);
      });
    }
    if (!this.seed) return;
    await this.seedOnce(SEED_FLAG, {
      FbmNoiseBright: noiseBlob,
      BWGradient: gradientBlob,
      FbmNormal: normalBlob,
    });
    await this.seedOnce(SEED_FLAG_RAIN, {
      RainCity: () => toBlob(drawCity(512, 512, 1)),
      RainCityBlur: () => toBlob(drawCity(512, 512, 10)),
      RainSky: () => toBlob(drawSky(512, 512, 2)),
      RainSkyBlur: () => toBlob(drawSky(512, 512, 6)),
    });
    await this.seedOnce(SEED_FLAG_PSX, Object.fromEntries(Object.entries(PSX_IMAGES).map(([name, url]) => [name, () => dataUrlBlob(url)])));
    await this.seedOnce(SEED_FLAG_FIRE, {
      FireShape: () => toBlob(drawFlameShapes()),
      FireMask: () => toBlob(drawFlameMask()),
      FireNoise: fireNoiseBlob,
    });
  }

  /** Adds built-in images once per flag (a user who deleted one does not get it back), always without IndexedDB. */
  private async seedOnce(flag: string, items: Record<string, () => Promise<Blob>>): Promise<void> {
    let seeded = false;
    try {
      seeded = localStorage.getItem(flag) === '1';
    } catch {
      /* ignore */
    }
    if (this.db && seeded) return;
    for (const [name, make] of Object.entries(items)) {
      if (this.has(name)) continue;
      try {
        await this.put(name, await make());
      } catch (e) {
        console.warn(`Built-in texture "${name}":`, e);
      }
    }
    try {
      localStorage.setItem(flag, '1');
    } catch {
      /* ignore */
    }
  }

  uniqueName(base: string): string {
    const clean =
      String(base)
        .replace(/\.[^.]+$/, '')
        .replace(/[\u0000-\u001f]/g, '')
        .trim() || 'Texture';
    if (!this.has(clean)) return clean;
    let i = 2;
    while (this.has(`${clean}-${i}`)) i++;
    return `${clean}-${i}`;
  }

  /** Adds an image file under its file name (made unique). */
  add(file: File): Promise<string> {
    return this.put(this.uniqueName(file.name), file);
  }

  async put(name: string, blob: Blob): Promise<string> {
    const old = this.urls.get(name);
    if (old) {
      URL.revokeObjectURL(old);
      this.urls.delete(name);
    }
    this.blobs.set(name, blob);
    if (this.db) {
      try {
        await idb(store(this.db, 'readwrite').put(blob, name));
      } catch {
        /* quota: keep in memory */
      }
    }
    this.emit('add', name);
    return name;
  }

  async remove(name: string): Promise<void> {
    if (!this.blobs.delete(name)) return;
    const url = this.urls.get(name);
    if (url) {
      URL.revokeObjectURL(url);
      this.urls.delete(name);
    }
    if (this.db) {
      try {
        await idb(store(this.db, 'readwrite').delete(name));
      } catch {
        /* ignore */
      }
    }
    this.emit('remove', name);
  }

  thumbUrl(name: string): string {
    const blob = this.blobs.get(name);
    if (!this.urls.has(name) && blob) this.urls.set(name, URL.createObjectURL(blob));
    return this.urls.get(name) || '';
  }

  /** Decoded image for WebGL: flipped so that v = 0 is the bottom row. */
  bitmap(name: string): Promise<ImageBitmap> {
    const blob = this.blobs.get(name);
    if (!blob) return Promise.reject(new Error(`no texture "${name}"`));
    return createImageBitmap(blob, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  }

  /** `{ name: dataURL }` for the given names (the ones a graph uses), for the export file. */
  async exportNames(names: Iterable<string>): Promise<Record<string, string>> {
    const out: Record<string, string> = {};
    for (const n of names) {
      const blob = this.blobs.get(n);
      if (blob) out[n] = await readAsDataUrl(blob);
    }
    return out;
  }

  async importAll(map: Record<string, string> | null | undefined): Promise<void> {
    for (const [name, url] of Object.entries(map || {})) await this.put(name, await (await fetch(url)).blob());
  }
}
