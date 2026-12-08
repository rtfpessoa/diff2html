/**
 * @vitest-environment jsdom
 */
import { describe, expect, it } from 'vitest';
import hljs from 'highlight.js/lib/core';
import javascript from 'highlight.js/lib/languages/javascript';
import plaintext from 'highlight.js/lib/languages/plaintext';

import { Diff2HtmlUI } from '../ui/js/diff2html-ui-base';
import { getLanguage } from '../ui/js/highlight.js-helpers';

hljs.registerLanguage('javascript', javascript);
hljs.registerLanguage('plaintext', plaintext);

const objectMembers = ['constructor', 'toString', 'hasOwnProperty', 'valueOf', '__proto__'];

describe('getLanguage', () => {
  it.each(objectMembers)('should give plaintext for the extension %s', extension => {
    expect(getLanguage(extension)).toBe('plaintext');
  });

  it.each([
    ['js', 'javascript'],
    ['ts', 'typescript'],
    ['unknown-extension', 'plaintext'],
  ])('should map the extension %s to %s', (extension, language) => {
    expect(getLanguage(extension)).toBe(language);
  });
});

describe('Diff2HtmlUI.draw with object member extensions', () => {
  const change = (path: string): string =>
    [`diff --git a/${path} b/${path}`, `--- a/${path}`, `+++ b/${path}`, '@@ -1 +1 @@', '-old', '+new', ''].join('\n');

  it('should highlight every file when one has such an extension', () => {
    const target = document.createElement('div');
    document.body.replaceChildren(target);
    const diff = objectMembers.map(extension => change(`file.${extension}`)).join('') + change('code.js');

    expect(() => new Diff2HtmlUI(target, diff, { drawFileList: false }, hljs).draw()).not.toThrow();
    expect(target.querySelectorAll('.d2h-file-wrapper')).toHaveLength(objectMembers.length + 1);
  });
});
