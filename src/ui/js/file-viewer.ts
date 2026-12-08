import { Diff2HtmlConfig, parse } from '../../diff2html';
import { FileListRenderer } from '../../file-list-renderer';
import HoganJsUtils from '../../hoganjs-utils';
import { colorSchemeToCss } from '../../render-utils';
import { ColorSchemeType, DiffFile } from '../../types';

export function oversizedFileDiffLineCount(file: DiffFile, limit?: number): number | undefined {
  if (limit === undefined) return undefined;
  const count = file.blocks.reduce((total, block) => total + block.lines.length, 0);
  return count > limit ? count : undefined;
}

export function getFileContent(control: HTMLElement, selector: string): Element | null | undefined {
  return control.closest('.d2h-file-wrapper')?.querySelector(selector);
}

const viewedSelector = '.d2h-file-collapse .d2h-file-collapse-input[type="checkbox"]';

function renderFileList(document: Document, files: DiffFile[], config: Diff2HtmlConfig): HTMLElement {
  const template = document.createElement('template');
  const renderer = new FileListRenderer(new HoganJsUtils(config), { colorScheme: config.colorScheme });
  template.innerHTML = renderer.render(files);
  const list = template.content.firstElementChild;
  if (!(list instanceof HTMLElement)) throw new Error('The file list template must render one element.');
  list.classList.add('d2h-file-viewer-files');
  return list;
}

function restoreViewed(body: HTMLElement, viewed: boolean): void {
  const checkbox = body.querySelector<HTMLInputElement>(viewedSelector);
  const control = checkbox?.closest<HTMLElement>('.d2h-file-collapse');
  if (checkbox == null || control == null) return;

  const regions = ['.d2h-file-diff', '.d2h-files-diff'].map(selector => getFileContent(control, selector));
  if (regions.every(region => region == null)) return;

  checkbox.checked = viewed;
  control.classList.toggle('d2h-selected', viewed);
  regions.forEach(region => region?.classList.toggle('d2h-d-none', viewed));
}

export function mountFileViewer(
  target: HTMLElement,
  diffInput: string | DiffFile[],
  config: Diff2HtmlConfig & { fileContentToggle?: boolean; maxFileDiffLines?: number },
  drawFile: (body: HTMLElement, file: DiffFile, fileIndex: number) => void,
): void {
  const limit = config.maxFileDiffLines;
  if (limit !== undefined && (!Number.isSafeInteger(limit) || limit < 0)) {
    throw new RangeError('maxFileDiffLines must be a nonnegative safe integer.');
  }
  const files = typeof diffInput === 'string' ? parse(diffInput, config) : [...diffInput];
  const document = target.ownerDocument;
  const viewer = document.createElement('div');
  viewer.className = `d2h-file-viewer ${colorSchemeToCss(config.colorScheme ?? ColorSchemeType.LIGHT)}`;
  if (files.length === 0) {
    viewer.textContent = 'No changed files';
    target.replaceChildren(viewer);
    return;
  }

  const list = renderFileList(document, files, config);
  const lines = Array.from(list.querySelectorAll('.d2h-file-list-line'));
  const links = lines.map(line => line.querySelector<HTMLAnchorElement>('.d2h-file-name'));

  const message = document.createElement('div');
  message.className = 'd2h-file-viewer-status';
  message.setAttribute('role', 'status');
  const display = document.createElement('div');
  display.className = 'd2h-file-viewer-body';
  viewer.append(list, message, display);

  interface Prompt {
    warning: string;
  }
  const viewed = new Map<number, boolean>();
  // Files the user chose to show anyway; like Viewed, remembered while the viewer is mounted.
  const confirmed = new Set<number>();
  let active = 0;
  let requested = 0;
  let pending: Prompt | undefined;
  let selectionRequest = 0;

  function showStatus(error?: string): void {
    message.textContent = [pending?.warning, error].filter(Boolean).join(' ');
  }

  function render(index: number): HTMLElement {
    const body = document.createElement('div');
    drawFile(body, files[index], index);
    const saved = viewed.get(index);
    if (config.fileContentToggle && saved !== undefined) restoreViewed(body, saved);
    return body;
  }

  function prepare(index: number): { body: HTMLElement; prompt?: Prompt } {
    const oversizedCount = confirmed.has(index) ? undefined : oversizedFileDiffLineCount(files[index], limit);
    if (oversizedCount === undefined) return { body: render(index) };

    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Show anyway';
    const prompt = { warning: `This file has ${oversizedCount} diff lines (limit: ${limit}). Rendering may be slow.` };
    const isCurrent = () =>
      viewer.parentNode === target &&
      active === index &&
      requested === index &&
      pending === prompt &&
      button.parentNode === display;
    let busy = false;
    button.addEventListener('click', () => {
      if (busy || !isCurrent()) return;
      busy = true;
      try {
        const body = render(index);
        // User callbacks can synchronously switch files or remount the viewer during draw.
        if (!isCurrent()) return;
        confirmed.add(index);
        commit(index, { body });
        if (viewer.parentNode === target && active === index && requested === index && display.firstChild === body) {
          links[index]?.focus();
        }
      } catch (_error) {
        if (isCurrent()) showStatus('Could not display this file.');
      } finally {
        busy = false;
      }
    });
    return { body: button, prompt };
  }

  function markActive(): void {
    lines.forEach((line, index) => line.classList.toggle('d2h-file-viewer-active', index === active));
    links.forEach((link, index) => {
      if (index === active) link?.setAttribute('aria-current', 'true');
      else link?.removeAttribute('aria-current');
    });
  }

  function commit(index: number, view: ReturnType<typeof prepare>): void {
    if (limit === undefined) {
      // Keep the unguarded viewer's insertion order, including for custom templates.
      display.replaceChildren(view.body);
      active = index;
      requested = index;
      markActive();
      message.textContent = '';
      return;
    }
    // Connecting a custom element can synchronously request another selection.
    pending = view.prompt;
    active = index;
    requested = index;
    markActive();
    showStatus();
    display.replaceChildren(view.body);
  }

  // Initialize the first view before taking ownership of the caller's target.
  commit(active, prepare(active));
  function select(next: number): void {
    if (next === active) return;
    if (limit !== undefined && viewer.parentNode !== target) return;
    requested = next;
    const request = ++selectionRequest;
    const stillRequested = () =>
      limit === undefined || (viewer.parentNode === target && selectionRequest === request && requested === next);
    if (config.fileContentToggle && pending === undefined) {
      const checkbox = display.querySelector<HTMLInputElement>(viewedSelector);
      if (checkbox !== null) viewed.set(active, checkbox.checked);
    }
    try {
      // A failed template or highlighter must not replace the active file or its handlers.
      const view = prepare(next);
      if (stillRequested()) commit(next, view);
    } catch (_error) {
      if (!stillRequested()) return;
      requested = active;
      showStatus('Could not display the selected file.');
    }
  }

  list.addEventListener('click', event => {
    const line = event.target instanceof Element ? event.target.closest('.d2h-file-list-line') : null;
    const index = line === null ? -1 : lines.indexOf(line);
    if (index === -1) return;
    // The summary links point at file ids that this viewer does not render.
    event.preventDefault();
    select(index);
  });
  target.replaceChildren(viewer);
}
