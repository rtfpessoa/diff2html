import { describe, expect, it } from 'vitest';
import { html, parse } from '../diff2html';
import HoganJsUtils from '../hoganjs-utils';
import LineByLineRenderer from '../line-by-line-renderer';
import SideBySideRenderer from '../side-by-side-renderer';
import { diffHighlight, newHighlightBudget } from '../render-utils';
import { DiffStyleType, LineMatchingType, OutputFormatType } from '../types';

// Vitest times out synchronous tests (Jest never did), and these take up to 8 seconds on CI runners.
const slowTestTimeout = 30_000;

/** A line of `words` distinct short words, so two such lines with different letters share no word */
const words = (letter: string, count: number): string =>
  Array.from({ length: count }, (_, i) => `${letter}${i % 10}`).join(' ');

const changedPairs = (pairs: number, wordsPerLine: number): string => {
  const body = Array.from({ length: pairs }, () => `-${words('a', wordsPerLine)}\n+${words('b', wordsPerLine)}\n`);
  return `--- a/x\n+++ b/x\n@@ -1,${pairs} +1,${pairs} @@\n${body.join('')}`;
};

describe('diffHighlight limits', () => {
  it('should highlight a pair within the edit length limit', () => {
    const result = diffHighlight('-a b c', '+a x c', false, { maxEditLengthHighlight: 2 });

    expect(result.newLine.content).toBe('a <ins>x</ins> c');
  });

  it('should not highlight a pair that needs more changed tokens than the limit', () => {
    const result = diffHighlight('-a b c d', '+w x y z', false, { maxEditLengthHighlight: 3 });

    expect(result).toEqual({
      oldLine: { prefix: '-', content: 'a b c d' },
      newLine: { prefix: '+', content: 'w x y z' },
    });
  });

  it('should apply the limit to characters in char style', () => {
    const config = { diffStyle: DiffStyleType.CHAR, maxEditLengthHighlight: 3 };

    expect(diffHighlight('-abcd', '+abxy', false, config).newLine.content).toBe('abxy');
    expect(diffHighlight('-abcd', '+abcy', false, config).newLine.content).toBe('abc<ins>y</ins>');
  });

  it('should escape a pair it does not highlight', () => {
    const result = diffHighlight('-<a>', '+<b>', false, { maxEditLengthHighlight: 0 });

    expect(result.oldLine.content).toBe('&lt;a&gt;');
  });

  it('should spend tokens times changed tokens from the budget', () => {
    const budget = { remaining: 100 };

    diffHighlight('-a b c', '+a x c', false, {}, budget);

    // 5 tokens on each side, of which 1 removed and 1 added: 4 shared tokens counted twice plus 2 changed is 10
    // tokens, times 2 changed tokens.
    expect(budget.remaining).toBe(80);
  });

  it('should spend characters times the limit for a pair over the limit', () => {
    const budget = { remaining: 1000 };

    diffHighlight('-a b c d', '+w x y z', false, { maxEditLengthHighlight: 3 }, budget);

    expect(budget.remaining).toBe(1000 - 14 * 3);
  });

  it('should not highlight once the budget is spent', () => {
    const result = diffHighlight('-a b c', '+a x c', false, {}, { remaining: 0 });

    expect(result.newLine.content).toBe('a x c');
  });
});

describe('newHighlightBudget', () => {
  it('should give 100 per character of the lines, and at least 10 million', () => {
    expect(newHighlightBudget(parse(changedPairs(1, 2))).remaining).toBe(1e7);
    // 20 lines of a prefix and 5000 words of 2 characters with a space between, plus a line break each
    expect(newHighlightBudget(parse(changedPairs(10, 5000))).remaining).toBe(100 * 20 * (1 + 3 * 5000 - 1 + 1));
  });

  it('should use the configured budget', () => {
    expect(newHighlightBudget([], { highlightBudget: 5 }).remaining).toBe(5);
  });
});

describe('html highlight budget', { timeout: slowTestTimeout }, () => {
  it.each([OutputFormatType.LINE_BY_LINE, OutputFormatType.SIDE_BY_SIDE])(
    'should share one budget across the files of a %s render',
    outputFormat => {
      const file = (name: string): string => `--- a/${name}\n+++ b/${name}\n@@ -1 +1 @@\n-a b c\n+a x c\n`;
      const result = html(file('one') + file('two'), { outputFormat, highlightBudget: 15 });

      expect(result.match(/<ins>x<\/ins>/g)).toHaveLength(1);
    },
  );

  it.each([LineByLineRenderer, SideBySideRenderer])('should not limit %o.generateFileHtml after a render', Renderer => {
    const files = parse(`--- a/x\n+++ b/x\n@@ -1 +1 @@\n-a b c\n+a x c\n`);
    const renderer = new Renderer(new HoganJsUtils({}), { highlightBudget: 15 });
    renderer.render([files[0], files[0]]);

    expect(JSON.stringify(renderer.generateFileHtml(files[0]))).toContain('<ins>x</ins>');
  });

  it('should highlight everything without limits', () => {
    const diff = changedPairs(3, 600);
    const limited = html(diff, { maxEditLengthHighlight: 10 });
    const unlimited = html(diff, { maxEditLengthHighlight: Infinity, highlightBudget: Infinity });

    expect(limited).not.toContain('<ins>');
    expect(unlimited).toContain('<ins>');
  });

  it.each([
    ['lines near the edit length limit', 130, 500],
    ['short lines', 650, 100],
  ])(
    'should stop highlighting changed %s with no word in common once the budget is spent',
    (_name, pairs, wordsPerLine) => {
      const files = parse(changedPairs(pairs, wordsPerLine));
      const budget = newHighlightBudget(files);
      const lines = files[0].blocks[0].lines;
      let highlighted = 0;
      for (let i = 0; i < pairs; i++) {
        const result = diffHighlight(lines[2 * i].content, lines[2 * i + 1].content, false, {}, budget);
        if (result.newLine.content.includes('<ins>')) highlighted++;
      }

      expect(highlighted).toBeGreaterThan(0);
      expect(highlighted).toBeLessThan(pairs);
      expect(budget.remaining).toBeLessThanOrEqual(0);
    },
  );

  it('should render the reported diff, 400 KB of long changed lines with no word in common, quickly', () => {
    // Before the limits this took about 50 seconds; now it takes well under one.
    const diff = changedPairs(20, 3330);
    const start = Date.now();
    html(diff);

    expect(diff.length).toBeGreaterThan(390000);
    expect(Date.now() - start).toBeLessThan(20000);
  });

  it('should skip word matching that would overdraw the budget', () => {
    const diff = `--- a/x\n+++ b/x\n@@ -1 +1 @@\n-${'a'.repeat(3000)} x\n+${'b'.repeat(3000)} x\n`;
    const start = Date.now();
    const result = html(diff, { matching: LineMatchingType.WORDS, highlightBudget: 1e6 });

    expect(result).toContain('<del>');
    expect(result).not.toContain('<del class="d2h-change">');
    expect(Date.now() - start).toBeLessThan(20000);
  });
});
