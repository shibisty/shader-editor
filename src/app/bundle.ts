// Export / import file: either a plain blueprint, or a bundle with the images the graph uses.
import type { Blueprint } from '@blueprintsjs/core';
import { normalizeShader } from '@blueprintsjs/shader';

export const BUNDLE_FORMAT = 'shader-blueprints';
export const BUNDLE_VERSION = 1;

export interface Bundle {
  format: typeof BUNDLE_FORMAT;
  version: number;
  blueprint: Blueprint;
  /** Library name → data URL. */
  textures: Record<string, string>;
}

/** The import file is neither a blueprint nor a bundle. */
export class BadImportError extends Error {
  constructor(message = 'Not a Shader Blueprints graph or bundle') {
    super(message);
    this.name = 'BadImportError';
  }
}

/** A bundle when there are images to carry, otherwise the plain blueprint. */
export function makeExport(blueprint: Blueprint, textures: Record<string, string>): Bundle | Blueprint {
  return Object.keys(textures).length ? { format: BUNDLE_FORMAT, version: BUNDLE_VERSION, blueprint, textures } : blueprint;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Reads an import file's parsed JSON. Throws `BadImportError` on anything else. */
export function parseImport(data: unknown): { blueprint: Blueprint; textures: Record<string, string> } {
  if (!isObject(data)) throw new BadImportError();
  const isBundle = 'blueprint' in data;
  if (isBundle && data.format !== undefined && data.format !== BUNDLE_FORMAT) throw new BadImportError();
  if (isBundle && typeof data.version === 'number' && data.version > BUNDLE_VERSION) throw new BadImportError(`Unsupported bundle version ${data.version}`);
  const raw = isBundle ? data.blueprint : data;
  if (!isObject(raw) || !Array.isArray(raw.nodes)) throw new BadImportError();
  const textures: Record<string, string> = {};
  if (isBundle && isObject(data.textures)) {
    for (const [name, url] of Object.entries(data.textures)) {
      if (typeof url === 'string' && url.startsWith('data:image/')) textures[name] = url;
    }
  }
  return { blueprint: normalizeShader(raw), textures };
}

/** A file-name-safe version of a project name. */
export const fileBase = (name: string): string =>
  name
    .trim()
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-')
    .replace(/\s+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, 80) || 'shader';
