// Interface languages. The app's own texts are flat JSON files (`app.*`); the texts of the shader
// nodes and the compiler's diagnostics come with @blueprintsjs/shader/locales, the editor's own with
// @blueprintsjs/editor/locales. English node texts are the node definitions themselves.
import { createText } from '@blueprintsjs/editor';
import type { Text } from '@blueprintsjs/editor';
import { locales as editorLocales } from '@blueprintsjs/editor/locales';
import { shaderDiagnosticText } from '@blueprintsjs/shader';
import type { Diagnostic } from '@blueprintsjs/shader';
import { locales as shaderLocales } from '@blueprintsjs/shader/locales';
import { format } from './format';
import en from './en.json';
import ru from './ru.json';
import uk from './uk.json';

export const LANGS = ['en', 'ru', 'uk'] as const;
export type Lang = (typeof LANGS)[number];

/** Language names in their own language (for the switcher). */
export const LANG_NAMES: Record<Lang, string> = { en: 'English', ru: 'Русский', uk: 'Українська' };

/** Keys every dictionary has (English is the reference). */
export type MessageKey = keyof typeof en;
type Dict = Record<string, string>;

export const DICTIONARIES: Record<Lang, Dict> = { en, ru, uk };

export const isLang = (v: unknown): v is Lang => typeof v === 'string' && (LANGS as readonly string[]).includes(v);

/** First supported language among `?lang=`, the saved choice and the browser's languages. */
export function detectLang({ query, saved, browser }: { query?: string | null; saved?: string | null; browser?: readonly string[] } = {}): Lang {
  const base = (s: string | null | undefined) => (s || '').toLowerCase().split(/[-_]/)[0];
  for (const c of [query, saved, ...(browser || [])]) {
    const b = base(c);
    if (isLang(b)) return b;
  }
  return 'en';
}

let current: Lang = 'en';

export const getLang = (): Lang => current;
export function setLang(lang: Lang): void {
  current = lang;
}

/** Translated app text; `{name}` placeholders are filled from `params`. Falls back to English. */
export function tr(key: MessageKey, params?: Record<string, string | number>): string {
  const text = DICTIONARIES[current][key] ?? (en as Dict)[key] ?? key;
  return format(text, params);
}

/** Text lookup for the graph editor and the compiler: the shader nodes' texts, then the editor's own. */
export function editorText(lang: Lang = current): Text {
  if (lang === 'en') return createText();
  return createText(shaderLocales[lang], editorLocales[lang]);
}

/** A compiler diagnostic in the current language. */
export function diagnosticText(d: Pick<Diagnostic, 'code' | 'warning' | 'params' | 'message'>): string {
  return shaderDiagnosticText(editorText(), d);
}

/** Fills `[data-i18n]` (text), `[data-i18n-title]` (tooltip) and `[data-i18n-aria]` (accessible name) under `root`. */
export function translateDom(root: ParentNode = document): void {
  root.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => {
    el.textContent = tr(el.dataset.i18n as MessageKey);
  });
  root.querySelectorAll<HTMLElement>('[data-i18n-title]').forEach((el) => {
    el.title = tr(el.dataset.i18nTitle as MessageKey);
  });
  root.querySelectorAll<HTMLElement>('[data-i18n-aria]').forEach((el) => {
    el.setAttribute('aria-label', tr(el.dataset.i18nAria as MessageKey));
  });
}
