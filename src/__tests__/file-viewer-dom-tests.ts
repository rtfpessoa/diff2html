/**
 * @vitest-environment jsdom
 */
import { describe, expect, it } from 'vitest';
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

const fileLinks = (target: HTMLElement) =>
  Array.from(target.querySelectorAll<HTMLAnchorElement>('.d2h-file-viewer-files .d2h-file-name'));

function select(target: HTMLElement, index: number): void {
  fileLinks(target)[index].click();
}

const activeIndex = (target: HTMLElement) =>
  fileLinks(target).findIndex(link => link.getAttribute('aria-current') === 'true');
const renderedNames = (target: HTMLElement) =>
  Array.from(target.querySelectorAll('.d2h-file-viewer-body .d2h-file-name')).map(name => name.textContent);
const status = (target: HTMLElement) => target.querySelector('.d2h-file-viewer-status')!.textContent;
const viewedInput = (target: HTMLElement) => target.querySelector<HTMLInputElement>('.d2h-file-collapse-input')!;
const isCollapsed = (target: HTMLElement) => target.querySelector('.d2h-file-diff')!.classList.contains('d2h-d-none');

describe('file viewer', () => {
  it('replaces the target with a file list and renders only the first file', () => {
    const target = mount(diff);

    expect(target.textContent).not.toContain('previous content');
    expect(fileLinks(target).map(link => link.textContent)).toEqual(['first.js', 'second.js', 'third.js']);
    expect(target.querySelector('.d2h-file-list-title')!.textContent).toBe('Files changed (3)');
    expect(activeIndex(target)).toBe(0);
    expect(renderedNames(target)).toEqual(['first.js']);
  });

  it('shows the added and deleted line counts of each file', () => {
    const target = mount(change('first.js') + change('second.js'));

    const stats = Array.from(target.querySelectorAll('.d2h-file-viewer-files .d2h-file-stats'));
    expect(stats.map(stat => stat.textContent!.replace(/\s+/g, ' ').trim())).toEqual(['+1 -1', '+1 -1']);
  });

  it('renders the clicked file with one click', () => {
    const target = mount(diff);

    select(target, 2);

    expect(renderedNames(target)).toEqual(['third.js']);
    expect(target.querySelectorAll('.d2h-file-viewer-body .d2h-file-wrapper')).toHaveLength(1);
    expect(activeIndex(target)).toBe(2);
    expect(status(target)).toBe('');
  });

  it('does not navigate when a file is clicked', () => {
    const target = mount(diff);
    const event = new MouseEvent('click', { bubbles: true, cancelable: true });

    fileLinks(target)[1].dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(window.location.hash).toBe('');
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
    expect(activeIndex(target)).toBe(0);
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
    expect(target.querySelector('.d2h-file-list')).toBeNull();
  });

  it('applies the configured color scheme to the viewer controls', () => {
    const viewerClasses = (colorScheme?: ColorSchemeType) =>
      Array.from(mount(diff, { colorScheme }).querySelector('.d2h-file-viewer')!.classList);

    expect(viewerClasses()).toEqual(['d2h-file-viewer', 'd2h-light-color-scheme']);
    expect(viewerClasses(ColorSchemeType.DARK)).toEqual(['d2h-file-viewer', 'd2h-dark-color-scheme']);
    expect(viewerClasses(ColorSchemeType.AUTO)).toEqual(['d2h-file-viewer', 'd2h-auto-color-scheme']);
  });
});

describe('file viewer size guard', () => {
  const large = (path: string) =>
    [
      `diff --git a/${path} b/${path}`,
      `--- a/${path}`,
      `+++ b/${path}`,
      '@@ -1,3 +1,3 @@',
      ' keep',
      '-old',
      '+new',
      ' keep',
      '',
    ].join('\n');
  const guardedDiff = change('small.js') + large('large.js') + large('other.js');
  const showAnyway = (target: HTMLElement) =>
    Array.from(target.querySelectorAll('button')).find(button => button.textContent === 'Show anyway');

  it('asks before rendering a file over the limit', () => {
    const target = mount(guardedDiff, { maxFileDiffLines: 3 });

    select(target, 1);

    expect(renderedNames(target)).toEqual([]);
    expect(showAnyway(target)).toBeDefined();
    expect(activeIndex(target)).toBe(1);
    expect(status(target)).toBe('This file has 4 diff lines (limit: 3). Rendering may be slow.');

    showAnyway(target)!.click();
    expect(renderedNames(target)).toEqual(['large.js']);
    expect(status(target)).toBe('');
  });

  it('does not ask again for a file that was already shown', () => {
    const target = mount(guardedDiff, { maxFileDiffLines: 3 });
    select(target, 1);
    showAnyway(target)!.click();
    viewedInput(target).closest<HTMLElement>('.d2h-file-collapse')!.click();

    select(target, 0);
    select(target, 1);

    expect(showAnyway(target)).toBeUndefined();
    expect(renderedNames(target)).toEqual(['large.js']);
    expect([viewedInput(target).checked, isCollapsed(target)]).toEqual([true, true]);

    select(target, 2);
    expect(showAnyway(target)).toBeDefined();
    expect(renderedNames(target)).toEqual([]);
  });

  it('asks again after the viewer is mounted again', () => {
    const target = mount(guardedDiff, { maxFileDiffLines: 3 });
    select(target, 1);
    showAnyway(target)!.click();

    Diff2HtmlUI.mountFileViewer(target, guardedDiff, { highlight: false, maxFileDiffLines: 3 });
    select(target, 1);

    expect(showAnyway(target)).toBeDefined();
  });
});
