/**
 * @jest-environment jsdom
 */
import { parse } from '../diff2html';
import { ColorSchemeType, DiffFile } from '../types';
import { Diff2HtmlUI } from '../ui/js/diff2html-ui-base';

const change = (path: string) =>
  [`diff --git a/${path} b/${path}`, `--- a/${path}`, `+++ b/${path}`, '@@ -1 +1 @@', '-old', '+new', ''].join('\n');

const diff = change('first.js') + change('second.js') + change('third.js');

function mount(input: string | DiffFile[], options = {}): HTMLElement {
  const target = document.createElement('div');
  target.innerHTML = '<p>previous content</p>';
  document.body.replaceChildren(target);
  Diff2HtmlUI.mountFileViewer(target, input, { highlight: false, ...options });
  return target;
}

function select(target: HTMLElement, index: number): void {
  const picker = target.querySelector<HTMLSelectElement>('.d2h-file-viewer-select')!;
  picker.value = String(index);
  picker.dispatchEvent(new Event('change'));
}

const renderedNames = (target: HTMLElement) =>
  Array.from(target.querySelectorAll('.d2h-file-name')).map(name => name.textContent);
const status = (target: HTMLElement) => target.querySelector('.d2h-file-viewer-status')!.textContent;
const viewedInput = (target: HTMLElement) => target.querySelector<HTMLInputElement>('.d2h-file-collapse-input')!;
const isCollapsed = (target: HTMLElement) => target.querySelector('.d2h-file-diff')!.classList.contains('d2h-d-none');

describe('file viewer', () => {
  it('replaces the target with a picker and renders only the first file', () => {
    const target = mount(diff);

    expect(target.textContent).not.toContain('previous content');
    expect(Array.from(target.querySelectorAll('option')).map(option => option.textContent)).toEqual([
      'first.js',
      'second.js',
      'third.js',
    ]);
    expect(target.querySelector<HTMLSelectElement>('.d2h-file-viewer-select')!.value).toBe('0');
    expect(renderedNames(target)).toEqual(['first.js']);
    expect(target.querySelector('.d2h-file-list')).toBeNull();
  });

  it('renders only the selected file when the selection changes', () => {
    const target = mount(diff);

    select(target, 2);

    expect(renderedNames(target)).toEqual(['third.js']);
    expect(target.querySelectorAll('.d2h-file-wrapper')).toHaveLength(1);
    expect(status(target)).toBe('');
  });

  it('restores the Viewed state of a file when it is selected again', () => {
    const target = mount(diff);

    viewedInput(target).closest<HTMLElement>('.d2h-file-collapse')!.click();
    expect([viewedInput(target).checked, isCollapsed(target)]).toEqual([true, true]);

    select(target, 1);
    expect([viewedInput(target).checked, isCollapsed(target)]).toEqual([false, false]);

    select(target, 0);
    expect(renderedNames(target)).toEqual(['first.js']);
    expect([viewedInput(target).checked, isCollapsed(target)]).toEqual([true, true]);
  });

  it('keeps the current file and selection when the next file fails to render', () => {
    const files = parse(diff);
    // A file without blocks makes the renderer throw.
    files[1] = { ...files[1], blocks: undefined as unknown as DiffFile['blocks'] };
    const target = mount(files);

    select(target, 1);

    expect(renderedNames(target)).toEqual(['first.js']);
    expect(target.querySelector<HTMLSelectElement>('.d2h-file-viewer-select')!.value).toBe('0');
    expect(status(target)).toBe('Could not display the selected file.');

    select(target, 2);
    expect(renderedNames(target)).toEqual(['third.js']);
    expect(status(target)).toBe('');
  });

  it('leaves the target untouched when the first file fails to render', () => {
    const files = parse(diff);
    files[0] = { ...files[0], blocks: undefined as unknown as DiffFile['blocks'] };
    const target = document.createElement('div');
    target.innerHTML = '<p>previous content</p>';

    expect(() => Diff2HtmlUI.mountFileViewer(target, files, { highlight: false })).toThrow();
    expect(target.innerHTML).toBe('<p>previous content</p>');
  });

  it('shows a message for a diff without files', () => {
    const target = mount('');

    expect(target.querySelector('.d2h-file-viewer')!.textContent).toBe('No changed files');
    expect(target.querySelector('select')).toBeNull();
  });

  it('applies the configured color scheme to the viewer controls', () => {
    const viewerClasses = (colorScheme?: ColorSchemeType) =>
      Array.from(mount(diff, { colorScheme }).querySelector('.d2h-file-viewer')!.classList);

    expect(viewerClasses()).toEqual(['d2h-file-viewer', 'd2h-light-color-scheme']);
    expect(viewerClasses(ColorSchemeType.DARK)).toEqual(['d2h-file-viewer', 'd2h-dark-color-scheme']);
    expect(viewerClasses(ColorSchemeType.AUTO)).toEqual(['d2h-file-viewer', 'd2h-auto-color-scheme']);
  });
});
