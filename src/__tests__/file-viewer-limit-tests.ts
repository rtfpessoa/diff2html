import { parse } from '../diff2html';
import { exceedsFileDiffLineLimit } from '../ui/js/file-viewer';

const fixture = [
  'diff --git a/sample.js b/sample.js',
  '--- a/sample.js',
  '+++ b/sample.js',
  '@@ -1,2 +1,2 @@',
  ' const keepFirst = 1;',
  '-const first = "old";',
  '+const first = "new";',
  '@@ -10,2 +10,2 @@',
  ' const keepLast = 2;',
  '-const last = "old";',
  '+const last = "new";',
  '\\ No newline at end of file',
  '',
].join('\n');

describe('selected file logical line limit', () => {
  it('includes context across hunks and excludes the EOF marker at the inclusive boundary', () => {
    const [file] = parse(fixture);
    expect(file.blocks.map(block => block.lines.length)).toEqual([3, 3]);
    expect(file.blocks[1].lines[2].noNewline).toBeDefined();
    expect(exceedsFileDiffLineLimit(file, 5)).toBe(true);
    expect(exceedsFileDiffLineLimit(file, 6)).toBe(false);
  });

  it('does not block an empty file at zero', () => {
    const [file] = parse(fixture);
    expect(exceedsFileDiffLineLimit({ ...file, blocks: [] }, 0)).toBe(false);
  });

  it('does not count a parse-time placeholder header as a logical line', () => {
    const [placeholder] = parse(fixture, { diffMaxChanges: 0 });
    expect(placeholder.isTooBig).toBe(true);
    expect(placeholder.blocks.map(block => block.lines.length)).toEqual([0]);
    expect(exceedsFileDiffLineLimit(placeholder, 0)).toBe(false);
  });

  it('does not read the blocks when the limit is undefined', () => {
    const [file] = parse(fixture);
    const unread = Object.defineProperty({ ...file }, 'blocks', {
      get(): never {
        throw new Error('unexpected count');
      },
    });
    expect(exceedsFileDiffLineLimit(unread, undefined)).toBe(false);
  });
});
