import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

import Hogan from '@profoundlogic/hogan';

import { html } from '../diff2html';
import { defaultTemplates, renderFunctions } from '../diff2html-templates';
import HoganJsUtils from '../hoganjs-utils';
import { find, findDotted } from '../template-functions';
import { Diff2HtmlConfig } from '../diff2html';

// Vitest times out synchronous tests (Jest never did), and these take up to 8 seconds on CI runners.
const slowTestTimeout = 30_000;

type Params = Record<string, unknown>;

/** mulberry32: the same values on every run */
function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const special = `a&b<c>"d'e/f`;
const scalars = [undefined, null, '', ' ', 'a', '+', '&nbsp;', special, '<ins>x</ins>', 0, 7, -1, NaN, true, false];
const lambda = (): string => 'from a lambda';

/** The names a template reads, as Hogan scans them */
function templateNames(name: string): string[] {
  const text = readFileSync(join(__dirname, '..', 'templates', `${name}.mustache`), 'utf8').trim();
  const tags = new Set(['_v', '{', '&', '#', '^']);
  return [...new Set(Hogan.scan(text).flatMap(token => (tags.has(token.tag) && token.n ? [token.n] : [])))];
}

/** Random params for the names: scalars, objects, lists and the odd lambda, nested up to two levels */
function randomParams(names: readonly string[], random: () => number): Params {
  const pick = <T>(values: readonly T[]): T => values[Math.floor(random() * values.length)];

  const value = (depth: number): unknown => {
    const roll = random();
    if (roll < 0.01) return lambda;
    if (depth >= 2 || roll < 0.7) return pick(scalars);
    if (roll < 0.8) return scope(depth + 1);
    if (roll < 0.85) return [];
    const item = (): unknown => {
      const itemRoll = random();
      if (itemRoll < 0.6) return scope(depth + 1);
      if (itemRoll < 0.8) return [scope(depth + 1), pick(scalars)];
      return pick(scalars);
    };
    return Array.from({ length: 1 + Math.floor(random() * 3) }, item);
  };

  const scope = (depth: number): Params =>
    names.reduce<Params>((params, name) => {
      if (random() < 0.2) return params;
      const [first, ...rest] = name.split('.');
      const nested = rest.reduceRight<unknown>((inner, key) => ({ [key]: inner }), value(depth));
      return { ...params, [first]: rest.length && random() < 0.7 ? nested : value(depth) };
    }, {});

  return scope(0);
}

/** Compares long strings, and reports a short window around the first difference instead of a full diff */
function firstDifference(actual: string, expected: string): string | undefined {
  if (actual === expected) return undefined;
  let at = 0;
  while (actual[at] === expected[at]) at++;
  return `at ${at}: ${JSON.stringify(actual.slice(at - 60, at + 60))} instead of ${JSON.stringify(expected.slice(at - 60, at + 60))}`;
}

function hasFunction(value: unknown): boolean {
  if (typeof value === 'function') return true;
  return value !== null && typeof value === 'object' && Object.values(value).some(hasFunction);
}

const templatesWithPartials = ['file-summary-line', 'generic-file-path'];
const templatesWithFunctions = Object.keys(defaultTemplates).filter(name => !templatesWithPartials.includes(name));

