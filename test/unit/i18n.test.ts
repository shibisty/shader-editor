import { describe, expect, it } from 'vitest';
import { compile } from '@blueprintsjs/shader';
import { DICTIONARIES, LANGS, detectLang, diagnosticText, editorText, getLang, isLang, setLang, tr, translateDom } from '../../src/i18n';
import { format } from '../../src/i18n/format';
import { mk, registry } from '../helpers';
import en from '../../src/i18n/en.json';

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('dictionaries', () => {
  it('every language has every app key, and only app keys (node texts come with @blueprintsjs/shader)', () => {
    const ref = Object.keys(en).sort();
    expect(ref.every((k) => k.startsWith('app.'))).toBe(true);
    for (const l of LANGS) expect(Object.keys(DICTIONARIES[l]).sort(), l).toEqual(ref);
  });
  it('translations keep the placeholders of the English text', () => {
    for (const l of LANGS) for (const [k, v] of Object.entries(en)) expect(placeholders(DICTIONARIES[l][k]!), `${l} ${k}`).toEqual(placeholders(v));
  });
  it('the editor texts: shader nodes and the editor in the language, English without a dictionary', () => {
    expect(editorText('ru')('node.tex.noise', 'Noise Texture')).toBe('Шум');
    expect(editorText('uk')('ui.graph', 'Graph')).not.toBe('Graph');
    expect(editorText('en')('node.tex.noise', 'Noise Texture')).toBe('Noise Texture');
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

describe('translateDom', () => {
  it('fills text, tooltips and accessible names of marked elements', () => {
    const el = (data: Record<string, string>) => ({
      dataset: data,
      textContent: '',
      title: '',
      attrs: {} as Record<string, string>,
      setAttribute(k: string, v: string) {
        this.attrs[k] = v;
      },
    });
    const text = el({ i18n: 'app.ok' });
    const tip = el({ i18nTitle: 'app.ok' });
    const aria = el({ i18nAria: 'app.ok' });
    const root = {
      querySelectorAll: (sel: string) => (sel === '[data-i18n]' ? [text] : sel === '[data-i18n-title]' ? [tip] : [aria]),
    } as unknown as ParentNode;
    setLang('ru');
    translateDom(root);
    expect(getLang()).toBe('ru');
    expect(text.textContent).toBe(DICTIONARIES.ru['app.ok']);
    expect(tip.title).toBe(DICTIONARIES.ru['app.ok']);
    expect(aria.attrs['aria-label']).toBe(DICTIONARIES.ru['app.ok']);
    setLang('en');
    expect(isLang('uk')).toBe(true);
    expect(isLang('de')).toBe(false);
  });
});
