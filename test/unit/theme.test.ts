import { describe, expect, it } from 'vitest';
import { editorTheme, isThemeMode, resolveTheme } from '../../src/theme';
import { readFileSync } from 'node:fs';

describe('themes', () => {
  it('resolves modes', () => {
    expect(resolveTheme('dark', true)).toBe('dark');
    expect(resolveTheme('light', false)).toBe('light');
    expect(resolveTheme('system', true)).toBe('light');
    expect(resolveTheme('system', false)).toBe('dark');
    expect(editorTheme('system')).toBe('auto');
    expect(isThemeMode('blue')).toBe(false);
  });
  it('both themes define the same tokens, and the app styles use only defined tokens', () => {
    const css = readFileSync(new URL('../../src/theme/tokens.css', import.meta.url), 'utf8');
    const block = (sel: string) => {
      const m = new RegExp(`${sel.replace(/[[\]']/g, '\\$&')}\\s*\\{([^}]*)\\}`).exec(css);
      return new Set([...(m?.[1] ?? '').matchAll(/--([\w-]+)\s*:/g)].map((x) => x[1]));
    };
    const dark = block(":root[data-theme='dark']");
    const light = block(":root[data-theme='light']");
    expect([...light].sort()).toEqual([...dark].sort());
    const style = readFileSync(new URL('../../src/style.css', import.meta.url), 'utf8');
    for (const m of style.matchAll(/var\(--([\w-]+)/g)) if (!m[1]!.startsWith('bpe-')) expect(dark, m[1]).toContain(m[1]);
    // no hard-coded colours left in the app styles
    expect(style.match(/#[0-9a-f]{3,6}\b|rgba?\(/gi)).toBeNull();
  });
});

describe('editor theme stylesheet (blueprintsjs 0.2.0 shim)', async () => {
  const { EDITOR_CSS, THEME_TOKENS } = await import('../../src/theme/editor-theme');
  it('both themes define the same tokens, and every token the rules use is defined', () => {
    expect(Object.keys(THEME_TOKENS.light).sort()).toEqual(Object.keys(THEME_TOKENS.dark).sort());
    for (const m of EDITOR_CSS.matchAll(/var\(--bpe-([a-z0-9-]+)/g)) if (m[1] !== 'accent') expect(THEME_TOKENS.dark, m[1]).toHaveProperty(m[1]!);
  });
});
