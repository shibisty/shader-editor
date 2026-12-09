// Texture library panel: thumbnails (click → Image Texture node), drop zone, file picker.
import { tr } from '../i18n';
import type { App } from './app';
import { byId, el } from './dom';

export class TexturesPanel {
  private readonly panel = byId('tex');
  private readonly list = byId('tex-list');
  private readonly input = el('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true });

  constructor(private readonly app: App) {}

  init(): void {
    this.input.onchange = async () => {
      if (this.input.files) await this.addFiles(this.input.files);
      this.input.value = '';
    };
    byId('tex-add').onclick = () => this.input.click();
    this.panel.append(this.input);
    const side = byId('side');
    side.addEventListener('dragover', (e) => {
      if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) {
        e.preventDefault();
        this.panel.classList.add('is-drop');
      }
    });
    side.addEventListener('dragleave', (e) => {
      if (e.target === side || e.target === this.panel) this.panel.classList.remove('is-drop');
    });
    side.addEventListener('drop', async (e) => {
      e.preventDefault();
      this.panel.classList.remove('is-drop');
      if (e.dataTransfer) await this.addFiles(e.dataTransfer.files);
    });
  }

  private async addFiles(files: FileList): Promise<void> {
    for (const f of files) if (f.type.startsWith('image/')) await this.app.library.add(f);
  }

  render(): void {
    const lib = this.app.library;
    this.list.replaceChildren();
    for (const name of lib.names()) {
      const del = el('button', { type: 'button', textContent: '×', title: tr('app.delTip') });
      del.setAttribute('aria-label', `${tr('app.delTip')}: ${name}`);
      del.addEventListener('click', (e) => {
        e.stopPropagation();
        void lib.remove(name);
      });
      const item = el(
        'div',
        { className: 'tex-item', title: tr('app.addNodeTip'), tabIndex: 0 },
        el('img', { src: lib.thumbUrl(name), alt: '' }),
        el('span', { textContent: name }),
        del,
      );
      item.addEventListener('click', () => this.app.addImageNode(name));
      item.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && e.target === item) this.app.addImageNode(name);
      });
      this.list.append(item);
    }
    if (!lib.names().length) this.list.append(el('div', { className: 'tex-hint', textContent: tr('app.dropHint') }));
  }
}
