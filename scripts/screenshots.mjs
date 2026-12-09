// Renders the screenshots used by README.md and docs/ into docs/images/.
//
//   npm run docs:screenshots                 (Playwright's Chromium)
//   PW_CHANNEL=chrome npm run docs:screenshots   (installed Google Chrome)
//
// Starts its own Vite server, opens the app in a headless browser and freezes the shader time,
// so every run gives the same pictures.
import { mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(root, 'docs/images');
const only = process.argv.slice(2); // optional shot names to render

/** Example key → time in seconds the preview is frozen at (a good-looking moment). */
const GALLERY = [
  ['splash', 1.15],
  ['campfire', 3.2],
  ['campfireCycle', 15.4], // the fire low: catching or dying down
  ['godotFire', 2.4],
  ['rainGlass', 6],
  ['rainUmbrella', 4],
  ['tendrils', 5],
  ['psx', 1.4],
  ['final', 1.5],
  ['bump', 1],
  ['noise', 1],
  ['custom', 1.5],
];

const server = await createServer({ root, logLevel: 'error', server: { port: 5195, strictPort: false } });
await server.listen();
const base = server.resolvedUrls.local[0].replace(/\/$/, '');

const browser = await chromium.launch({
  channel: process.env.PW_CHANNEL || undefined,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});

/** A fresh page (empty storage) with the app in `lang` and `theme`. */
async function open({ lang = 'en', theme = 'dark', width = 1920, height = 1080 } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, colorScheme: theme === 'light' ? 'light' : 'dark' });
  await context.addInitScript((t) => {
    if (!sessionStorage.getItem('shot')) {
      localStorage.clear();
      localStorage.setItem('shader-blueprints:theme', t);
      sessionStorage.setItem('shot', '1');
    }
  }, theme);
  const page = await context.newPage();
  page.on('pageerror', (e) => console.error('  page error:', e.message));
  await page.goto(`${base}/?lang=${lang}`);
  await page.waitForSelector('.bpe-node');
  return page;
}

/** Opens an example as a project, freezes time at `time` and fits the graph into the editor. */
async function example(page, key, time, select = true) {
  await page.evaluate(() => (window.__editor = window.shaderApp.editor));
  await page.selectOption('select.js-examples', key);
  await page.waitForFunction(() => window.shaderApp.editor !== window.__editor && document.querySelector('#log li'));
  await settle(page, 2);
  await page.evaluate(
    ([t, sel]) => {
      const app = window.shaderApp;
      app.preview.set('spin', false);
      app.preview.opts.time = t;
      app.editor.fit();
      // Select the effect node, so the details panel shows its settings instead of the graph's.
      const fx =
        app.editor.state.bp.nodes.find((n) => n.type.startsWith('fx.')) ||
        app.editor.state.bp.nodes.find((n) => n.type === 'cv.custom' || n.type === 'out.material');
      if (sel && fx) app.editor.state.select([fx.id]);
    },
    [time, select],
  );
  await settle(page);
}

/** Waits until the preview has drawn a few frames at the frozen time. */
async function settle(page, frames = 6) {
  await page.evaluate(
    (n) =>
      new Promise((done) => {
        let left = n;
        const tick = () => (--left <= 0 ? done() : requestAnimationFrame(tick));
        requestAnimationFrame(tick);
      }),
    frames,
  );
  await page.waitForTimeout(300);
}

/** Screenshot of one element's box (element screenshots wait for animations that never stop). */
async function shotOf(page, selector, path) {
  const box = await page.locator(selector).boundingBox();
  return page.screenshot({ path, clip: box, animations: 'allow' });
}

