/**
 * @vitest-environment jsdom
 */
import { describe, expect, it } from 'vitest';
import hljs from 'highlight.js';
import javascript from 'highlight.js/lib/languages/javascript';
import plaintext from 'highlight.js/lib/languages/plaintext';

import { Diff2HtmlUI } from '../ui/js/diff2html-ui-base';
import { getLanguage } from '../ui/js/highlight.js-helpers';

const smallHljs = hljs.newInstance();
smallHljs.registerLanguage('javascript', javascript);
smallHljs.registerLanguage('plaintext', plaintext);

const objectMembers = ['constructor', 'toString', 'hasOwnProperty', 'valueOf', '__proto__'];

describe('getLanguage', () => {
  it.each(objectMembers)('should give plaintext for the extension %s', extension => {
    expect(getLanguage(extension, hljs)).toBe('plaintext');
  });

  it.each([
    ['js', 'javascript'],
    ['ts', 'typescript'],
    ['unknown-extension', 'plaintext'],
    // R documentation, which is not R code.
    ['Rd', 'plaintext'],
  ])('should map the extension %s to %s', (extension, language) => {
    expect(getLanguage(extension, hljs)).toBe(language);
  });

  it('should give every name that highlight.js has for a language', () => {
    // The names that stand for something else as a file extension, or that two languages of highlight.js share.
    const exceptions = new Map([
      ['asc', 'asciidoc'],
      ['ls', 'livescript'],
      ['m', 'objectivec'],
      ['ml', 'ocaml'],
      ['nt', 'plaintext'],
      ['pb', 'plaintext'],
    ]);
    const names = hljs
      .listLanguages()
      .flatMap(language => [language, ...(hljs.getLanguage(language)?.aliases ?? [])].map(name => [name, language]));

    expect(names.map(([name]) => [name, getLanguage(name, hljs)])).toEqual(
      names.map(([name, language]) => [name, exceptions.get(name) ?? language]),
    );
  });

  it.each([
    ['cc', 'cpp'],
    ['mts', 'typescript'],
    ['cjs', 'javascript'],
    ['graphql', 'graphql'],
    ['mli', 'ocaml'],
    ['pyi', 'python'],
  ])('should give the extension %s the language %s', (extension, language) => {
    expect(getLanguage(extension, hljs)).toBe(language);
  });

  it('should give the names that older versions of highlight.js do not have', () => {
    const extensions = ['ex', 'exs', 'ktm', 'pde', 'proto', 'scm', 'zsh'];

    expect(extensions.map(extension => getLanguage(extension, smallHljs))).toEqual([
      'elixir',
      'elixir',
      'kotlin',
      'processing',
      'protobuf',
      'scheme',
      'bash',
    ]);
  });

  it('should only give a name of highlight.js when its language is loaded', () => {
    expect(['cjs', 'cc'].map(extension => getLanguage(extension, smallHljs))).toEqual(['javascript', 'plaintext']);
  });

  it.each([
    ['R', 'r'],
    ['F90', 'fortran'],
    ['JSON-tmLanguage', 'json'],
  ])('should map the extension %s with upper case letters to %s', (extension, language) => {
    expect(getLanguage(extension, hljs)).toBe(language);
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

describe('Diff2HtmlUI.draw with highlightLanguages', () => {
  it.each([
    ['cc', { cc: 'javascript' }],
    ['H', { h: 'javascript' }],
    ['H', { H: 'javascript', h: 'python' }],
  ])('should highlight a .%s file with the language from %o', (extension, languages) => {
    const target = document.createElement('div');
    const highlightLanguages = new Map(Object.entries(languages));
    new Diff2HtmlUI(target, change(`main.${extension}`), { drawFileList: false, highlightLanguages }, hljs).draw();

    expect(target.querySelectorAll('.d2h-code-line-ctn.javascript')).toHaveLength(2);
  });
});

describe('Diff2HtmlUI.draw with a language that is not loaded', () => {
  it.each(['cc', 'mli'])('should show a .%s file as plain text', extension => {
    const target = document.createElement('div');
    new Diff2HtmlUI(target, change(`main.${extension}`), { drawFileList: false }, smallHljs).draw();

    expect(target.querySelectorAll('.d2h-code-line-ctn.plaintext')).toHaveLength(2);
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
