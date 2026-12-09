// Toolbar under the preview: mesh and preview switches, examples, exports, theme and language.
import { LANGS, LANG_NAMES, getLang, tr } from '../i18n';
import type { Lang, MessageKey } from '../i18n';
import { THEME_MODES } from '../theme';
import type { ThemeMode } from '../theme';
import type { MeshKind, PreviewOptions } from '../preview';
import type { App } from './app';
import { el } from './dom';

const EXAMPLE_ITEMS: [string, MessageKey][] = [
  ['final', 'app.exFinal'],
  ['finalTex', 'app.exFinalTex'],
  ['fire', 'app.exFire'],
  ['noise', 'app.exNoise'],
  ['normal', 'app.exNormal'],
  ['bump', 'app.exBump'],
  ['custom', 'app.exCustom'],
  ['tendrils', 'app.exTendrils'],
  ['rainGlass', 'app.exRainGlass'],
  ['rainUmbrella', 'app.exRainUmbrella'],
  ['psx', 'app.exPsx'],
  ['psxPalette', 'app.exPsxPalette'],
  ['godotFire', 'app.exGodotFire'],
  ['campfire', 'app.exCampfire'],
  ['campfireCycle', 'app.exCampfireCycle'],
  ['splash', 'app.exSplash'],
];

/** Example key → its name (also the name of the project it opens as). */
export const EXAMPLE_LABELS: Record<string, MessageKey> = Object.fromEntries(EXAMPLE_ITEMS);

const THEME_LABELS: Record<ThemeMode, MessageKey> = { dark: 'app.themeDark', light: 'app.themeLight', system: 'app.themeSystem' };

export function buildToolbar(app: App): HTMLElement[] {
  const opts: PreviewOptions | undefined = app.preview?.opts;

  const mesh = el('select', { className: 'js-mesh', title: tr('app.previewMesh') });
  (
    [
      ['sphere', 'app.sphere'],
      ['cube', 'app.cube'],
      ['plane', 'app.plane'],
    ] as const
  ).forEach(([v, key]) => mesh.append(new Option(tr(key), v, false, opts?.mesh === v)));
  mesh.onchange = () => app.setPreviewOption('mesh', mesh.value as MeshKind);

  const check = (key: 'lit' | 'srgb' | 'spin' | 'lowres', label: MessageKey) => {
    const input = el('input', { type: 'checkbox', checked: opts ? opts[key] : key !== 'lowres', dataset: { option: key } });
    input.onchange = () => app.setPreviewOption(key, input.checked);
    return el('label', {}, input, tr(label));
  };

  const examples = el('select', { className: 'js-examples', title: tr('app.examplesTip') });
  examples.append(new Option(tr('app.examples'), ''));
  for (const [v, key] of EXAMPLE_ITEMS) examples.append(new Option(tr(key), v));
  examples.onchange = () => {
    const v = examples.value;
    examples.value = '';
    void app.loadExample(v);
  };

  const button = (key: MessageKey, onClick: (b: HTMLButtonElement) => void, tip?: MessageKey) => {
    const b = el('button', { type: 'button', textContent: tr(key), ...(tip ? { title: tr(tip) } : {}) });
    b.onclick = () => onClick(b);
    return b;
  };
  const copy = button('app.copy', async (b) => {
    b.textContent = (await app.copyGlsl()) ? tr('app.copied') : '✗';
    setTimeout(() => (b.textContent = tr('app.copy')), 1200);
  });
  const three = button('app.exportThree', () => app.exportThree(), 'app.exportThreeTip');
  const unity = button('app.exportUnity', () => app.exportUnity(), 'app.exportUnityTip');
  const exp = button('app.exportJson', () => void app.exportJson());

  const file = el('input', { type: 'file', accept: '.json,application/json', hidden: true });
  file.onchange = () => {
    const f = file.files?.[0];
    file.value = '';
    if (f) void app.importFile(f);
  };
  const imp = button('app.importJson', () => file.click());

  const theme = el('select', { className: 'js-theme', title: tr('app.theme') });
  for (const m of THEME_MODES) theme.append(new Option(tr(THEME_LABELS[m]), m, false, m === app.themeMode));
  theme.onchange = () => app.setTheme(theme.value as ThemeMode);

  const lang = el('select', { className: 'js-lang', title: tr('app.language') });
  for (const l of LANGS) lang.append(new Option(LANG_NAMES[l], l, false, l === getLang()));
  lang.onchange = () => app.setLanguage(lang.value as Lang);

  return [
    mesh,
    check('lit', 'app.lit'),
    check('srgb', 'app.srgb'),
    check('spin', 'app.spin'),
    check('lowres', 'app.lowres'),
    el('span', { className: 'grow' }),
    examples,
    copy,
    three,
    unity,
    exp,
    imp,
    file,
    el('span', { className: 'bar-break' }),
    el('label', { className: 'bar-field' }, tr('app.theme'), theme),
    el('label', { className: 'bar-field' }, tr('app.language'), lang),
  ];
}