const shots = {
  /** The whole app, dark theme. */
  async 'overview-dark'() {
    const page = await open();
    await example(page, 'splash', 1.15);
    await page.screenshot({ path: `${outDir}/overview-dark.png` });
    await page.context().close();
  },

  /** The whole app, light theme. */
  async 'overview-light'() {
    const page = await open({ theme: 'light' });
    await example(page, 'rainGlass', 6);
    await page.screenshot({ path: `${outDir}/overview-light.png` });
    await page.context().close();
  },

  /** Russian interface (editor, palette, log). */
  async 'ui-ru'() {
    const page = await open({ lang: 'ru' });
    await example(page, 'psx', 1.4);
    await page.screenshot({ path: `${outDir}/ui-ru.png` });
    await page.context().close();
  },

  /** Several projects in tabs. */
  async tabs() {
    const page = await open();
    for (const [key, t] of [
      ['psx', 1.4],
      ['godotFire', 2.4],
      ['tendrils', 5],
    ])
      await example(page, key, t);
    await page.screenshot({ path: `${outDir}/tabs.png`, clip: { x: 0, y: 0, width: 1920, height: 520 } });
    await page.context().close();
  },

  /** A selected node with its settings in the details panel. */
  async 'node-details'() {
    const page = await open();
    await example(page, 'splash', 1.15);
    await page.evaluate(() => {
      const ed = window.shaderApp.editor;
      ed.state.select(['splash']);
      ed.fit(true);
    });
    await settle(page);
    await shotOf(page, '#graph', `${outDir}/node-details.png`);
    await page.context().close();
  },

  /** The Custom GLSL node: code typed in the details panel. */
  async 'custom-glsl'() {
    const page = await open();
    await example(page, 'custom', 1.5);
    await page.screenshot({ path: `${outDir}/custom-glsl.png` });
    await page.context().close();
  },

  /** The generated GLSL in the editor's code tab. */
  async 'code-view'() {
    const page = await open();
    await example(page, 'godotFire', 2.4);
    await page.evaluate(() => window.shaderApp.editor.setTab('code'));
    await settle(page);
    await shotOf(page, '#graph', `${outDir}/code-view.png`);
    await page.context().close();
  },

  /** A problem in the graph: the log entry points at the node. */
  async diagnostics() {
    const page = await open();
    await page.evaluate(() => {
      const bp = {
        version: 1,
        id: 'bp',
        name: 'Gradient',
        nodes: [
          { id: 'uv', type: 'in.texcoord', pos: [0, 40] },
          { id: 'ramp', type: 'col.ramp', pos: [260, 0], props: { stops: '0:#ff6a00' } },
          { id: 'o', type: 'out.material', pos: [560, 0] },
        ],
        links: [
          { from: ['uv', 'U'], to: ['ramp', 'Fac'] },
          { from: ['ramp', 'Color'], to: ['o', 'Color'] },
        ],
      };
      window.shaderApp.addProject(bp, undefined, 'Gradient');
    });
    await page.waitForSelector('#log li[data-node="ramp"]');
    await page.locator('#log li[data-node="ramp"]').click();
    await page.evaluate(() => window.shaderApp.editor.fit());
    await settle(page);
    await page.screenshot({ path: `${outDir}/diagnostics.png` });
    await page.context().close();
  },

  /** Previews of the examples, put together into one picture. */
  async gallery() {
    const page = await open({ width: 1600, height: 940 });
    const tiles = [];
    for (const [key, t] of GALLERY) {
      await example(page, key, t);
      const name = await page.locator('#tabs .tab-wrap.is-active .tab').textContent();
      const png = await shotOf(page, '#view', `${outDir}/example-${key}.png`);
      tiles.push({ name, src: `data:image/png;base64,${png.toString('base64')}` });
    }
    const cols = 4;
    const size = 300;
    await page.setViewportSize({ width: cols * (size + 8) + 8, height: Math.ceil(tiles.length / cols) * (size + 34) + 8 });
    await page.setContent(`<!doctype html><style>
      body{margin:0;padding:4px;background:#1b1c1f;font:13px system-ui,Segoe UI,sans-serif;color:#d7d9dd;display:grid;grid-template-columns:repeat(${cols},${size}px);gap:0 8px;padding:8px}
      figure{margin:0 0 8px}img{width:${size}px;height:${size}px;object-fit:cover;border-radius:6px;display:block}
      figcaption{padding:5px 2px 0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    </style>${tiles.map((x) => `<figure><img src="${x.src}"><figcaption>${x.name}</figcaption></figure>`).join('')}`);
    await page.screenshot({ path: `${outDir}/gallery.png`, fullPage: true });
    await page.context().close();
  },
};

await mkdir(outDir, { recursive: true });
try {
  for (const [name, shot] of Object.entries(shots)) {
    if (only.length && !only.includes(name)) continue;
    const t = Date.now();
    await shot();
    console.log(`${name}  ${((Date.now() - t) / 1000).toFixed(1)} s`);
  }
} finally {
  await browser.close();
  await server.close();
}
