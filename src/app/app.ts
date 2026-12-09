// Application state and wiring: graph editor, live recompilation, preview, persistence.
import { NodeRegistry, normalizeBlueprint } from 'blueprintsjs';
import type { Blueprint, NodeDef, NodeInstance } from 'blueprintsjs';
import { GraphEditor, PIN_COLORS, CATEGORY_COLORS } from 'blueprintsjs/editor';
import { NODES, IMAGE_OPTIONS, CATEGORY_COLORS as SHADER_CATEGORY_COLORS, SOCKET_COLORS } from '../nodes';
import { compile } from '../compiler';
import { Preview, NoWebGLError, errorLine, nodeAtLine } from '../preview';
import type { PreviewOptions } from '../preview';
import { EXAMPLES, EXAMPLE_PREVIEW, fireFlowFinalExample, noiseExample } from '../examples';
import { TextureLibrary } from '../textures';
import { threeModule } from '../export-three';
import { unityShader } from '../export-unity';
import { diagnosticText, editorText, getLang, setLang, translateDom, tr } from '../i18n';
import type { Lang } from '../i18n';
import { applyTheme, editorTheme, onSystemThemeChange } from '../theme';
import { setEditorTheme } from '../theme/editor-theme';
import type { ThemeMode } from '../theme';
import type { CompileOptions } from '../types';
import { STORAGE_KEYS, settings } from './settings';
import { makeExport, parseImport, BadImportError, fileBase } from './bundle';
import { alertDialog, confirmDialog } from './dialog';
import { byId, download, el } from './dom';
import { renderLog } from './log';
import type { LogItem } from './log';
import { initSplitter } from './splitter';
import { EXAMPLE_LABELS, buildToolbar } from './toolbar';
import { ProjectStore, projectName } from './projects';
import type { Project, ProjectPreview } from './projects';
import { renderTabs } from './tabs';
import { TexturesPanel } from './textures-panel';

/** Data-like images (masks, noise, gradients) default to "Non-colour", the rest to sRGB. */
export const isDataName = (name: string): boolean => /noise|gradient|mask|height|normal|rough|flow|alpha|ramp/i.test(name);

const shaderText = (r: { vertex: string; fragment: string }) => `// ---- vertex ----\n${r.vertex}\n// ---- fragment ----\n${r.fragment}`;

/** Preview settings of a project without its own. */
const DEFAULT_PREVIEW: Required<ProjectPreview> = { mesh: 'sphere', lit: true, srgb: true, spin: true, lowres: false };

export class App {
  readonly registry = new NodeRegistry(NODES);
  readonly library = new TextureLibrary();
  readonly projects = new ProjectStore();
  /** The project shown in the editor. */
  active: Project | null = null;
  preview: Preview | null = null;
  editor: GraphEditor | null = null;
  /** The blueprint as the editor last reported it. */
  current: Blueprint | null = null;
  /** Generated shader pair, as text for the clipboard. */
  lastSource = '';
  /** Library names the current shader samples. */
  lastTextures: string[] = [];
  themeMode: ThemeMode;

  private readonly graphEl = byId('graph');
  private readonly tabsEl = byId('tabs');
  private readonly barEl = byId('bar');
  private readonly logEl = byId('log');
  private readonly canvas = byId<HTMLCanvasElement>('view');
  private readonly textures: TexturesPanel;
  private compileTimer = 0;
  private saveTimer = 0;
  /** The active project has changes not yet written to the store. */
  private dirty = false;

  readonly titleOpt: CompileOptions = {
    title: (def: NodeDef, node: NodeInstance) => node.title || (this.editor ? this.editor.nodeTitle(def, node.type) : def ? def.title : node.type),
  };

  constructor({ lang, theme }: { lang: Lang; theme: ThemeMode }) {
    setLang(lang);
    this.themeMode = theme;
    // Socket and header colours (the editor reads these objects when it draws).
    Object.assign(PIN_COLORS, SOCKET_COLORS);
    Object.assign(CATEGORY_COLORS, SHADER_CATEGORY_COLORS);
    this.textures = new TexturesPanel(this);
  }

