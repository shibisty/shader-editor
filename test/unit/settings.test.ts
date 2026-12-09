import { beforeEach, describe, expect, it } from 'vitest';
import { settings, STORAGE_KEYS } from '../../src/app/settings';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  globalThis.localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
    key: () => null,
    length: 0,
  } as Storage;
});

describe('settings', () => {
  it('defaults: dark theme, no saved language, no graph', () => {
    expect(settings.theme()).toBe('dark');
    expect(settings.lang()).toBeNull();
    expect(settings.graph()).toBeNull();
  });
  it('round-trips and ignores invalid stored values', () => {
    settings.setTheme('system');
    settings.setLang('uk');
    settings.setGraph('{}');
    expect([settings.theme(), settings.lang(), settings.graph()]).toEqual(['system', 'uk', '{}']);
    store.set(STORAGE_KEYS.theme, 'blue');
    store.set(STORAGE_KEYS.lang, 'de');
    expect([settings.theme(), settings.lang()]).toEqual(['dark', null]);
  });
  it('keeps and clears the unsaved project copy', () => {
    settings.setPending('{"id":"p1"}');
    expect(settings.pending()).toBe('{"id":"p1"}');
    settings.setPending(null);
    expect(settings.pending()).toBeNull();
  });
  it('survives a storage that throws', () => {
    globalThis.localStorage = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('quota');
      },
    } as unknown as Storage;
    expect(settings.theme()).toBe('dark');
    expect(() => settings.setLang('ru')).not.toThrow();
  });
});
