import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const errors = (page: Page) => {
  const list: string[] = [];
  page.on('pageerror', (e) => list.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/favicon|404/.test(m.text())) list.push(m.text());
  });
  return list;
};

const ready = (page: Page) => page.waitForSelector('.bpe-node');

test('boots with the default graph, compiles it, no errors', async ({ page }) => {
  const errs = errors(page);
  await page.goto('/?lang=en');
  await ready(page);
  await expect(page.locator('#log li.is-ok')).toHaveText('Shader compiled');
  expect(await page.locator('.bpe-node').count()).toBeGreaterThan(30);
  expect(errs).toEqual([]);
});

test('dark by default, theme switch applies to the app and the editor and persists', async ({ page }) => {
  await page.goto('/?lang=en');
  await ready(page);
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('.bpe')).toHaveAttribute('data-theme', 'dark');
  await page.selectOption('select.js-theme', 'light');
  await expect(html).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('.bpe')).toHaveAttribute('data-theme', 'light');
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bg).toBe('rgb(244, 245, 247)');
  await page.reload();
  await ready(page);
  await expect(html).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('select.js-theme')).toHaveValue('light');
});

test('system theme follows the OS setting', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/?lang=en');
  await ready(page);
  await page.selectOption('select.js-theme', 'system');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('.bpe')).toHaveAttribute('data-theme', 'auto');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  const editorBg = await page.locator('.bpe-canvas').evaluate((e) => getComputedStyle(e).backgroundColor);
  expect(editorBg).toBe('rgb(27, 28, 31)');
});

test('the saved theme is applied before the app script runs (no flash)', async ({ page }) => {
  await page.goto('/?lang=en');
  await page.evaluate(() => localStorage.setItem('shader-blueprints:theme', 'light'));
  await page.route('**/src/main.ts', (route) => route.abort()); // the app never starts
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

test('language switch translates the toolbar, the editor and the log, and persists', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.goto('/?lang=en');
  await ready(page);
  await page.selectOption('select.js-lang', 'uk');
  await expect(page.locator('html')).toHaveAttribute('lang', 'uk');
  await expect(page.locator('#log li.is-ok')).toHaveText('Шейдер скомпільовано');
  await expect(page.locator('#tex-title')).toHaveText('Текстури');
  await expect(page.locator('.bpe-palette')).toContainText('Шум');
  await expect(page.locator('select.js-theme option[value="dark"]')).toHaveText('Темна');
  // the graph survives the rebuild of the editor
  expect(await page.locator('.bpe-node').count()).toBeGreaterThan(30);
  await page.goto('/');
  await ready(page);
  await expect(page.locator('html')).toHaveAttribute('lang', 'uk');
  await page.selectOption('select.js-lang', 'ru');
  await expect(page.locator('#log li.is-ok')).toHaveText('Шейдер скомпилирован');
});

test('examples open as new project tabs with their own preview settings', async ({ page }) => {
  await page.goto('/?lang=en');
  await ready(page);
  const tabs = page.locator('#tabs .tab');
  await expect(tabs).toHaveCount(1);
  await page.selectOption('select.js-examples', 'rainGlass');
  await expect(tabs).toHaveCount(2);
  await expect(page.locator('#tabs .tab-wrap.is-active .tab')).toHaveText('Rain on Glass');
  await expect(page.locator('#log li.is-ok')).toHaveText('Shader compiled');
  await expect(page.locator('#bar select').first()).toHaveValue('plane'); // full-screen effect
  // the first project keeps its sphere
  await tabs.first().click();
  await expect(page.locator('#bar select').first()).toHaveValue('sphere');
});

test('projects: create, rename, switch, delete; kept across reloads', async ({ page }) => {
  await page.goto('/?lang=en');
  await ready(page);
  const tabs = page.locator('#tabs .tab');
  const active = page.locator('#tabs .tab-wrap.is-active .tab');
  await page.locator('#tabs .tab-add').click();
  await expect(tabs).toHaveCount(2);
  await expect(active).toHaveText('Shader 2');
  await expect(page.locator('.bpe-node')).toHaveCount(4); // the starter graph

  await active.dblclick();
  await page.locator('#tabs .tab-input').fill('Lava');
  await page.keyboard.press('Enter');
  await expect(active).toHaveText('Lava');
  await expect(page.locator('.bpe-name')).toHaveValue('Lava'); // the editor shows the same name

  // an edit in one project does not leak into another
  await tabs.first().click();
  const firstCount = await page.locator('.bpe-node').count();
  await page.locator('#tabs .tab', { hasText: 'Lava' }).click();
  await expect(page.locator('.bpe-node')).toHaveCount(4);

  await page.reload();
  await ready(page);
  await expect(tabs).toHaveCount(2);
  await expect(active).toHaveText('Lava'); // the last open project comes back

  await page.locator('#tabs .tab-wrap.is-active .tab-close').click();
  const dialog = page.locator('dialog.dlg');
  await expect(dialog).toContainText('Delete the project “Lava”?');
  await dialog.getByRole('button', { name: 'Delete' }).click();
  await expect(tabs).toHaveCount(1);
  await expect(page.locator('.bpe-node')).toHaveCount(firstCount);
});

test('deleting the last project leaves a fresh one', async ({ page }) => {
  await page.goto('/?lang=en');
  await ready(page);
  await page.locator('#tabs .tab-close').click();
  await page.locator('dialog.dlg').getByRole('button', { name: 'Delete' }).click();
  await expect(page.locator('#tabs .tab')).toHaveCount(1);
  await expect(page.locator('#tabs .tab')).toHaveText('Shader');
  await expect(page.locator('.bpe-node')).toHaveCount(4);
});

test('importing a file that is not a graph shows a translated error', async ({ page }) => {
  await page.goto('/?lang=ru');
  await ready(page);
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Импорт' }).click();
  await (await chooser).setFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"hello":1}') });
  await expect(page.locator('dialog.dlg')).toContainText('Это не граф и не бандл Shader Blueprints');
});

