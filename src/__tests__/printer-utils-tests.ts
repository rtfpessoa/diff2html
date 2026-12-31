import { describe, expect, it } from 'vitest';
import { escapeForHtml, getHtmlId, getHtmlIds, filenameDiff, getFileIcon, diffHighlight } from '../render-utils';
import { DiffFile, DiffStyleType, LineMatchingType } from '../types';

describe('Utils', () => {
  describe('escapeForHtml', () => {
    it('should escape & with &amp;', () => {
      const result = escapeForHtml('&');
      expect(result).toBe('&amp;');
    });
    it('should escape < with &lt;', () => {
      const result = escapeForHtml('<');
      expect(result).toBe('&lt;');
    });
    it('should escape > with &gt;', () => {
      const result = escapeForHtml('>');
      expect(result).toBe('&gt;');
    });
    it('should escape " with &quot;', () => {
      const result = escapeForHtml('"');
      expect(result).toBe('&quot;');
    });
    it("should escape ' with &#x27;", () => {
      const result = escapeForHtml("'");
      expect(result).toBe('&#x27;');
    });
    it('should escape / with &#x2F;', () => {
      const result = escapeForHtml('/');
      expect(result).toBe('&#x2F;');
    });
    it('should return text without special characters as it is', () => {
      expect(escapeForHtml('const value = index + 1;')).toBe('const value = index + 1;');
    });
    it('should escape the ampersand of an entity already in the text once', () => {
      expect(escapeForHtml('&lt;&amp;')).toBe('&amp;lt;&amp;amp;');
    });
    it('should escape the same way on repeated calls', () => {
      const results = ['a/b', 'a/b', '<c>', 'plain', '<c>'].map(escapeForHtml);
      expect(results).toEqual(['a&#x2F;b', 'a&#x2F;b', '&lt;c&gt;', 'plain', '&lt;c&gt;']);
    });
    it('should escape a string containing HTML code', () => {
      const result = escapeForHtml(`<a href="/search?q=diff2html">Search 'Diff2Html'</a>`);
      expect(result).toBe(
        '&lt;a href=&quot;&#x2F;search?q=diff2html&quot;&gt;Search &#x27;Diff2Html&#x27;&lt;&#x2F;a&gt;',
      );
    });
  });

  describe('getHtmlId', () => {
    it('should generate file unique id', () => {
      const result = getHtmlId({
        oldName: 'sample.js',
        newName: 'sample.js',
      });
      expect(result).toBe('d2h-960013');
    });
  });

  describe('getHtmlIds', () => {
    it('should number the repeated ids', () => {
      const sample = { oldName: 'sample.js', newName: 'sample.js' };
      const other = { oldName: 'other.js', newName: 'other.js' };
      const result = getHtmlIds([sample, other, sample, sample]);
      expect(result).toEqual(['d2h-960013', getHtmlId(other), 'd2h-960013-2', 'd2h-960013-3']);
    });
  });

  describe('getDiffName', () => {
    it('should generate the file name for a changed file', () => {
      const result = filenameDiff({
        oldName: 'sample.js',
        newName: 'sample.js',
      });
      expect(result).toBe('sample.js');
    });
    it('should generate the file name for a changed file and full rename', () => {
      const result = filenameDiff({
        oldName: 'sample1.js',
        newName: 'sample2.js',
      });
      expect(result).toBe('sample1.js → sample2.js');
    });
    it('should generate the file name for a changed file and prefix rename', () => {
      const result = filenameDiff({
        oldName: 'src/path/sample.js',
        newName: 'source/path/sample.js',
      });
      expect(result).toBe('{src → source}/path/sample.js');
    });
    it('should generate the file name for a changed file and suffix rename', () => {
      const result = filenameDiff({
        oldName: 'src/path/sample1.js',
        newName: 'src/path/sample2.js',
      });
      expect(result).toBe('src/path/{sample1.js → sample2.js}');
    });
    it('should generate the file name for a changed file and middle rename', () => {
      const result = filenameDiff({
        oldName: 'src/really/big/path/sample.js',
        newName: 'src/small/path/sample.js',
      });
      expect(result).toBe('src/{really/big → small}/path/sample.js');
    });
    it('should generate the file name for a deleted file', () => {
      const result = filenameDiff({
        oldName: 'src/my/file.js',
        newName: '/dev/null',
      });
      expect(result).toBe('src/my/file.js');
    });
    it('should generate the file name for a new file', () => {
      const result = filenameDiff({
        oldName: '/dev/null',
        newName: 'src/my/file.js',
      });
      expect(result).toBe('src/my/file.js');
    });
    it('should not treat paths that contain dev/null as /dev/null', () => {
      expect(filenameDiff({ oldName: '/dev/null', newName: 'tools/dev/null-check.sh' })).toBe(
        'tools/dev/null-check.sh',
      );
      expect(filenameDiff({ oldName: '/dev/null', newName: 'fixtures/dev/null' })).toBe('fixtures/dev/null');
      expect(filenameDiff({ oldName: 'fixtures/dev/null', newName: '/dev/null' })).toBe('fixtures/dev/null');
      expect(filenameDiff({ oldName: 'src/dev/nullable.ts', newName: 'src/dev/optional.ts' })).toBe(
        'src/dev/{nullable.ts → optional.ts}',
      );
    });
  });

  describe('getFileIcon', () => {
    const makeFile = (overrides: Partial<DiffFile>): DiffFile => ({
      addedLines: 0,
      deletedLines: 0,
      isCombined: false,
      isGitDiff: false,
      language: 'js',
      blocks: [],
      oldName: 'sample.js',
      newName: 'sample.js',
      ...overrides,
    });

    it('should select icon from explicit file flags', () => {
      expect(getFileIcon(makeFile({ isRename: true }))).toBe('file-renamed');
      expect(getFileIcon(makeFile({ isCopy: true }))).toBe('file-renamed');
      expect(getFileIcon(makeFile({ isNew: true }))).toBe('file-added');
      expect(getFileIcon(makeFile({ isDeleted: true }))).toBe('file-deleted');
    });

    it('should select added and deleted icons from /dev/null names without git flags', () => {
      expect(getFileIcon(makeFile({ oldName: '/dev/null', newName: 'src/new.js' }))).toBe('file-added');
      expect(getFileIcon(makeFile({ oldName: 'dev/null', newName: 'src/new.js' }))).toBe('file-added');
      expect(getFileIcon(makeFile({ oldName: '\\dev\\null', newName: 'src\\new.js' }))).toBe('file-added');
      expect(getFileIcon(makeFile({ oldName: 'src/old.js', newName: '/dev/null' }))).toBe('file-deleted');
      expect(getFileIcon(makeFile({ oldName: 'src/old.js', newName: 'dev/null' }))).toBe('file-deleted');
      expect(getFileIcon(makeFile({ oldName: 'src\\old.js', newName: '\\dev\\null' }))).toBe('file-deleted');
    });

    it('should not treat paths that contain dev/null as /dev/null', () => {
      expect(getFileIcon(makeFile({ oldName: '/dev/null', newName: 'fixtures/dev/null' }))).toBe('file-added');
      expect(getFileIcon(makeFile({ oldName: 'fixtures/dev/null', newName: '/dev/null' }))).toBe('file-deleted');
      expect(getFileIcon(makeFile({ oldName: 'fixtures/dev/null', newName: 'other/dev/null' }))).toBe('file-renamed');
    });

    it('should select renamed for distinct non-dev/null names and changed otherwise', () => {
      expect(getFileIcon(makeFile({ oldName: 'old.js', newName: 'new.js' }))).toBe('file-renamed');
      expect(getFileIcon(makeFile({ oldName: 'sample.js', newName: 'sample.js' }))).toBe('file-changed');
      expect(getFileIcon(makeFile({ oldName: 'src\\sample.js', newName: 'src/sample.js' }))).toBe('file-changed');
      expect(getFileIcon(makeFile({ oldName: '/dev/null', newName: '/dev/null' }))).toBe('file-changed');
      expect(getFileIcon(makeFile({ oldName: '/dev/null', newName: 'dev/null' }))).toBe('file-changed');
    });
  });

  describe('diffHighlight', () => {
    it('should highlight two lines', () => {
      const result = diffHighlight('-var myVar = 2;', '+var myVariable = 3;', false, {
        matching: LineMatchingType.WORDS,
      });

      expect(result).toEqual({
        oldLine: {
          prefix: '-',
          content: 'var <del>myVar</del> = <del>2</del>;',
        },
        newLine: {
          prefix: '+',
          content: 'var <ins>myVariable</ins> = <ins>3</ins>;',
        },
      });
    });
    it('should highlight two lines char by char', () => {
      const result = diffHighlight('-var myVar = 2;', '+var myVariable = 3;', false, {
        diffStyle: DiffStyleType.CHAR,
      });

      expect(result).toEqual({
        oldLine: {
          prefix: '-',
          content: 'var myVar = <del>2</del>;',
        },
        newLine: {
          prefix: '+',
          content: 'var myVar<ins>iable</ins> = <ins>3</ins>;',
        },
      });
    });
    it('should highlight combined diff lines', () => {
      const result = diffHighlight(' -var myVar = 2;', ' +var myVariable = 3;', true, {
        diffStyle: DiffStyleType.WORD,
        matching: LineMatchingType.WORDS,
        matchWordsThreshold: 1.0,
      });

      expect(result).toEqual({
        oldLine: {
          prefix: ' -',
          content: 'var <del class="d2h-change">myVar</del> = <del class="d2h-change">2</del>;',
        },
        newLine: {
          prefix: ' +',
          content: 'var <ins class="d2h-change">myVariable</ins> = <ins class="d2h-change">3</ins>;',
        },
      });
    });
  });
});
