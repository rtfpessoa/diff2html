/**
 * @vitest-environment jsdom
 */
import { describe, expect, it } from 'vitest';
import hljs from 'highlight.js/lib/core';
import cpp from 'highlight.js/lib/languages/cpp';
import javascript from 'highlight.js/lib/languages/javascript';
import plaintext from 'highlight.js/lib/languages/plaintext';

import { Diff2HtmlUI } from '../ui/js/diff2html-ui-base';
import { getLanguage } from '../ui/js/highlight.js-helpers';

hljs.registerLanguage('cpp', cpp);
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

  it.each([
    ['cpp', ['cc', 'hh', 'c++', 'h++', 'cxx', 'hxx']],
    ['javascript', ['cjs']],
    ['typescript', ['mts', 'cts']],
    ['json', ['jsonc', 'json5']],
    ['graphql', ['graphql', 'gql']],
    ['gherkin', ['feature']],
    ['verilog', ['sv', 'svh']],
    ['clojure', ['edn']],
    ['clean', ['icl', 'dcl']],
    ['openscad', ['scad']],
    ['scilab', ['sci']],
    ['stata', ['do', 'ado']],
    ['step21', ['p21']],
    ['tcl', ['tk']],
    ['xml', ['wsf']],
    ['xquery', ['xqm']],
  ])('should map the extensions that highlight.js has for %s', (language, extensions) => {
    expect(extensions.map(getLanguage)).toEqual(extensions.map(() => language));
  });

  it.each([
    ['R', 'r'],
    ['F90', 'fortran'],
    ['JSON-tmLanguage', 'json'],
  ])('should map the extension %s with upper case letters to %s', (extension, language) => {
    expect(getLanguage(extension)).toBe(language);
  });
});

const change = (path: string): string =>
  [`diff --git a/${path} b/${path}`, `--- a/${path}`, `+++ b/${path}`, '@@ -1 +1 @@', '-old', '+new', ''].join('\n');

describe('Diff2HtmlUI.draw with a .cc file', () => {
  it('should highlight it as C++', () => {
    const target = document.createElement('div');
    new Diff2HtmlUI(target, change('main.cc'), { drawFileList: false }, hljs).draw();

    expect(target.querySelectorAll('.d2h-code-line-ctn.cpp')).toHaveLength(2);
    expect(target.querySelector('.d2h-ins .hljs-keyword')?.textContent).toBe('new');
  });
});

describe('Diff2HtmlUI.draw with object member extensions', () => {
  it('should highlight every file when one has such an extension', () => {
    const target = document.createElement('div');
    document.body.replaceChildren(target);
    const diff = objectMembers.map(extension => change(`file.${extension}`)).join('') + change('code.js');

    expect(() => new Diff2HtmlUI(target, diff, { drawFileList: false }, hljs).draw()).not.toThrow();
    expect(target.querySelectorAll('.d2h-file-wrapper')).toHaveLength(objectMembers.length + 1);
  });
});