test('a diagnostic in the log focuses its node', async ({ page }) => {
  await page.goto('/?lang=en');
  await page.evaluate(() => {
    const bp = {
      version: 1,
      id: 'bp',
      name: 'Shader',
      nodes: [
        { id: 'ramp', type: 'col.ramp', pos: [0, 0], props: { stops: '0:#000' } },
        { id: 'o', type: 'out.material', pos: [300, 0] },
      ],
      links: [{ from: ['ramp', 'Color'], to: ['o', 'Color'] }],
    };
    localStorage.setItem('shader-blueprints:v1', JSON.stringify(bp));
  });
  await page.reload();
  await ready(page);
  const item = page.locator('#log li[data-node="ramp"]');
  await expect(item).toContainText('A ramp needs at least two stops');
  await item.click();
  await expect(page.locator('.bpe-node[data-id="ramp"]')).toHaveClass(/is-selected/);
});

test('importing a graph opens it as a new project named after the file', async ({ page }) => {
  await page.goto('/?lang=en');
  await ready(page);
  const graph = {
    version: 1,
    id: 'bp',
    name: 'Shader',
    nodes: [
      { id: 'v', type: 'in.value', pos: [0, 0], props: { value: 0.25 } },
      { id: 'o', type: 'out.material', pos: [300, 0] },
    ],
    links: [{ from: ['v', 'Value'], to: ['o', 'Alpha'] }],
  };
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Import' }).click();
  await (await chooser).setFiles({ name: 'my-glow.blueprint.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(graph)) });
  await expect(page.locator('#tabs .tab')).toHaveCount(2);
  await expect(page.locator('#tabs .tab-wrap.is-active .tab')).toHaveText('my-glow');
  await expect(page.locator('.bpe-node')).toHaveCount(2);
});

test('PSX example: cube, low-res preview, compiles; low res is saved with the project', async ({ page }) => {
  await page.goto('/?lang=en');
  await ready(page);
  await page.selectOption('select.js-examples', 'psx');
  await expect(page.locator('#tabs .tab-wrap.is-active .tab')).toHaveText('PSX: vertex lit');
  await expect(page.locator('#log li.is-ok')).toHaveText('Shader compiled');
  await expect(page.locator('select.js-mesh')).toHaveValue('cube');
  await expect(page.locator('input[data-option="lowres"]')).toBeChecked();
  expect(await page.locator('#view').evaluate((c: HTMLCanvasElement) => c.height)).toBe(240);
  await page.locator('input[data-option="lowres"]').uncheck();
  expect(await page.locator('#view').evaluate((c: HTMLCanvasElement) => c.height)).toBeGreaterThan(240);
  await page.reload();
  await ready(page);
  await expect(page.locator('input[data-option="lowres"]')).not.toBeChecked();
});

test('an edit made just before leaving the page is not lost', async ({ page }) => {
  await page.goto('/?lang=en');
  await ready(page);
  await page.evaluate(() => {
    const ed = window.shaderApp!.editor!;
    ed.state.setMeta({ name: 'Saved on leave' });
  });
  await page.reload(); // well within the 300 ms save delay
  await ready(page);
  await expect(page.locator('#tabs .tab-wrap.is-active .tab')).toHaveText('Saved on leave');
});
