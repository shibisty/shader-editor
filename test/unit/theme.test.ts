import { describe, expect, it, vi } from 'vitest';
import { applyTheme, editorTheme, isThemeMode, onSystemThemeChange, resolveTheme } from '../../src/theme';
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

describe('applying themes', () => {
  it('sets data-theme, the chosen mode and color-scheme on <html>', () => {
    const root = { dataset: {} as Record<string, string>, style: {} as Record<string, string> };
    const doc = { documentElement: root } as unknown as Document;
    expect(applyTheme('light', doc)).toBe('light');
    expect(root.dataset).toEqual({ theme: 'light', themeMode: 'light' });
    expect(root.style.colorScheme).toBe('light');
  });
  it('follows the system setting while subscribed', () => {
    const listeners = new Set<(e: { matches: boolean }) => void>();
    const mq = {
      matches: true,
      addEventListener: (_: string, h: never) => listeners.add(h),
      removeEventListener: (_: string, h: never) => listeners.delete(h),
    };
    vi.stubGlobal('matchMedia', () => mq);
    try {
      expect(resolveTheme('system')).toBe('light');
      const seen: boolean[] = [];
      const off = onSystemThemeChange((light) => seen.push(light));
      listeners.forEach((h) => h({ matches: false }));
      off();
      expect(listeners.size).toBe(0);
      expect(seen).toEqual([false]);
    } finally {
      vi.unstubAllGlobals();
    }
    expect(onSystemThemeChange(() => {})).toBeTypeOf('function'); // no matchMedia: a no-op
  });
});
