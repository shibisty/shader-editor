import assert from 'node:assert/strict';
import { NodeRegistry, createBlueprint } from 'blueprintsjs';
import type { Blueprint, PinRef } from 'blueprintsjs';
import { NODES } from '../src/nodes';

export const registry = new NodeRegistry(NODES);

const ref = (s: string): PinRef => {
  const [node = '', pin = ''] = s.split('.');
  return [node, pin];
};

/** Small graph: [[id, type, props?]], [['a.Out', 'b.In']]. */
export const mk = (nodes: [string, string, Record<string, unknown>?][], links: [string, string][]): Blueprint => {
  const bp = createBlueprint({ name: 't' });
  bp.nodes = nodes.map(([id, type, props]) => ({ id, type, pos: [0, 0], props }));
  bp.links = links.map(([a, b]) => ({ from: ref(a), to: ref(b) }));
  return bp;
};

/** Every v_* / t*_ variable is declared before its first use. */
export const declaredBeforeUse = (src: string): void => {
  const seen = new Set<string>();
  for (const line of src.split('\n')) {
    const decl = /^\s*(?:float|vec2|vec3|vec4)\s+(\w+)\s*=/.exec(line);
    const rhs = decl ? line.slice(line.indexOf('=') + 1) : line;
    for (const m of rhs.matchAll(/\b(v_\w+|t\d+_\w+)\b/g)) assert.ok(seen.has(m[1]!), `${m[1]} used before declaration in: ${line}`);
    if (decl) seen.add(decl[1]!);
  }
};