describe('renderFunctions', () => {
  it('should cover every default template without partials', () => {
    expect(Object.keys(renderFunctions).sort()).toEqual(templatesWithFunctions.sort());
    expect(templatesWithFunctions).toHaveLength(20);
  });

  it.each(templatesWithFunctions)('should render %s exactly as Hogan does', name => {
    const random = seededRandom(name.length * 7919);
    const names = templateNames(name);
    let renderedWithoutHogan = 0;

    for (let sample = 0; sample < 3000; sample++) {
      const params = randomParams(names, random);
      const rendered = renderFunctions[name](params);
      if (rendered === undefined) {
        expect(hasFunction(params)).toBe(true);
      } else {
        renderedWithoutHogan++;
        expect(rendered).toBe(defaultTemplates[name].render(params));
      }
    }

    expect(renderedWithoutHogan).toBeGreaterThan(2000);
  });

  it('should render the values the line renderers pass as Hogan does', () => {
    const params = {
      type: 'd2h-ins',
      lineClass: 'd2h-code-linenumber',
      contentClass: 'd2h-code-line',
      prefix: '+',
      content: '<ins>a</ins> &amp; b',
      lineNumber: '<div class="line-num1">1</div>',
    };

    expect(renderFunctions['generic-line'](params)).toBe(defaultTemplates['generic-line'].render(params));
  });

  it('should render a list section once per item, in the scope of each item', () => {
    const params = {
      contentClass: 'outer',
      sides: [
        { type: 'd2h-del', prefix: '-', content: 'a' },
        { type: 'd2h-ins', content: '' },
      ],
    };

    const rendered = renderFunctions['side-by-side-wrapped-line'](params);

    expect(rendered).toBe(defaultTemplates['side-by-side-wrapped-line'].render(params));
    expect(rendered?.match(/class="outer"/g)).toHaveLength(2);
  });

  it('should return undefined when a value is a lambda', () => {
    expect(renderFunctions['generic-line']({ content: lambda })).toBeUndefined();
    expect(renderFunctions['line-by-line-file-diff']({ file: { language: lambda } })).toBeUndefined();
  });

  it('should throw the errors Hogan throws, such as a value that cannot become a string', () => {
    const params = {
      type: {
        toString(): string {
          throw new Error('cannot convert');
        },
      },
    };

    expect(() => renderFunctions['generic-line'](params)).toThrow('cannot convert');
  });
});

describe('template function lookups', () => {
  it('should only find names in object scopes, as Hogan does', () => {
    expect(find(['abc', 7], 'length')).toBe('');
    expect(find([{ length: 2 }, 'abc'], 'length')).toBe(2);
    expect(findDotted([{ file: 'abc' }], ['file', 'length'])).toBe('');
  });
});

describe('HoganJsUtils.render with render functions', () => {
  const params = { type: 'd2h-ins', lineClass: 'l', contentClass: 'c', prefix: '+', content: 'x', lineNumber: '1' };

  it('should render a lambda with Hogan', () => {
    const lambdaParams = { ...params, content: lambda };
    const rendered = new HoganJsUtils({}).render('generic', 'line', lambdaParams);

    expect(rendered).toBe(defaultTemplates['generic-line'].render(lambdaParams));
    expect(rendered).toContain('from a lambda');
  });

  it('should render with Hogan when an indent is given', () => {
    expect(new HoganJsUtils({}).render('generic', 'line', params, undefined, '  ')).toBe(
      defaultTemplates['generic-line'].render(params, undefined, '  '),
    );
  });

  it('should render a raw template that replaces the default one', () => {
    const utils = new HoganJsUtils({ rawTemplates: { 'generic-line': 'custom {{content}}' } });

    expect(utils.render('generic', 'line', params)).toBe('custom x');
  });

  it('should render a compiled template that replaces the default one', () => {
    const utils = new HoganJsUtils({ compiledTemplates: { 'line-by-line-numbers': HoganJsUtils.compile('n {{a}}') } });

    expect(utils.render('line-by-line', 'numbers', { a: '1' })).toBe('n 1');
  });

  it('should keep the error for a missing template', () => {
    expect(() => new HoganJsUtils({}).render('generic', 'nope', params)).toThrow(
      "Could not find template to render 'generic-nope'",
    );
  });
});

describe('html with render functions', { timeout: slowTestTimeout }, () => {
  // Compiling the template text again gives templates that are not the defaults, which always render with Hogan.
  const hoganOnly = Object.fromEntries(
    templatesWithFunctions.map(name => [
      name,
      HoganJsUtils.compile(readFileSync(join(__dirname, '..', 'templates', `${name}.mustache`), 'utf8').trim()),
    ]),
  );
  const diffs = ['large.diff', 'bad-escaping.diff'].map(file => readFileSync(join(__dirname, 'diffs', file), 'utf8'));
  const optionSets: Diff2HtmlConfig[] = [
    {},
    { outputFormat: 'side-by-side' },
    { outputFormat: 'side-by-side', wrapLines: true },
    { showInvisibles: true, matching: 'lines' },
    { drawFileList: true, colorScheme: 'dark' as Diff2HtmlConfig['colorScheme'] },
    { diffMaxChanges: 10 },
  ];

  it.each(optionSets)('should give the html Hogan gives with %j', options => {
    diffs.forEach(diff => {
      expect(
        firstDifference(html(diff, options), html(diff, { ...options, compiledTemplates: hoganOnly })),
      ).toBeUndefined();
    });
  });
});
