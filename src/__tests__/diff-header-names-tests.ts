import { describe, expect, it } from 'vitest';
import { parse } from '../diff-parser';
import {
  splitBinaryFiles,
  splitGitBinaryFiles,
  splitGitDiffStart,
  splitUnixBinaryFilenames,
  stripTimestamp,
} from '../diff-header-names';

describe('splitGitDiffStart', () => {
  it.each([
    ['diff --git a/file b/file', ['a/file', 'b/file']],
    ['diff --git a/my file b/my file', ['a/my file', 'b/my file']],
    ['diff --git a/x b/y b/z', ['a/x b/y', 'b/z']],
    ['diff --git "a/sp ace" "b/sp ace"', ['"a/sp ace"', '"b/sp ace"']],
    ['diff --git "a/q\\"x" b/q', ['"a/q\\"x"', 'b/q']],
    ['diff --git a/x y "b/x y"', ['a/x y', '"b/x y"']],
    ['diff --git i/x w/x', ['i/x', 'w/x']],
    ['diff --git src/my file src/my file', ['src/my file', 'src/my file']],
    ['diff --git a/x b/run.sh b/x b/run.sh', ['a/x b/run.sh', 'b/x b/run.sh']],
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
    'diff --git x"y x"y',
    'diff --git z/x b/x',
    'diff --git a/x z/x',
    'diff --git a/x_b/x',
  ])('should not split %j', line => {
    expect(splitGitDiffStart(line)).toBeNull();
  });

  it.each([
    ['diff --git old/my file new/my file', { srcPrefix: 'old/', dstPrefix: 'new/' }, ['old/my file', 'new/my file']],
    ['diff --git old/my file my file', { srcPrefix: 'old/', dstPrefix: '' }, ['old/my file', 'my file']],
    ['diff --git my file new/my file', { dstPrefix: 'new/' }, ['my file', 'new/my file']],
    ['diff --git a/my file my file', {}, ['a/my file', 'my file']],
    ['diff --git my file my file', { srcPrefix: 'old/', dstPrefix: 'new/' }, ['my file', 'my file']],
    [
      'diff --git a/x b/run.sh b/x b/run.sh',
      { srcPrefix: 'old/', dstPrefix: 'new/' },
      ['a/x b/run.sh', 'b/x b/run.sh'],
    ],
    ['diff --git my file b/my file', {}, ['my file', 'b/my file']],
  ])('should split %j with prefixes %j', (line, prefixes, names) => {
    expect(splitGitDiffStart(line, prefixes)).toEqual(names);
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
    expect(splitGitBinaryFiles(line, {})).toEqual(names);
  });
});

describe('splitGitBinaryFiles', () => {
  it.each([
    [
      'Binary files src/x and y and dst/x and y differ',
      { srcPrefix: 'src/', dstPrefix: 'dst/' },
      ['src/x and y', 'dst/x and y'],
    ],
    [
      'Binary files old/x and y and new-side/x and y differ',
      { srcPrefix: 'old/', dstPrefix: 'new-side/' },
      ['old/x and y', 'new-side/x and y'],
    ],
    ['Binary files src/x and y and b/x and y differ', { srcPrefix: 'src/' }, ['src/x and y', 'b/x and y']],
    ['Binary files a/x and y and dst/x and y differ', { dstPrefix: 'dst/' }, ['a/x and y', 'dst/x and y']],
    [
      'Binary files a/x and y and b/x and y differ',
      { srcPrefix: 'src/', dstPrefix: 'dst/' },
      ['a/x and y', 'b/x and y'],
    ],
    ['Binary files src/x and y and x and y differ', { srcPrefix: 'src/' }, ['src/x and y', 'x and y']],
    ['Binary files x and y and b/x and y differ', {}, ['x and y', 'b/x and y']],
    ['Binary files src/x and y and dst/x and y differ', {}, ['src/x and y and dst/x', 'y']],
  ])('should split %j with prefixes %j', (line, prefixes, names) => {
    expect(splitGitBinaryFiles(line, prefixes)).toEqual(names);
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
    [
      'a git Binary files line that differs',
      `diff --git a/x b/x\nBinary files ${'a/b and '.repeat(25000)}b/c differ\n`,
    ],
    [
      'a renamed git Binary files line',
      `diff --git a/x b/y\nrename from x\nrename to y\nBinary files ${'a/b and '.repeat(25000)}b/c differ\n`,
    ],
    ['many rename lines', `diff --git a/x b/y\n${'rename from x\n'.repeat(150000)}`],
    ['a file name with a long run of spaces', `--- a${' '.repeat(200000)}x\n+++ b\n@@ -1 +1 @@\n-a\n+b\n`],
    ['many blank context lines', `--- a\n+++ b\n@@ -1,150001 +1,150001 @@\n${'\n'.repeat(150000)} a\n`],
    ['many empty lines after a hunk', `--- a\n+++ b\n@@ -1,200000 +1,200000 @@\n a\n${'\n'.repeat(150000)}`],
  ])('should parse %s in linear time', (_name, diff) => {
    const start = Date.now();
    parse(diff);
    expect(Date.now() - start).toBeLessThan(1000);
  });

  it.each([
    [100, 100, [100, 101]],
    [101, undefined, [102]],
  ])('should read a merge of %i parents with a parent count of %s', (parents, parentCount, lengths) => {
    const marker = '@'.repeat(parents + 1);
    const hashes = Array.from({ length: parents }, () => 'a1').join();
    const modes = Array.from({ length: parents }, () => '100644').join();
    const diff =
      `diff --cc f\nindex ${hashes}..b2\nmode ${modes}..100755\n--- a/f\n+++ b/f\n` +
      `${marker}${' -1'.repeat(parents)} +1,2 ${marker}\n\n${' '.repeat(parents)}x\n`;
    const [file] = parse(diff);
    expect(file.parentCount).toEqual(parentCount);
    expect(file.checksumBefore?.length).toEqual(parentCount);
    expect(file.oldMode?.length).toEqual(parentCount);
    expect(file.blocks[0].lines.map(line => line.content.length)).toEqual(lengths);
  });

  it.each([
    ['index', `index ${'a,'.repeat(5e6)}a..b`],
    ['mode', `mode ${'100644,'.repeat(1e6)}100644..100755`],
    ['hunk', `@@@${' -1'.repeat(5e6)} +1 @@@`],
  ])('should not overflow the stack when the %s line claims millions of parents', (_, header) => {
    const diff = `diff --cc f\n${header}\n--- a/f\n+++ b/f\n@@@ -1 -1 +1 @@@\n++x\n`;
    expect(() => parse(diff)).not.toThrow();
  });

  it('should parse a git Binary files line with configured prefixes in linear time', () => {
    const diff = `diff --git a/x b/x\nBinary files src/${'a and '.repeat(35000)}dst/a differ\n`;
    const start = Date.now();
    parse(diff, { srcPrefix: 'src/', dstPrefix: 'new-side/' });
    expect(Date.now() - start).toBeLessThan(1000);
  });
});
