import { describe, expect, it, vi } from 'vitest';
import { isHighlightMarkup, selectHunkLines, splitHighlightedLines } from '../ui/js/highlight.js-helpers';
import { shouldHighlightHunks } from '../ui/js/highlight-hunks';

it.each([
  [undefined, 4095, true],
  [undefined, 4096, true],
  [true, 4096, true],
  [false, 4, false],
  [undefined, 4097, false],
  [true, 4097, false],
])('routes highlightMultiline=%s with %d code containers to hunk highlighting: %s', (option, containers, grouped) => {
  expect(shouldHighlightHunks(option, containers)).toBe(grouped);
});

describe('isHighlightMarkup', () => {
  it.each([
    '',
    'text &lt;body&gt; &amp; &lt;/span&gt; &#x1f600;',
    '<span class="hljs-keyword">const</span>',
    '<span class="language-javascript"><span class="hljs-comment">a\nb</span></span>',
    '<span class="outer &quot;x&gt;&quot;">a</span><span class="">b</span>',
  ])('accepts canonical text and balanced class-only spans: %s', value => {
    expect(isHighlightMarkup(value)).toBe(true);
  });

  it.each([
    '<body>text</body>',
    '<!--comment-->text',
    '<span class="first" class="second">text</span>',
    '<span class="first" title="second">text</span>',
    '</span>text',
    '<span class="first">text',
    '<span class="first"><span class="second">text</span>',
    '<span class="first"/>text',
    '<span class="first<span">text</span>',
  ])('rejects raw markup the HTML parser could repair or normalize: %s', value => {
    expect(isHighlightMarkup(value)).toBe(false);
  });
});

const start = (offset: number, node: string) => ({ event: 'start' as const, offset, node });
const stop = (offset: number, node: string) => ({ event: 'stop' as const, offset, node });
const text = (value: string): string => value;

describe('splitHighlightedLines', () => {
  it('reopens tokens in nesting order over decoded UTF-16 text, even on blank lines', () => {
    const lines = ['\t😀& ', '', '<tail>  ', ''];
    const text = '\t😀& \n\n<tail>  \n';
    const events = [start(0, 'language-js'), start(1, 'comment'), stop(13, 'comment'), stop(15, 'language-js')];

    expect(splitHighlightedLines(lines, text, events)).toEqual([
      [start(0, 'language-js'), start(1, 'comment'), stop(5, 'comment'), stop(5, 'language-js')],
      [start(0, 'language-js'), start(0, 'comment'), stop(0, 'comment'), stop(0, 'language-js')],
      [start(0, 'language-js'), start(0, 'comment'), stop(6, 'comment'), stop(8, 'language-js')],
      [],
    ]);
  });

  it('rejects changed text, line counts and invalid event streams', () => {
    expect(splitHighlightedLines(['😀&'], '😀<', [])).toBeNull();
    expect(splitHighlightedLines(['x'], 'x\n', [])).toBeNull();
    expect(splitHighlightedLines(['x', ''], 'x', [])).toBeNull();
    expect(splitHighlightedLines(['x'], 'x', [start(1, 'a'), stop(0, 'a')])).toBeNull();
    expect(splitHighlightedLines(['x'], 'x', [start(0, 'a'), stop(2, 'a')])).toBeNull();
    expect(splitHighlightedLines(['x'], 'x', [start(0, 'a'), start(0, 'b'), stop(1, 'a'), stop(1, 'b')])).toBeNull();
    expect(splitHighlightedLines(['x'], 'x', [start(0, 'a')])).toBeNull();
  });
});

describe('selectHunkLines', () => {
  it('chooses the new result once for unified context without conflating split targets', () => {
    const old = ['deleted', 'shared', 'left context'];
    const next = ['inserted', 'shared', 'right context'];
    const highlightSide = vi.fn().mockReturnValueOnce(['d', 'old', 'l']).mockReturnValueOnce(['i', 'new', 'r']);
    expect(selectHunkLines([old, next], text, highlightSide)).toEqual(
      new Map([
        ['deleted', 'd'],
        ['shared', 'new'],
        ['left context', 'l'],
        ['inserted', 'i'],
        ['right context', 'r'],
      ]),
    );
    expect(highlightSide.mock.calls).toEqual([[old], [next]]);
  });

  it('highlights only the present side of a one-sided hunk', () => {
    const highlightSide = vi.fn().mockReturnValue(['inserted']);
    expect(selectHunkLines([[], ['target']], text, highlightSide)).toEqual(new Map([['target', 'inserted']]));
    expect(highlightSide.mock.calls).toEqual([[['target']]]);
  });

  it('declines all results if either side cannot be projected', () => {
    const highlightSide = vi.fn().mockReturnValueOnce(['old']).mockReturnValueOnce(null);
    expect(selectHunkLines([['target'], ['target']], text, highlightSide)).toBeNull();
    expect(highlightSide).toHaveBeenCalledTimes(2);
    highlightSide.mockReturnValueOnce([]);
    expect(selectHunkLines([['target'], []], text, highlightSide)).toBeNull();
  });

  it('declines both sides before highlighting if either exceeds 256 logical lines', () => {
    const side = Array<string>(256).fill('');
    const highlightSide = vi.fn((lines: string[]) => lines);
    expect(selectHunkLines([['old'], side], text, highlightSide)).not.toBeNull();
    expect(highlightSide).toHaveBeenCalledTimes(2);
    highlightSide.mockClear();
    expect(selectHunkLines([['old'], [...side, '']], text, highlightSide)).toBe('over-budget');
    expect(highlightSide).not.toHaveBeenCalled();
  });

  it('counts snippet separators and UTF-16 code units toward the 32 Ki budget', () => {
    const first = '😀'.repeat(16383);
    const highlightSide = vi.fn((lines: string[]) => lines);
    expect(selectHunkLines([[first, 'x'], []], text, highlightSide)).not.toBeNull();
    expect(highlightSide).toHaveBeenCalledTimes(1);
    highlightSide.mockClear();
    expect(selectHunkLines([[first, 'xx'], []], text, highlightSide)).toBe('over-budget');
    expect(highlightSide).not.toHaveBeenCalled();
  });
});
