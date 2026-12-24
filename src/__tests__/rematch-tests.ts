import { describe, expect, it } from 'vitest';
import { parse } from '../diff-parser';
import { html } from '../diff2html';
import { newDistanceFn, newMatcherFn } from '../rematch';
import { DiffLine, LineMatchingType, LineType, OutputFormatType } from '../types';

const matchLines = newMatcherFn(newDistanceFn((line: string) => line));

describe('Rematch', () => {
  it('should match a blank line with a blank line instead of a line with text', () => {
    expect(matchLines(['    '], ['log("ready");', ''])).toEqual([
      [[], ['log("ready");']],
      [['    '], ['']],
    ]);
  });

  it('should match similar lines before blank lines', () => {
    expect(matchLines(['value = 1;', '  ', 'end'], ['added', '', 'value = 2;', '', 'end'])).toEqual([
      [[], ['added', '']],
      [['value = 1;'], ['value = 2;']],
      [['  '], ['']],
      [['end'], ['end']],
    ]);
  });

  it('should show a blank line that lost its spaces next to the empty line in side-by-side output', () => {
    const diff = [
      'diff --git a/a.js b/a.js',
      'index 413f6c3..b2796b6 100644',
      '--- a/a.js',
      '+++ b/a.js',
      '@@ -1,3 +1,4 @@',
      ' start();',
      '-    ',
      '+log("ready");',
      '+',
      ' end();',
      '',
    ].join('\n');
    const output = html(diff, {
      drawFileList: false,
      matching: LineMatchingType.LINES,
      outputFormat: OutputFormatType.SIDE_BY_SIDE,
      wrapLines: true,
    });
    const rows = output.split('<tr>').slice(2);
    const lineNumbers = rows.map(row =>
      Array.from(row.matchAll(/d2h-code-side-linenumber[^>]*>\s*(\d*)\s*<\/td>/g), match => match[1]),
    );
    expect(lineNumbers).toEqual([
      ['1', '1'],
      ['', '2'],
      ['2', '3'],
      ['3', '4'],
    ]);
  });

  it('should keep lines matched when a file with blank lines changes its line endings', () => {
    const diff = [
      '--- b.js',
      '+++ b.js',
      '@@ -1,5 +1,6 @@',
      ...['x = 1;', '', 'y = 2;', '', 'z = 3;'].map(line => `-${line}\r`),
      ...['x = 1;', 'added', '', 'y = 2;', '', 'z = 3;'].map(line => `+${line}`),
      '',
    ].join('\n');
    const { lines } = parse(diff)[0].blocks[0];
    const matcher = newMatcherFn(newDistanceFn((line: DiffLine) => line.content.slice(1)));
    const matches = matcher(
      lines.filter(line => line.type === LineType.DELETE),
      lines.filter(line => line.type === LineType.INSERT),
    );
    expect(matches.map(([old, added]) => [old.map(l => l.oldNumber), added.map(l => l.newNumber)])).toEqual([
      [[1], [1]],
      [[], [2]],
      [[2], [3]],
      [[3], [4]],
      [[4], [5]],
      [[5], [6]],
    ]);
  });
});
