/**
 * @vitest-environment jsdom
 */
import { describe, expect, it } from 'vitest';
import { html, parse } from '../diff2html';
import { DiffFile, OutputFormatType } from '../types';
import { Diff2HtmlUI } from '../ui/js/diff2html-ui-base';

const change = (path: string): string =>
  [`--- a/${path}`, `+++ b/${path}`, '@@ -1,2 +1,2 @@', '-a', '-b', '+c', '+d', ''].join('\n');
const diff = change('one.js') + change('two.js');
const payload = '<img src=x onerror=alert(1)>';
const linkMessage = (fileIndex: number): string => `Too big. <a href="/raw/${fileIndex}">Raw diff</a>`;

const layouts = [
  { outputFormat: OutputFormatType.LINE_BY_LINE },
  { outputFormat: OutputFormatType.SIDE_BY_SIDE },
  { outputFormat: OutputFormatType.SIDE_BY_SIDE, wrapLines: true },
];

describe('diffTooBigMessage', () => {
  it.each(layouts)('should render the message as HTML with the index of each file, in %j', layout => {
    const result = html(diff, { ...layout, diffMaxChanges: 1, diffTooBigMessage: linkMessage });

    expect(result).toContain('Too big. <a href="/raw/0">Raw diff</a>');
    expect(result).toContain('Too big. <a href="/raw/1">Raw diff</a>');
  });

  it.each(layouts)('should render the default message when none is configured, in %j', layout => {
    expect(html(diff, { ...layout, diffMaxChanges: 1 })).toContain('Diff too big to be displayed');
  });

  it.each(layouts)('should escape the header a too-big DiffFile holds, in %j', layout => {
    const files: DiffFile[] = parse(diff, { diffMaxChanges: 1 });
    files[0].blocks[0].header = payload;

    const result = html(files, layout);

    expect(result).not.toContain(payload);
    expect(result).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });

  it.each(layouts)('should show the configured message instead of the header a DiffFile holds, in %j', layout => {
    const files: DiffFile[] = parse(diff, { diffMaxChanges: 1 });
    files[0].blocks[0].header = payload;

    const result = html(files, { ...layout, diffTooBigMessage: linkMessage });

    expect(result).not.toContain(payload);
    expect(result).toContain('Too big. <a href="/raw/0">Raw diff</a>');
  });

  it('should give the message the file, which keeps its name when the files are a subset', () => {
    const nameMessage = (_: number, file: DiffFile): string => `Too big: ${file.newName}`;
    const files: DiffFile[] = parse(diff, { diffMaxChanges: 1 });

    expect(html(diff, { diffMaxChanges: 1, diffTooBigMessage: nameMessage })).toContain('Too big: two.js');
    expect(html([files[1]], { diffTooBigMessage: nameMessage })).toContain('Too big: two.js');
  });

  it('should give the message the file in the file viewer', () => {
    const target = document.createElement('div');
    document.body.replaceChildren(target);
    const nameMessage = (fileIndex: number, file: DiffFile): string => `Too big: ${fileIndex} ${file.newName}`;
    Diff2HtmlUI.mountFileViewer(target, diff, { highlight: false, diffMaxChanges: 1, diffTooBigMessage: nameMessage });

    target.querySelectorAll<HTMLAnchorElement>('.d2h-file-viewer-files .d2h-file-name')[1].click();

    expect(target.querySelector('.d2h-file-viewer-body')?.textContent).toContain('Too big: 1 two.js');
  });

  it('should give the message the index of the file in the file viewer', () => {
    const target = document.createElement('div');
    document.body.replaceChildren(target);
    Diff2HtmlUI.mountFileViewer(target, diff, { highlight: false, diffMaxChanges: 1, diffTooBigMessage: linkMessage });

    target.querySelectorAll<HTMLAnchorElement>('.d2h-file-viewer-files .d2h-file-name')[1].click();

    expect(target.querySelector('.d2h-file-viewer-body a[href="/raw/1"]')).not.toBeNull();
  });
});
