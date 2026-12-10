// Builds docs/nodes.md (the node reference) from the node definitions, so it cannot drift from the code.
// docs.test.ts compares the file with this output; `npm run docs:nodes` rewrites it.
import type { PinDef } from '@blueprintsjs/core';
import type { ShaderNodeDef } from '@blueprintsjs/shader';

const CATEGORY_TITLES: Record<string, string> = {
  input: 'Input',
  texture: 'Texture',
  color: 'Color',
  converter: 'Converter',
  vector: 'Vector',
  effect: 'Effects',
  output: 'Output',
};

const TYPE_NAMES: Record<string, string> = { float: 'float', vec3: 'vector', color: 'color', any: 'any' };

/** Text safe inside a Markdown table cell. */
const cell = (v: unknown): string =>
  String(v ?? '')
    .replace(/\|/g, '\\|')
    .replace(/\r?\n/g, ' ')
    .trim();

const code = (v: unknown): string => {
  const s = cell(v);
  return s === '' ? '—' : '`' + s + '`';
};

const anchor = (d: ShaderNodeDef): string => d.type.replace(/[^a-z0-9]+/gi, '-').toLowerCase();

interface Prop {
  id: string;
  type: string;
  label?: string;
  default?: unknown;
  options?: { value: unknown; label?: string }[];
}

function propRow(p: Prop): string {
  const opts = Array.isArray(p.options) && p.options.length && p.type === 'select' ? p.options.map((o) => o.label ?? String(o.value)).join(', ') : '';
  return `| ${cell(p.label ?? p.id)} | ${p.type === 'select' ? 'choice' : cell(p.type)} | ${code(p.default)} | ${cell(opts)} |`;
}

function pinRow(p: PinDef): string {
  return `| ${cell(p.label ?? p.id)} | ${code(p.default)} |`;
}

export function nodeReference(nodes: readonly ShaderNodeDef[], categories: readonly string[]): string {
  const out: string[] = [];
  out.push('# Node reference');
  out.push('');
  out.push('<!-- Generated from the node definitions of @blueprintsjs/shader by test/unit/node-reference.ts: do not edit, run `npm run docs:nodes`. -->');
  out.push('');
  out.push(
    `${nodes.length} nodes in ${categories.length} categories. Inputs accept any type (a float wired to a vector input is splatted, a vector wired to a float input is averaged); ` +
      'the default of an input is the value it has while nothing is wired to it, and it can be retyped on the node: ' +
      '`0.5`, `1, 0.5, 0`, `#ff8800` (sRGB), `uv`, `pos`, `normal` — see [Editor → Values on inputs](editor.md#values-on-unconnected-inputs).',
  );
  out.push('');

  // Contents
  for (const cat of categories) {
    const list = nodes.filter((d) => d.category === cat);
    if (!list.length) continue;
    out.push(`- **${CATEGORY_TITLES[cat] ?? cat}**: ${list.map((d) => `[${d.title}](#${anchor(d)})`).join(' · ')}`);
  }
  out.push('');

  for (const cat of categories) {
    const list = nodes.filter((d) => d.category === cat);
    if (!list.length) continue;
    out.push(`## ${CATEGORY_TITLES[cat] ?? cat}`);
    out.push('');
    for (const d of list) {
      out.push(`<a id="${anchor(d)}"></a>`);
      out.push('');
      out.push(`### ${d.title}`);
      out.push('');
      const meta = ['`' + d.type + '`'];
      if (d.keywords?.length) meta.push(`keywords: ${d.keywords.join(', ')}`);
      out.push(meta.join(' · '));
      out.push('');
      if (d.description) {
        out.push(d.description.trim());
        out.push('');
      }
      const props = (d.props ?? []) as Prop[];
      // Ports may depend on the settings: show them for the default settings.
      const defaults = Object.fromEntries(props.map((p) => [p.id, p.default]));
      const ports = typeof d.ports === 'function' ? d.ports(defaults) : d.ports;
      const inputs = (ports?.inputs ?? []) as PinDef[];
      const outputs = (ports?.outputs ?? []) as PinDef[];
      if (typeof d.ports === 'function') {
        out.push('*The pins change with the settings; listed for the defaults.*');
        out.push('');
      }
      if (inputs.length) {
        out.push('| Input | Default |');
        out.push('|---|---|');
        for (const p of inputs) out.push(pinRow(p));
        out.push('');
      }
      if (outputs.length) {
        out.push(`**Outputs:** ${outputs.map((p) => `${p.label ?? p.id} (${TYPE_NAMES[String(p.type)] ?? p.type})`).join(', ')}`);
        out.push('');
      }
      if (props.length) {
        out.push('| Setting | Type | Default | Options |');
        out.push('|---|---|---|---|');
        for (const p of props) out.push(propRow(p));
        out.push('');
      }
    }
  }
  return out.join('\n');
}
