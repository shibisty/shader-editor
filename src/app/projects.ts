// Shader projects: one blueprint per project (shown as a tab), kept in IndexedDB with an in-memory
// fallback. The project's name is its blueprint's `name`.
import type { Blueprint } from '@blueprintsjs/core';
import { normalizeShader } from '@blueprintsjs/shader';

const DB_NAME = 'shader-blueprints-projects';
const STORE = 'projects';

/** Preview settings that belong to a project (a 2D effect wants the plane, unlit). */
export interface ProjectPreview {
  mesh?: 'sphere' | 'cube' | 'plane';
  lit?: boolean;
  srgb?: boolean;
  spin?: boolean;
  lowres?: boolean;
}

export interface Project {
  id: string;
  blueprint: Blueprint;
  preview?: ProjectPreview;
  createdAt: number;
  updatedAt: number;
}

export const projectName = (p: Project): string => p.blueprint.name || '';

const idb = <T>(req: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

function openDb(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = factory.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

let counter = 0;
export const newProjectId = (): string => `p${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** Reads a stored record; drops anything that is not a usable project. */
function revive(raw: unknown): Project | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || !r.blueprint || typeof r.blueprint !== 'object') return null;
  try {
    return {
      id: r.id,
      blueprint: normalizeShader(r.blueprint),
      preview: r.preview && typeof r.preview === 'object' ? (r.preview as ProjectPreview) : undefined,
      createdAt: typeof r.createdAt === 'number' ? r.createdAt : 0,
      updatedAt: typeof r.updatedAt === 'number' ? r.updatedAt : 0,
    };
  } catch {
    return null;
  }
}

export interface ProjectStoreOptions {
  /** IndexedDB to use (default: the page's; tests pass fake-indexeddb). `null` keeps projects in memory. */
  indexedDB?: IDBFactory | null;
}

export class ProjectStore {
  private db: IDBDatabase | null = null;
  private readonly items = new Map<string, Project>();
  private readonly factory: IDBFactory | undefined;

  constructor({ indexedDB: factory }: ProjectStoreOptions = {}) {
    this.factory = factory === null ? undefined : (factory ?? (typeof indexedDB === 'undefined' ? undefined : indexedDB));
  }

  /** Whether projects survive a reload. */
  get persistent(): boolean {
    return this.db !== null;
  }

  async init(): Promise<void> {
    if (this.factory) {
      try {
        this.db = await openDb(this.factory);
        const all = await idb(this.db.transaction(STORE, 'readonly').objectStore(STORE).getAll());
        for (const raw of all) {
          const p = revive(raw);
          if (p) this.items.set(p.id, p);
        }
      } catch (e) {
        console.warn('Projects are kept in memory only:', e);
        this.db = null;
      }
    }
  }

  /** Projects in tab order (oldest first). */
  list(): Project[] {
    return [...this.items.values()].sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
  }

  get(id: string): Project | undefined {
    return this.items.get(id);
  }

  /** Creates a project (the blueprint is copied) and stores it. */
  async create(blueprint: Blueprint, preview?: ProjectPreview): Promise<Project> {
    const now = Date.now();
    const last = this.list().at(-1);
    const p: Project = {
      id: newProjectId(),
      blueprint: normalizeShader(structuredClone(blueprint)),
      preview,
      createdAt: Math.max(now, (last?.createdAt ?? 0) + 1), // keeps the tab order even within one millisecond
      updatedAt: now,
    };
    await this.save(p);
    return p;
  }

  /** Stores the project (and bumps `updatedAt`). */
  async save(p: Project): Promise<void> {
    p.updatedAt = Date.now();
    this.items.set(p.id, p);
    if (this.db) await idb(this.db.transaction(STORE, 'readwrite').objectStore(STORE).put(structuredClone(p)));
  }

  async remove(id: string): Promise<void> {
    this.items.delete(id);
    if (this.db) await idb(this.db.transaction(STORE, 'readwrite').objectStore(STORE).delete(id));
  }

  /** A name not used by another project: "Shader", "Shader 2", … */
  uniqueName(base: string, exceptId?: string): string {
    const taken = new Set(
      this.list()
        .filter((p) => p.id !== exceptId)
        .map(projectName),
    );
    if (!taken.has(base)) return base;
    for (let i = 2; ; i++) if (!taken.has(`${base} ${i}`)) return `${base} ${i}`;
  }
}
