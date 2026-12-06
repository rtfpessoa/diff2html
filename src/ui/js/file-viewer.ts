import { Diff2HtmlConfig, parse } from '../../diff2html';
import { colorSchemeToCss, filenameDiff } from '../../render-utils';
import { ColorSchemeType, DiffFile } from '../../types';

export function fileLabels(files: DiffFile[]): string[] {
  const labels = files.map(filenameDiff);
  const totals = new Map<string, number>();
  for (const label of labels) totals.set(label, (totals.get(label) ?? 0) + 1);

  const seen = new Map<string, number>();
  const decorated = labels.map(label => {
    const total = totals.get(label)!;
    if (total === 1) return label;
    const occurrence = (seen.get(label) ?? 0) + 1;
    seen.set(label, occurrence);
    return `${label} (${occurrence} of ${total})`;
  });
  // A real filename can already end with the generated occurrence suffix.
  return new Set(decorated).size === decorated.length
    ? decorated
    : labels.map((label, index) => `${index + 1}. ${label}`);
}

export function getFileContent(control: HTMLElement, selector: string): Element | null | undefined {
  return control.closest('.d2h-file-wrapper')?.querySelector(selector);
}

const viewedSelector = '.d2h-file-collapse .d2h-file-collapse-input[type="checkbox"]';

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
  config: Diff2HtmlConfig & { fileContentToggle?: boolean },
  drawFile: (body: HTMLElement, file: DiffFile) => void,
): void {
  const files = typeof diffInput === 'string' ? parse(diffInput, config) : [...diffInput];
  const document = target.ownerDocument;
  const viewer = document.createElement('div');
  viewer.className = `d2h-file-viewer ${colorSchemeToCss(config.colorScheme ?? ColorSchemeType.LIGHT)}`;
  if (files.length === 0) {
    viewer.textContent = 'No changed files';
    target.replaceChildren(viewer);
    return;
  }

  const label = document.createElement('label');
  label.className = 'd2h-file-viewer-picker';
  const picker = document.createElement('select');
  picker.className = 'd2h-file-viewer-select';
  label.append('Changed file ', picker);
  for (const [index, name] of fileLabels(files).entries()) {
    const option = document.createElement('option');
    option.value = String(index);
    option.textContent = name;
    picker.append(option);
  }

  const message = document.createElement('div');
  message.className = 'd2h-file-viewer-status';
  message.setAttribute('role', 'status');
  const display = document.createElement('div');
  display.className = 'd2h-file-viewer-body';
  viewer.append(label, message, display);

  const viewed = new Map<number, boolean>();
  let active = 0;
  function render(index: number): HTMLElement {
    const body = document.createElement('div');
    drawFile(body, files[index]);
    const saved = viewed.get(index);
    if (config.fileContentToggle && saved !== undefined) restoreViewed(body, saved);
    return body;
  }

  // Initialize the full first view before taking ownership of the caller's target.
  display.replaceChildren(render(active));
  picker.value = String(active);
  picker.addEventListener('change', () => {
    const next = picker.selectedIndex;
    if (next < 0) {
      picker.value = String(active);
      return;
    }
    if (next === active) return;

    if (config.fileContentToggle) {
      const checkbox = display.querySelector<HTMLInputElement>(viewedSelector);
      if (checkbox !== null) viewed.set(active, checkbox.checked);
    }
    try {
      // A failed template or highlighter must not replace the active file or its handlers.
      display.replaceChildren(render(next));
      active = next;
      message.textContent = '';
    } catch (_error) {
      picker.value = String(active);
      message.textContent = 'Could not display the selected file.';
    }
  });
  target.replaceChildren(viewer);
}
