import { describe, expect, it } from 'vitest';
import { DICTIONARIES, LANGS, detectLang, diagnosticText, setLang, tr } from '../../src/i18n';
import { format } from '../../src/i18n/format';
import { compile } from '../../src/compiler';
import { NODES } from '../../src/nodes';
import { mk, registry } from '../helpers';
import en from '../../src/i18n/en.json';
import type { DiagnosticCode, NodeWarningCode } from '../../src/types';

const keys = (d: Record<string, string>, re: RegExp) =>
  Object.keys(d)
    .filter((k) => re.test(k))
    .sort();
const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('dictionaries', () => {
  it('every language has every app / diagnostic key', () => {
    const ref = keys(en, /^(app|diag|warn)\./);
    for (const l of LANGS) expect(keys(DICTIONARIES[l], /^(app|diag|warn)\./), l).toEqual(ref);
  });
  it('translations keep the placeholders of the English text', () => {
    for (const l of LANGS) for (const [k, v] of Object.entries(en)) expect(placeholders(DICTIONARIES[l][k]!), `${l} ${k}`).toEqual(placeholders(v));
  });
  it('ru and uk translate the same node texts, and cover every node title, category and option', () => {
    const ref = keys(DICTIONARIES.ru, /^(node|label|cat|desc)\./);
    expect(keys(DICTIONARIES.uk, /^(node|label|cat|desc)\./)).toEqual(ref);
    const need = new Set<string>();
    for (const d of NODES) {
      need.add(`node.${d.type}`);
      need.add(`cat.${d.category}`);
      if (d.description) need.add(`desc.${d.type}`);
      for (const p of d.props || []) {
        if (p.label) need.add(`label.${p.label}`);
        for (const o of p.options || []) if (o.label) need.add(`label.${o.label}`);
      }
    }
    for (const k of need) expect(ref, k).toContain(k);
  });
  it('no empty strings', () => {
    for (const l of LANGS) for (const [k, v] of Object.entries(DICTIONARIES[l])) expect(v.trim(), `${l} ${k}`).not.toBe('');
  });
});

describe('detectLang', () => {
  it('query, then saved, then browser languages, then English', () => {
    expect(detectLang({ query: 'uk', saved: 'ru', browser: ['en'] })).toBe('uk');
    expect(detectLang({ query: 'xx', saved: 'ru', browser: ['uk-UA'] })).toBe('ru');
    expect(detectLang({ browser: ['de-DE', 'uk-UA', 'ru'] })).toBe('uk');
    expect(detectLang({ browser: ['de'] })).toBe('en');
    expect(detectLang()).toBe('en');
  });
});

describe('tr / diagnosticText', () => {
  it('fills placeholders and falls back to English', () => {
    setLang('ru');
    expect(tr('app.texMissing', { name: 'X' })).toBe('Текстура не найдена: X');
    setLang('en');
    expect(tr('app.ok')).toBe('Shader compiled');
    expect(format('{a} {b}', { a: 1 })).toBe('1 {b}');
  });
  it('every diagnostic the compiler produces has a translation', () => {
    const codes: DiagnosticCode[] = [
      'no-output',
      'many-outputs',
      'cycle',
      'bad-literal',
      'unknown-helper',
      'unknown-node',
      'no-glsl',
      'compile-error',
      'node-warning',
    ];
    const warnings: NodeWarningCode[] = ['bad-pin', 'bad-stop', 'bad-color', 'ramp-stops', 'normalmap-vertex', 'bump-vertex'];
    for (const l of LANGS) {
      for (const c of codes) expect(DICTIONARIES[l], `${l} diag.${c}`).toHaveProperty(`diag.${c}`);
      for (const w of warnings) expect(DICTIONARIES[l], `${l} warn.${w}`).toHaveProperty(`warn.${w}`);
    }
  });
  it('translates a real diagnostic with its parameters', () => {
    const r = compile(
      mk(
        [
          ['n', 'cv.custom', { inputs: 'x:vec9', outputs: 'r:float', code: 'r = 1.0;' }],
          ['o', 'out.material'],
        ],
        [['n.r', 'o.Alpha']],
      ),
      registry,
    );
    const d = r.diagnostics.find((x) => x.warning === 'bad-pin')!;
    expect(d.message).toBe('Cannot use "x:vec9": write name:float, name:vec3 or name:color (unique, not a GLSL keyword)');
    setLang('uk');
    expect(diagnosticText(d)).toMatch(/^Не можна використати «x:vec9»/);
    setLang('en');
  });
});
