import { describe, expect, it } from 'vitest';
import { parse } from '../diff-parser';
import { splitBinaryFiles, splitGitDiffStart, splitUnixBinaryFilenames, stripTimestamp } from '../diff-header-names';

describe('splitGitDiffStart', () => {
  it.each([
    ['diff --git a/file b/file', ['a/file', 'b/file']],
    ['diff --git a/my file b/my file', ['a/my file', 'b/my file']],
    ['diff --git a/x b/y b/z', ['a/x b/y', 'b/z']],
    ['diff --git "a/sp ace" "b/sp ace"', ['"a/sp ace"', '"b/sp ace"']],
    ['diff --git "a/q\\"x" b/q', ['"a/q\\"x"', 'b/q']],
    ['diff --git a/x y "b/x y"', ['a/x y', '"b/x y"']],
    ['diff --git i/x w/x', ['i/x', 'w/x']],
  ])('should split %j', (line, names) => {
    expect(splitGitDiffStart(line)).toEqual(names);
  });

  it.each([
    'diff --git a/x',
    'diff --git x/a y/b',
    'diff --git a/ b/x',
    'diff --git "a/x b/x',
    'diff --git a/"x b/x',
    'diff --git "a/x""b/x"',
    'diff --combined a/x b/x',
  ])('should not split %j', line => {
    expect(splitGitDiffStart(line)).toBeNull();
  });
});

describe('splitBinaryFiles', () => {
  it.each([
    ['Binary files a/x.png and b/x.png differ', true, ['a/x.png', 'b/x.png']],
    ['Binary files a/x and y.png and b/x and y.png differ', true, ['a/x and y.png', 'b/x and y.png']],
    ['Binary files "a/x y" and "b/x y" differ', true, ['"a/x y"', '"b/x y"']],
    ['Binary files /dev/null and b/x.png differ', false, ['/dev/null', 'b/x.png']],
    ['Binary files old and new differ', false, ['old', 'new']],
  ])('should split %j', (line, prefixed, names) => {
    expect(splitBinaryFiles(line, prefixed)).toEqual(names);
  });

  it.each([
    ['Binary files /dev/null and b/x and y.png differ', ['/dev/null', 'b/x and y.png']],
    ['Binary files a/x and y.png and /dev/null differ', ['a/x and y.png', '/dev/null']],
  ])('should split %j with /dev/null as a name', (line, names) => {
    expect(splitBinaryFiles(line, true, true)).toEqual(names);
  });

  it.each([
    ['Binary files /dev/null and b/x.png differ', true],
    ['Binary files a/x and b/x', true],
    ['Binary files a/x b/x differ', false],
  ])('should not split %j', (line, prefixed) => {
    expect(splitBinaryFiles(line, prefixed)).toBeNull();
  });
});

describe('splitUnixBinaryFilenames', () => {
  it.each([
    ['Binary files dir1/x.png and dir2/x.png differ', ['dir1/x.png', 'dir2/x.png']],
    ['Binary files d1/a and b.png and d2/a and b.png differ', ['d1/a and b.png', 'd2/a and b.png']],
    ['Binary files a and b and c differ', ['a and b', 'c']],
    ['Binary files x and x and x differ', ['x and x', 'x']],
  ])('should split %j where the names share the longest suffix', (line, names) => {
    expect(splitUnixBinaryFilenames(line)).toEqual(names);
  });

  it.each(['Binary files x differ', 'Binary files a and\nb differ', 'Binary files a and b'])(
    'should not split %j',
    line => {
      expect(splitUnixBinaryFilenames(line)).toBeNull();
    },
  );
});

describe('stripTimestamp', () => {
  it.each([
    ['file.txt 2016-10-25 11:37:14.000000000 +0200', 'file.txt'],
    ['file.txt   2016-10-25 11:37:14 -0700 extra', 'file.txt'],
    ['my file 2016-10-25 11:37:14 +0200 2017-01-01 00:00:00 +0000', 'my file'],
    ['file.txt', 'file.txt'],
    ['file 2016-10-25 11:37:14 +0200\rlabel', 'file 2016-10-25 11:37:14 +0200\rlabel'],
    ['a\r 2016-10-25 11:37:14 +0200', 'a'],
  ])('should turn %j into %j', (path, expected) => {
    expect(stripTimestamp(path)).toBe(expected);
  });
});

describe('header lines in linear time', () => {
  it.each([
    ['a diff --git line', `diff --git ${'a/b '.repeat(50000)}"\n`],
    ['a Binary files line outside git', `Binary files ${'a/b and '.repeat(25000)}"\n`],
    ['a Binary files line inside git', `diff --git a/x b/x\nBinary files ${'a and '.repeat(35000)}\n`],
    ['a diff -r Binary files line', `Binary files ${'x and '.repeat(35000)}x differ\n`],
    ['many rename lines', `diff --git a/x b/y\n${'rename from x\n'.repeat(150000)}`],
    ['a file name with a long run of spaces', `--- a${' '.repeat(200000)}x\n+++ b\n@@ -1 +1 @@\n-a\n+b\n`],
  ])('should parse %s in linear time', (_name, diff) => {
    const start = Date.now();
    parse(diff);
    expect(Date.now() - start).toBeLessThan(1000);
  });
});