  async start(): Promise<void> {
    applyTheme(this.themeMode);
    onSystemThemeChange(() => {
      if (this.themeMode === 'system') applyTheme('system');
    });
    this.applyLangToDocument();
    try {
      this.preview = new Preview(this.canvas);
    } catch (e) {
      const text = e instanceof NoWebGLError ? tr('app.noWebGL') : String(e instanceof Error ? e.message : e);
      this.canvas.parentElement?.append(el('div', { className: 'nogl', textContent: text }));
    }
    this.renderBar();
    initSplitter(byId('split'), byId('side'));
    this.textures.init();
    try {
      await this.library.init();
    } catch (e) {
      console.warn('Texture library:', e);
    }
    this.syncImageOptions();
    for (const name of this.library.names()) await this.uploadTexture(name);
    this.textures.render();
    this.library.onChange(async (kind, name) => {
      this.syncImageOptions();
      if (kind === 'add') await this.uploadTexture(name);
      else this.preview?.deleteTexture(name);
      this.textures.render();
      this.schedule();
    });
    await this.projects.init();
    await this.restorePending();
    // Edits are saved after a short pause. When the page goes away an IndexedDB write may not finish,
    // so the unsaved project is also written synchronously to localStorage and picked up on the next start.
    window.addEventListener('pagehide', () => this.stashPending());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        this.stashPending();
        void this.flush();
      }
    });
    if (!this.projects.list().length) await this.projects.create(this.legacyGraph());
    const saved = settings.project();
    const first = (saved && this.projects.get(saved)) || this.projects.list()[0]!;
    this.openProject(first.id);
  }

  /* ------------------------------------------------------------------ settings */
  setTheme(mode: ThemeMode): void {
    this.themeMode = mode;
    settings.setTheme(mode);
    applyTheme(mode);
    if (this.editor) setEditorTheme(this.editor, editorTheme(mode));
  }

  setLanguage(lang: Lang): void {
    if (lang === getLang()) return;
    setLang(lang);
    settings.setLang(lang);
    this.applyLangToDocument();
    this.renderBar();
    this.textures.render();
    // The editor reads its texts when it is built: rebuild it with the same graph and view.
    const bp = this.editor ? this.editor.state.toJSON() : this.current;
    if (bp) this.mountEditor(bp);
  }

  private applyLangToDocument(): void {
    document.documentElement.lang = getLang();
    translateDom();
  }

  private renderBar(): void {
    this.barEl.replaceChildren(...buildToolbar(this));
  }

  /* ------------------------------------------------------------------ graph */
  /** The graph of the single-graph version (before projects), or the default example. */
  private legacyGraph(): Blueprint {
    const raw = settings.graph();
    if (raw) {
      try {
        return normalizeBlueprint(JSON.parse(raw));
      } catch {
        /* broken storage: start from the example */
      }
    }
    return fireFlowFinalExample();
  }

  /** Saves the active project soon (edits come in bursts). */
  persist(): void {
    this.dirty = true;
    clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => void this.flush(), 300);
  }

  /** Saves the active project now. */
  async flush(): Promise<void> {
    clearTimeout(this.saveTimer);
    this.dirty = false;
    const p = this.active;
    if (!p) return;
    if (this.editor) p.blueprint = this.editor.state.toJSON();
    await this.projects.save(p);
    settings.setPending(null);
  }

  /** Synchronous copy of an unsaved active project (see `start`). */
  private stashPending(): void {
    const p = this.active;
    if (!p || !this.dirty) return;
    if (this.editor) p.blueprint = this.editor.state.toJSON();
    settings.setPending(JSON.stringify({ id: p.id, blueprint: p.blueprint, preview: p.preview }));
  }

  /** Applies a copy left by `stashPending` when the last session closed before saving. */
  private async restorePending(): Promise<void> {
    const raw = settings.pending();
    if (!raw) return;
    try {
      const data = JSON.parse(raw) as { id?: string; blueprint?: unknown; preview?: ProjectPreview };
      const p = data.id ? this.projects.get(data.id) : undefined;
      if (p && data.blueprint && typeof data.blueprint === 'object') {
        p.blueprint = normalizeBlueprint(data.blueprint);
        if (data.preview) p.preview = data.preview;
        await this.projects.save(p);
      }
    } catch (e) {
      console.warn('Unsaved project copy:', e);
    }
    settings.setPending(null);
  }

  /* ------------------------------------------------------------------ projects */
  private renderTabs(): void {
    renderTabs(this.tabsEl, this.projects.list(), this.active?.id ?? null, {
      open: (id) => this.openProject(id),
      create: () => void this.newProject(),
      rename: (id, name) => void this.renameProject(id, name),
      remove: (id) => void this.deleteProject(id),
    });
  }

  /** Shows a project: saves the current one, applies the project's preview settings, rebuilds the editor. */
  openProject(id: string): void {
    const p = this.projects.get(id);
    if (!p) return;
    if (this.active && this.active.id !== id) void this.flush();
    this.active = p;
    settings.setProject(id);
    const pv = { ...DEFAULT_PREVIEW, ...p.preview };
    if (this.preview) for (const k of ['mesh', 'lit', 'srgb', 'spin', 'lowres'] as const) this.preview.set(k, pv[k] as never);
    this.renderBar();
    this.renderTabs();
    this.mountEditor(p.blueprint);
  }

  /** Adds a project and opens it. */
  async addProject(bp: Blueprint, preview?: ProjectPreview, name?: string): Promise<Project> {
    await this.flush();
    const copy = structuredClone(bp);
    copy.name = this.projects.uniqueName((name || bp.name || '').trim() || tr('app.newProjectName'));
    const p = await this.projects.create(copy, preview);
    this.openProject(p.id);
    return p;
  }

  newProject(): Promise<Project> {
    const bp = noiseExample();
    return this.addProject(bp, undefined, tr('app.newProjectName'));
  }

  async renameProject(id: string, name: string): Promise<void> {
    const p = this.projects.get(id);
    if (!p || !name.trim()) return;
    const v = this.projects.uniqueName(name.trim(), id);
    if (p === this.active && this.editor) {
      this.editor.state.setMeta({ name: v });
      p.blueprint = this.editor.state.toJSON();
    } else {
      p.blueprint.name = v;
    }
    await this.projects.save(p);
    this.renderTabs();
  }

  async deleteProject(id: string): Promise<void> {
    const p = this.projects.get(id);
    if (!p || !(await confirmDialog(tr('app.deleteProjectAsk', { name: projectName(p) || tr('app.untitled') }), tr('app.delete')))) return;
    const list = this.projects.list();
    const i = list.findIndex((x) => x.id === id);
    await this.projects.remove(id);
    if (this.active?.id !== id) {
      this.renderTabs();
      return;
    }
    this.active = null;
    const next = this.projects.list()[Math.max(0, i - 1)];
    if (next) this.openProject(next.id);
    else await this.newProject();
  }

  /** Preview switch from the toolbar: applies it and remembers it in the project. */
  setPreviewOption<K extends keyof ProjectPreview>(key: K, value: NonNullable<ProjectPreview[K]>): void {
    this.preview?.set(key, value as PreviewOptions[K]);
    if (this.active) {
      this.active.preview = { ...this.active.preview, [key]: value };
      this.dirty = true;
      void this.flush(); // a single click: save it now
    }
  }

  mountEditor(bp: Blueprint): void {
    this.editor?.destroy();
    this.current = bp;
    this.editor = new GraphEditor({
      blueprint: bp,
      registry: this.registry,
      t: editorText(),
      embedded: true,
      clipboardKey: STORAGE_KEYS.clipboard,
      code: (b) => shaderText(compile(b, this.registry, this.titleOpt)),
      onChange: (b) => {
        const renamed = b.name !== this.current?.name;
        this.current = b;
        if (this.active) this.active.blueprint = b;
        if (renamed) this.renderTabs();
        this.schedule();
        this.persist();
      },
      // "Done" would remove the editor from the page: keep it open instead.
      onClose: (b) => setTimeout(() => this.mountEditor(b), 0),
    }).mount(this.graphEl);
    setEditorTheme(this.editor, editorTheme(this.themeMode));
    this.current = this.editor.state.toJSON();
    this.recompile();
  }

  private schedule(): void {
    clearTimeout(this.compileTimer);
    this.compileTimer = window.setTimeout(() => this.recompile(), 60);
  }

  recompile(): void {
    const bp = this.current;
    if (!bp) return;
    const r = compile(bp, this.registry, this.titleOpt);
    this.lastSource = shaderText(r);
    this.lastTextures = r.textures;
    const items: LogItem[] = r.diagnostics.map((d) => ({ severity: d.severity, text: diagnosticText(d), node: d.nodeId }));
    for (const name of r.textures) {
      if (this.library.has(name)) continue;
      const node = bp.nodes.find((n) => n.type === 'tex.image' && String(n.props?.texture ?? '').trim() === name);
      items.push({ severity: 'warning', text: tr('app.texMissing', { name }), node: node?.id });
    }
    let ok = !r.hasErrors;
    if (this.preview) {
      const res = this.preview.setShader(r.vertex, r.fragment, r.textures);
      if (!res.ok) {
        ok = false;
        const line = errorLine(res.log);
        const stage = res.stage === 'vertex' ? tr('app.stageVertex') : tr('app.stageFragment');
        items.unshift({
          severity: 'error',
          text: tr('app.glslError', { stage, message: res.log.trim().split('\n')[0] ?? '' }),
          node: line ? nodeAtLine(res.stage === 'vertex' ? r.vertex : r.fragment, line) : null,
        });
      }
    }
    renderLog(
      this.logEl,
      items,
      ok,
      (id) => this.editor?.focusNode(id),
      (id) => bp.nodes.some((n) => n.id === id),
    );
  }

  /* ------------------------------------------------------------------ actions */
  async copyGlsl(): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(this.lastSource);
      return true;
    } catch {
      return false;
    }
  }

  async exportJson(): Promise<void> {
    const bp = this.editor ? this.editor.state.toJSON() : this.current;
    if (!bp) return;
    const data = makeExport(bp, await this.library.exportNames(this.lastTextures));
    download(`${fileBase(bp.name)}.blueprint.json`, JSON.stringify(data, null, 2), 'application/json');
  }

  exportUnity(): void {
    if (this.current) download(`${fileBase(this.current.name)}.shader`, unityShader(this.current, this.registry, this.titleOpt).text, 'text/plain');
  }

  exportThree(): void {
    if (this.current)
      download(`${fileBase(this.current.name)}.material.js`, threeModule(compile(this.current, this.registry, this.titleOpt)), 'text/javascript');
  }

  async importFile(file: File): Promise<void> {
    try {
      const { blueprint, textures } = parseImport(JSON.parse(await file.text()));
      await this.library.importAll(textures);
      await this.addProject(
        blueprint,
        undefined,
        blueprint.name && blueprint.name !== 'Shader' ? blueprint.name : file.name.replace(/\.blueprint\.json$|\.json$/i, ''),
      );
    } catch (e) {
      const error = e instanceof BadImportError ? tr('app.importBadFormat') : e instanceof Error ? e.message : String(e);
      await alertDialog(tr('app.importError', { error }));
    }
  }

  /** Opens an example as a new project. */
  async loadExample(key: string): Promise<void> {
    const make = EXAMPLES[key];
    const label = EXAMPLE_LABELS[key];
    if (make) await this.addProject(make(), EXAMPLE_PREVIEW[key], label ? tr(label) : undefined);
  }

  /* ------------------------------------------------------------------ textures */
  private syncImageOptions(): void {
    IMAGE_OPTIONS.splice(0, IMAGE_OPTIONS.length, ...this.library.names().map((n) => ({ value: n, label: n })));
  }

  private async uploadTexture(name: string): Promise<void> {
    if (!this.preview) return;
    try {
      this.preview.setTexture(name, await this.library.bitmap(name));
    } catch (e) {
      console.warn(`Texture "${name}":`, e);
    }
  }

  addImageNode(name: string): void {
    const ed = this.editor;
    if (!ed) return;
    const r = this.graphEl.getBoundingClientRect();
    const [x, y] = ed.toGraph(r.left + r.width / 2, r.top + r.height / 2);
    const id = ed.state.addNode('tex.image', [Math.round(x - 110), Math.round(y - 80)]);
    if (!id) return;
    ed.state.setProps(id, { texture: name, space: isDataName(name) ? 'data' : 'srgb' });
    ed.refresh();
    ed.focusNode(id);
  }
}
