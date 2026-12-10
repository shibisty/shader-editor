import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { NODES, CATEGORIES } from '@blueprintsjs/shader';
import { nodeReference } from './node-reference';

const root = resolve(__dirname, '../..');

describe('docs', () => {
  it('docs/nodes.md matches the node definitions (npm run docs:nodes to update)', async () => {
    await expect(nodeReference(NODES, CATEGORIES)).toMatchFileSnapshot('../../docs/nodes.md');
  });

  it('every node of src/nodes.ts is in the reference', () => {
    const md = nodeReference(NODES, CATEGORIES);
    for (const d of NODES) expect(md).toContain('`' + d.type + '`');
  });

  it('relative links and images in README.md and docs/ point at existing files', () => {
    const files = [
      'README.md',
      ...readdirSync(join(root, 'docs'))
        .filter((f) => f.endsWith('.md'))
        .map((f) => `docs/${f}`),
    ];
    const broken: string[] = [];
    for (const file of files) {
      const text = readFileSync(join(root, file), 'utf8');
      for (const m of text.matchAll(/\]\(([^)\s]+)\)|src="([^"]+)"/g)) {
        const target = (m[1] ?? m[2])!.split('#')[0]!;
        if (!target || /^[a-z]+:/i.test(target)) continue;
        if (!existsSync(resolve(join(root, dirname(file)), target))) broken.push(`${file} → ${target}`);
      }
    }
    expect(broken).toEqual([]);
  });
});
