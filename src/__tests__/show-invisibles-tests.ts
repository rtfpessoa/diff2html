/**
 * @vitest-environment jsdom
 */
import { describe, expect, it } from 'vitest';
import hljs from 'highlight.js/lib/core';
import javascript from 'highlight.js/lib/languages/javascript';

import { html } from '../diff2html';
import { OutputFormatType } from '../types';
import { Diff2HtmlUI } from '../ui/js/diff2html-ui-base';

hljs.registerLanguage('javascript', javascript);

const diff = [
  'diff --git a/output.js b/output.js',
  '--- a/output.js',
  '+++ b/output.js',
  '@@ -1,4 +1,4 @@',
  ' context\u0000',
  '-const a = 1;\u0000',
  '+const a = 1;',
  '-<tag\u0001>',
  '+\tindented\u007f',
  '',
].join('\n');

const marker = (picture: string) => `<span class="d2h-invisible">${picture}</span>`;
const codeContents = (output: string): string[] =>
  Array.from(output.matchAll(/<span class="d2h-code-line-ctn">(.*?)<\/span>\n/g), match => match[1]);

describe('showInvisibles', () => {
  it.each([OutputFormatType.LINE_BY_LINE, OutputFormatType.SIDE_BY_SIDE])(
    'should keep control characters unmarked when the option is off in %s',
    outputFormat => {
      const output = html(diff, { drawFileList: false, outputFormat });

      expect(output).not.toContain('d2h-invisible');
      expect(output).toContain('context\u0000');
    },
  );

  it.each([OutputFormatType.LINE_BY_LINE, OutputFormatType.SIDE_BY_SIDE])(
    'should mark control characters in every line kind when the option is on in %s',
    outputFormat => {
      const output = html(diff, { drawFileList: false, outputFormat, showInvisibles: true });

      // eslint-disable-next-line no-control-regex -- control characters are what this matches
      expect(output).not.toMatch(/[\u0000-\u0008\u000b-\u001f\u007f]/);
      expect([...new Set(codeContents(output))].sort()).toEqual(
        [
          `context${marker('␀')}`,
          `const a = 1;<del>${marker('␀')}</del>`,
          'const a = 1;',
          `<del>&lt;tag${marker('␁')}&gt;</del>`,
          `<ins>\tindented${marker('␡')}</ins>`,
        ].sort(),
      );
    },
  );

  it.each([OutputFormatType.LINE_BY_LINE, OutputFormatType.SIDE_BY_SIDE])(
    'should mark a changed windows line ending in %s',
    outputFormat => {
      const lineEndingDiff = '--- a/notes.txt\n+++ b/notes.txt\n@@ -1 +1 @@\n-text\r\n+text\n';
      const output = html(lineEndingDiff, { drawFileList: false, outputFormat, showInvisibles: true });

      expect(output).toContain(`<del>${marker('␍')}</del>`);
      expect(output).not.toContain('\r');
    },
  );

  it.each([OutputFormatType.LINE_BY_LINE, OutputFormatType.SIDE_BY_SIDE])(
    'should leave no raw carriage return in the page when the option is off in %s',
    outputFormat => {
      const crlfFileDiff = '--- a/notes.txt\n+++ b/notes.txt\n@@ -1,2 +1,2 @@\n-old\r\n+new\r\n same\r\n';
      const output = html(crlfFileDiff, { drawFileList: false, outputFormat });

      expect(output).not.toContain('\r');
      expect(output).not.toContain('d2h-invisible');
    },
  );

  it.each([OutputFormatType.LINE_BY_LINE, OutputFormatType.SIDE_BY_SIDE])(
    'should keep the words of each side on its own line when the line ending changes in %s',
    outputFormat => {
      const toCrlfDiff = '--- a/notes.txt\n+++ b/notes.txt\n@@ -1 +1 @@\n-first draft\n+first draft, reviewed\r\n';
      const toLfDiff = '--- a/notes.txt\n+++ b/notes.txt\n@@ -1 +1 @@\n-first draft, reviewed\r\n+first draft\n';

      expect(codeContents(html(toCrlfDiff, { drawFileList: false, outputFormat })).sort()).toEqual(
        ['first draft', 'first draft<ins>, reviewed</ins>'].sort(),
      );
      expect(codeContents(html(toLfDiff, { drawFileList: false, outputFormat })).sort()).toEqual(
        ['first draft<del>, reviewed</del>', 'first draft'].sort(),
      );
    },
  );

  it.each([OutputFormatType.LINE_BY_LINE, OutputFormatType.SIDE_BY_SIDE])(
    'should mark a changed windows line ending only on the line that has it in %s',
    outputFormat => {
      const lineEndingDiff = '--- a/notes.txt\n+++ b/notes.txt\n@@ -1 +1 @@\n-text\r\n+text\n';
      const output = html(lineEndingDiff, { drawFileList: false, outputFormat, showInvisibles: true });

      expect(codeContents(output).sort()).toEqual([`text<del>${marker('␍')}</del>`, 'text'].sort());
    },
  );

  it.each([OutputFormatType.LINE_BY_LINE, OutputFormatType.SIDE_BY_SIDE])(
    'should not leave an empty highlight when only the line ending changes in %s',
    outputFormat => {
      const lineEndingDiff = '--- a/notes.txt\n+++ b/notes.txt\n@@ -1 +1 @@\n-text\r\n+text\n';
      const output = html(lineEndingDiff, { drawFileList: false, outputFormat });

      expect(codeContents(output)).toEqual(['text', 'text']);
    },
  );

  it('should keep markers when the UI highlights the code', () => {
    const target = document.createElement('div');
    new Diff2HtmlUI(target, diff, { drawFileList: false, showInvisibles: true }, hljs).draw();

    const markers = Array.from(target.querySelectorAll('.d2h-invisible'), node => node.textContent);
    expect(markers.sort()).toEqual(['␀', '␀', '␁', '␡']);
    expect(target.querySelectorAll('.hljs-keyword').length).toBeGreaterThan(0);
  });
});
