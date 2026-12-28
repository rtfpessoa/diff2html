import { describe, expect, it, vi } from 'vitest';
import { parse, type DiffParserConfig } from '../diff-parser';

describe('DiffParser', () => {
  describe('generateDiffJson', () => {
    it('should parse unix with \n diff', () => {
      const diff =
        'diff --git a/sample b/sample\n' +
        'index 0000001..0ddf2ba\n' +
        '--- a/sample\n' +
        '+++ b/sample\n' +
        '@@ -1 +1 @@\n' +
        '-test\n' +
        '+test1r\n';
      const result = parse(diff);
      expect(result).toMatchInlineSnapshot(`
        [
          {
            "addedLines": 1,
            "blocks": [
              {
                "header": "@@ -1 +1 @@",
                "lines": [
                  {
                    "content": "-test",
                    "newNumber": undefined,
                    "oldNumber": 1,
                    "type": "delete",
                  },
                  {
                    "content": "+test1r",
                    "newNumber": 1,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                ],
                "newStartLine": 1,
                "oldStartLine": 1,
                "oldStartLine2": null,
              },
            ],
            "checksumAfter": "0ddf2ba",
            "checksumBefore": "0000001",
            "deletedLines": 1,
            "isCombined": false,
            "isGitDiff": true,
            "language": undefined,
            "newName": "sample",
            "oldName": "sample",
          },
        ]
      `);
    });

    it('should parse windows with \r\n diff', () => {
      const diff =
        'diff --git a/sample b/sample\r\n' +
        'index 0000001..0ddf2ba\r\n' +
        '--- a/sample\r\n' +
        '+++ b/sample\r\n' +
        '@@ -1 +1 @@\r\n' +
        '-test\r\n' +
        '+test1r\r\n';
      const result = parse(diff);
      expect(result).toMatchInlineSnapshot(`
        [
          {
            "addedLines": 1,
            "blocks": [
              {
                "header": "@@ -1 +1 @@",
                "lines": [
                  {
                    "content": "-test",
                    "newNumber": undefined,
                    "oldNumber": 1,
                    "type": "delete",
                  },
                  {
                    "content": "+test1r",
                    "newNumber": 1,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                ],
                "newStartLine": 1,
                "oldStartLine": 1,
                "oldStartLine2": null,
              },
            ],
            "checksumAfter": "0ddf2ba",
            "checksumBefore": "0000001",
            "deletedLines": 1,
            "isCombined": false,
            "isGitDiff": true,
            "language": undefined,
            "newName": "sample",
            "oldName": "sample",
          },
        ]
      `);
    });

    it('should parse old os x with \r diff', () => {
      const diff =
        'diff --git a/sample b/sample\r' +
        'index 0000001..0ddf2ba\r' +
        '--- a/sample\r' +
        '+++ b/sample\r' +
        '@@ -1 +1 @@\r' +
        '-test\r' +
        '+test1r\r';
      const result = parse(diff);
      expect(result).toMatchInlineSnapshot(`
        [
          {
            "addedLines": 1,
            "blocks": [
              {
                "header": "@@ -1 +1 @@",
                "lines": [
                  {
                    "content": "-test",
                    "newNumber": undefined,
                    "oldNumber": 1,
                    "type": "delete",
                  },
                  {
                    "content": "+test1r",
                    "newNumber": 1,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                ],
                "newStartLine": 1,
                "oldStartLine": 1,
                "oldStartLine2": null,
              },
            ],
            "checksumAfter": "0ddf2ba",
            "checksumBefore": "0000001",
            "deletedLines": 1,
            "isCombined": false,
            "isGitDiff": true,
            "language": undefined,
            "newName": "sample",
            "oldName": "sample",
          },
        ]
      `);
    });

    describe('carriage returns in line content', () => {
      const contents = (diff: string): string[] => parse(diff)[0].blocks[0].lines.map(line => line.content);

      it('should keep a carriage return that ends a content line in a unix diff', () => {
        const diff = '--- a/sample\n+++ b/sample\n@@ -1,2 +1,2 @@\n-a\r\n+a\n same\r\n';

        expect(contents(diff)).toEqual(['-a\r', '+a', ' same\r']);
      });

      it('should keep one carriage return of a windows line ending inside a windows diff', () => {
        const diff = '--- a/sample\r\n+++ b/sample\r\n@@ -1 +1 @@\r\n-a\r\r\n+a\r\n';

        expect(contents(diff)).toEqual(['-a\r', '+a']);
      });

      it('should keep several carriage returns before a line ending and the no newline marker after them', () => {
        const diff = '--- a/sample\n+++ b/sample\n@@ -1 +1 @@\n-a\r\r\r\n\\ No newline at end of file\n+a\n';
        const [line] = parse(diff)[0].blocks[0].lines;

        expect(line.content).toBe('-a\r\r\r');
        expect(line.noNewline).toBe('\\ No newline at end of file');
      });

      it.each([
        ['unix', '--- a/s\n+++ b/s\n@@ -1,2 +1,2 @@\n-a\r-b\n+c\r\n+d\n'],
        ['windows', '--- a/s\r\n+++ b/s\r\n@@ -1,2 +1,2 @@\r\n-a\r-b\r\n+c\r\r\n+d\n'],
      ])(
        'should end a line at a lone carriage return and keep the ones before a line feed in a %s diff',
        (_name, diff) => {
          expect(contents(diff)).toEqual(['-a', '-b', '+c\r', '+d']);
        },
      );

      it.each([
        ['unix', '\n'],
        ['windows', '\r\n'],
      ])('should split a long run of carriage returns in linear time in a %s diff', (_name, eol) => {
        const run = '\r'.repeat(200000);
        const diff = ['--- a/sample', '+++ b/sample', '@@ -1 +1 @@', '-a', `+a${run}b`, ''].join(eol);

        const start = Date.now();
        const [file] = parse(diff);

        expect(Date.now() - start).toBeLessThan(1000);
        expect(file.blocks[0].lines.map(line => line.content)).toEqual(['-a', '+a']);
      });

      it('should accept unix line endings mixed into a windows diff', () => {
        const diff = '--- a/sample\r\n+++ b/sample\n@@ -1 +1 @@\r\n-a\n+b\r\n';

        expect(contents(diff)).toEqual(['-a', '+b']);
      });

      it('should strip carriage returns from headers and file names in a unix diff', () => {
        const diff =
          'diff --git a/sample b/sample\r\n' +
          'index 0000001..0ddf2ba 100644\r\n' +
          '--- a/sample\r\n' +
          '+++ b/sample\r\n' +
          '@@ -1 +1 @@\r\n' +
          '-a\r\n' +
          '\\ No newline at end of file\r\n' +
          '+b\n';
        const [file] = parse(diff.replace('diff --git a/sample b/sample\r\n', 'diff --git a/sample b/sample\n'));

        expect(file.oldName).toBe('sample');
        expect(file.newName).toBe('sample');
        expect(file.checksumAfter).toBe('0ddf2ba');
        expect(file.blocks[0].header).toBe('@@ -1 +1 @@');
        expect(file.blocks[0].lines.map(line => line.content)).toEqual(['-a\r', '+b']);
        expect(file.blocks[0].lines[0].noNewline).toBe('\\ No newline at end of file');
      });
    });

    it('should parse mixed eols diff', () => {
      const diff =
        'diff --git a/sample b/sample\n' +
        'index 0000001..0ddf2ba\r\n' +
        '--- a/sample\r' +
        '+++ b/sample\r\n' +
        '@@ -1 +1 @@\n' +
        '-test\r' +
        '+test1r\n';
      const result = parse(diff);
      expect(result).toMatchInlineSnapshot(`
        [
          {
            "addedLines": 1,
            "blocks": [
              {
                "header": "@@ -1 +1 @@",
                "lines": [
                  {
                    "content": "-test",
                    "newNumber": undefined,
                    "oldNumber": 1,
                    "type": "delete",
                  },
                  {
                    "content": "+test1r",
                    "newNumber": 1,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                ],
                "newStartLine": 1,
                "oldStartLine": 1,
                "oldStartLine2": null,
              },
            ],
            "checksumAfter": "0ddf2ba",
            "checksumBefore": "0000001",
            "deletedLines": 1,
            "isCombined": false,
            "isGitDiff": true,
            "language": undefined,
            "newName": "sample",
            "oldName": "sample",
          },
        ]
      `);
    });

    it('should parse diff with special characters', () => {
      const diff =
        'diff --git "a/bla with \ttab.scala" "b/bla with \ttab.scala"\n' +
        'index 4c679d7..e9bd385 100644\n' +
        '--- "a/bla with \ttab.scala"\n' +
        '+++ "b/bla with \ttab.scala"\n' +
        '@@ -1 +1,2 @@\n' +
        '-cenas\n' +
        '+cenas com ananas\n' +
        '+bananas';
      const result = parse(diff);
      expect(result).toMatchInlineSnapshot(`
        [
          {
            "addedLines": 2,
            "blocks": [
              {
                "header": "@@ -1 +1,2 @@",
                "lines": [
                  {
                    "content": "-cenas",
                    "newNumber": undefined,
                    "oldNumber": 1,
                    "type": "delete",
                  },
                  {
                    "content": "+cenas com ananas",
                    "newNumber": 1,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                  {
                    "content": "+bananas",
                    "newNumber": 2,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                ],
                "newStartLine": 1,
                "oldStartLine": 1,
                "oldStartLine2": null,
              },
            ],
            "checksumAfter": "e9bd385",
            "checksumBefore": "4c679d7",
            "deletedLines": 1,
            "isCombined": false,
            "isGitDiff": true,
            "language": "scala",
            "mode": "100644",
            "newName": "bla with 	tab.scala",
            "oldName": "bla with 	tab.scala",
          },
        ]
      `);
    });

    it('should decode file names git quotes with escapes', () => {
      const diff =
        'diff --git "a/\\303\\274n\\303\\257.txt" "b/\\303\\274n\\303\\257.txt"\n' +
        'index 4c679d7..e9bd385 100644\n' +
        '--- "a/\\303\\274n\\303\\257.txt"\n' +
        '+++ "b/\\303\\274n\\303\\257.txt"\n' +
        '@@ -1 +1 @@\n' +
        '-a\n' +
        '+b\n' +
        'diff --git "a/say \\"hi\\".txt" "b/\\344\\275\\240\\345\\245\\275.txt"\n' +
        'similarity index 100%\n' +
        'rename from "say \\"hi\\".txt"\n' +
        'rename to "\\344\\275\\240\\345\\245\\275.txt"\n' +
        'diff --git "a/😀\\"q.txt" "b/😀\\"q.txt"\n' +
        '--- "a/😀\\"q.txt"\n' +
        '+++ "b/😀\\"q.txt"\n' +
        '@@ -1 +1 @@\n' +
        '-a\n' +
        '+b\n';
      const result = parse(diff);
      expect(result.map(file => [file.oldName, file.newName])).toEqual([
        ['ünï.txt', 'ünï.txt'],
        ['say "hi".txt', '你好.txt'],
        ['😀"q.txt', '😀"q.txt'],
      ]);
    });

    it('should keep backslashes in unquoted file names', () => {
      const diff = '--- C:\\work\\old.txt\n' + '+++ C:\\work\\new.txt\n' + '@@ -1 +1 @@\n' + '-a\n' + '+b\n';
      const result = parse(diff);
      expect([result[0].oldName, result[0].newName]).toEqual(['C:\\work\\old.txt', 'C:\\work\\new.txt']);
    });

    it('should parse diff with a space in the file name', () => {
      // git ends --- and +++ names that contain a space with a TAB
      const diff =
        'diff --git a/My Docs/app.js b/My Docs/app.js\n' +
        'index 4c679d7..e9bd385 100644\n' +
        '--- a/My Docs/app.js\t\n' +
        '+++ b/My Docs/app.js\t\n' +
        '@@ -1 +1,2 @@\n' +
        ' const x = 1;\n' +
        '+const y = 2;';
      const [file] = parse(diff);
      expect(file.oldName).toBe('My Docs/app.js');
      expect(file.newName).toBe('My Docs/app.js');
      expect(file.language).toBe('js');
    });

    it('should decode quoted Git paths without stripping filename characters', () => {
      const path = String.raw`😀 \"hi\"\\test 2016-10-25 11:37:14 +0200.txt\t`;
      const diff = `diff --git "a/${path}" "b/${path}"\n--- "a/${path}"\t\n+++ "b/${path}"\t\n@@ -1 +1 @@\n-a\n+b\n`;
      const [file] = parse(diff);
      const filename = '😀 "hi"\\test 2016-10-25 11:37:14 +0200.txt\t';
      expect([file.oldName, file.newName]).toEqual([filename, filename]);
    });

    it.each(['rename', 'copy'])('should decode Git %s metadata without stripping path prefixes', operation => {
      const from = String.raw`a/say \"hi\".txt`;
      const to = String.raw`b/\344\275\240\345\245\275.txt`;
      const diff = `diff --git "a/${from}" "b/${to}"\nsimilarity index 100%\n${operation} from "${from}"\n${operation} to "${to}"\n`;
      const [file] = parse(diff);
      expect([file.oldName, file.newName]).toEqual(['a/say "hi".txt', 'b/你好.txt']);
    });

    it('should decode quoted Git paths when there are no file headers', () => {
      const path = String.raw`\303\274ni and foo.txt`;
      const diff = `diff --git "a/${path}" "b/${path}"\nold mode 100644\nnew mode 100755\n`;
      const [file] = parse(diff);
      expect([file.oldName, file.newName]).toEqual(['üni and foo.txt', 'üni and foo.txt']);
    });

    it('should decode quoted binary filenames that contain the separator text', () => {
      const path = String.raw`\303\274ni and foo.bin`;
      const diff = `diff --git "a/${path}" "b/${path}"\nBinary files "a/${path}" and "b/${path}" differ\n`;
      const [file] = parse(diff);
      expect([file.oldName, file.newName, file.isBinary]).toEqual(['üni and foo.bin', 'üni and foo.bin', true]);
    });

    it.each([
      ['modified', 'a/bin and b', 'b/bin and b', 'bin and b', 'bin and b'],
      ['added', '/dev/null', 'b/new and b', '/dev/null', 'new and b'],
      ['deleted', 'a/new and b', '/dev/null', 'new and b', '/dev/null'],
      [
        'modified, in a directory ending in " and b",',
        'a/x and b/y.png',
        'b/x and b/y.png',
        'x and b/y.png',
        'x and b/y.png',
      ],
      [
        'modified, with diff.mnemonicPrefix,',
        'i/salt and c/p.bin',
        'w/salt and c/p.bin',
        'salt and c/p.bin',
        'salt and c/p.bin',
      ],
      ['modified, with --no-prefix,', 'bin and b', 'bin and b', 'bin and b', 'bin and b'],
      ['added, with --no-prefix,', '/dev/null', 'new and b.png', '/dev/null', 'new and b.png'],
    ])('should keep " and " inside the name of a %s binary file', (_, oldPath, newPath, oldName, newName) => {
      const diff = `diff --git a/x b/x\nindex 8fbd332..a548eec 100644\nBinary files ${oldPath} and ${newPath} differ\n`;
      const [file] = parse(diff);
      expect([file.oldName, file.newName, file.isBinary]).toEqual([oldName, newName, true]);
    });

    it.each([
      ['--src-prefix=src/ --dst-prefix=dst/', 'src/', 'dst/'],
      ['--src-prefix=old/ --dst-prefix=new-side/', 'old/', 'new-side/'],
      ['--src-prefix=src/', 'src/', 'b/'],
      ['--dst-prefix=dst/', 'a/', 'dst/'],
    ])('should keep " and " inside a binary file name written with %s', (_, src, dst) => {
      const diff =
        `diff --git ${src}x and b/y.png ${dst}x and b/y.png\n` +
        'index 05ae5f1..63eb72c 100644\n' +
        `Binary files ${src}x and b/y.png and ${dst}x and b/y.png differ\n`;
      const config = { srcPrefix: src, dstPrefix: dst };
      const [file] = parse(diff, config);
      expect([file.oldName, file.newName, file.isBinary]).toEqual(['x and b/y.png', 'x and b/y.png', true]);
    });

    it.each([
      ['starts with a git prefix', 'a/repo', 'b/repo', 'repo', 'repo'],
      ['has no git prefix', 'old/repo', 'new/repo', 'old/repo', 'new/repo'],
    ])('should keep a file name that is the configured prefix when it %s', (_, src, dst, oldName, newName) => {
      const diff = `--- ${src}\n+++ ${dst}\n@@ -1 +1 @@\n-a\n+b\n`;
      expect(parse(diff, { srcPrefix: src, dstPrefix: dst })).toMatchObject([{ oldName, newName }]);
    });

    it('should ignore prefixes that are null', () => {
      const config = { srcPrefix: null, dstPrefix: null } as unknown as DiffParserConfig;
      const [file] = parse('--- nullable.js\n+++ nullable.js\n@@ -1 +1 @@\n-a\n+b\n', config);
      expect([file.oldName, file.newName]).toEqual(['nullable.js', 'nullable.js']);
    });

    it.each([
      [
        'renamed',
        'diff --git a/old and b b/new and b\nsimilarity index 99%\nrename from old and b\nrename to new and b\n' +
          'index 941867e..db67578 100644\nBinary files a/old and b and b/new and b differ\n',
        ['old and b', 'new and b', '941867e', 'db67578'],
      ],
      [
        'renamed, with --no-prefix,',
        'diff --git old and b new and b\nsimilarity index 99%\nrename from old and b\nrename to new and b\n' +
          'index 941867e..db67578 100644\nBinary files old and b and new and b differ\n',
        ['old and b', 'new and b', '941867e', 'db67578'],
      ],
      [
        'copied',
        'diff --git a/x and b/y.png b/copy and b\nsimilarity index 97%\ncopy from x and b/y.png\ncopy to copy and b\n' +
          'index 05ae5f1..69eafb0 100644\nBinary files a/x and b/y.png and b/copy and b differ\n',
        ['x and b/y.png', 'copy and b', '05ae5f1', '69eafb0'],
      ],
    ])('should keep the names and checksums of a %s binary file', (_, diff, [oldName, newName, before, after]) => {
      const [file] = parse(diff);
      expect([file.oldName, file.newName, file.checksumBefore, file.checksumAfter]).toEqual([
        oldName,
        newName,
        before,
        after,
      ]);
      expect([file.isBinary, file.blocks.map(block => block.header)]).toEqual([true, ['Binary file']]);
    });

    it('should parse diff with prefix', () => {
      const diff =
        'diff --git "\tbla with \ttab.scala" "\tbla with \ttab.scala"\n' +
        'index 4c679d7..e9bd385 100644\n' +
        '--- "\tbla with \ttab.scala"\n' +
        '+++ "\tbla with \ttab.scala"\n' +
        '@@ -1 +1,2 @@\n' +
        '-cenas\n' +
        '+cenas com ananas\n' +
        '+bananas';
      const result = parse(diff);
      expect(result).toMatchInlineSnapshot(`
        [
          {
            "addedLines": 2,
            "blocks": [
              {
                "header": "@@ -1 +1,2 @@",
                "lines": [
                  {
                    "content": "-cenas",
                    "newNumber": undefined,
                    "oldNumber": 1,
                    "type": "delete",
                  },
                  {
                    "content": "+cenas com ananas",
                    "newNumber": 1,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                  {
                    "content": "+bananas",
                    "newNumber": 2,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                ],
                "newStartLine": 1,
                "oldStartLine": 1,
                "oldStartLine2": null,
              },
            ],
            "checksumAfter": "e9bd385",
            "checksumBefore": "4c679d7",
            "deletedLines": 1,
            "isCombined": false,
            "isGitDiff": true,
            "language": "scala",
            "mode": "100644",
            "newName": "	bla with 	tab.scala",
            "oldName": "	bla with 	tab.scala",
          },
        ]
      `);
    });

    it('should parse diff with deleted file', () => {
      const diff =
        'diff --git a/src/var/strundefined.js b/src/var/strundefined.js\n' +
        'deleted file mode 100644\n' +
        'index 04e16b0..0000000\n' +
        '--- a/src/var/strundefined.js\n' +
        '+++ /dev/null\n' +
        '@@ -1,3 +0,0 @@\n' +
        '-define(() => {\n' +
        '-  return typeof undefined;\n' +
        '-});\n';
      const result = parse(diff);
      expect(result).toMatchInlineSnapshot(`
        [
          {
            "addedLines": 0,
            "blocks": [
              {
                "header": "@@ -1,3 +0,0 @@",
                "lines": [
                  {
                    "content": "-define(() => {",
                    "newNumber": undefined,
                    "oldNumber": 1,
                    "type": "delete",
                  },
                  {
                    "content": "-  return typeof undefined;",
                    "newNumber": undefined,
                    "oldNumber": 2,
                    "type": "delete",
                  },
                  {
                    "content": "-});",
                    "newNumber": undefined,
                    "oldNumber": 3,
                    "type": "delete",
                  },
                ],
                "newStartLine": 0,
                "oldStartLine": 1,
                "oldStartLine2": null,
              },
            ],
            "checksumAfter": "0000000",
            "checksumBefore": "04e16b0",
            "deletedFileMode": "100644",
            "deletedLines": 3,
            "isCombined": false,
            "isDeleted": true,
            "isGitDiff": true,
            "language": "js",
            "newName": "/dev/null",
            "oldName": "src/var/strundefined.js",
          },
        ]
      `);
    });

    it('should parse diff with new file', () => {
      const diff =
        'diff --git a/test.js b/test.js\n' +
        'new file mode 100644\n' +
        'index 0000000..e1e22ec\n' +
        '--- /dev/null\n' +
        '+++ b/test.js\n' +
        '@@ -0,0 +1,5 @@\n' +
        "+var parser = require('./source/git-parser');\n" +
        '+\n' +
        '+var patchLineList = [ false, false, false, false ];\n' +
        '+\n' +
        '+console.log(parser.parsePatchDiffResult(text, patchLineList));\n';
      const result = parse(diff);
      expect(result).toMatchInlineSnapshot(`
        [
          {
            "addedLines": 5,
            "blocks": [
              {
                "header": "@@ -0,0 +1,5 @@",
                "lines": [
                  {
                    "content": "+var parser = require('./source/git-parser');",
                    "newNumber": 1,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                  {
                    "content": "+",
                    "newNumber": 2,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                  {
                    "content": "+var patchLineList = [ false, false, false, false ];",
                    "newNumber": 3,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                  {
                    "content": "+",
                    "newNumber": 4,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                  {
                    "content": "+console.log(parser.parsePatchDiffResult(text, patchLineList));",
                    "newNumber": 5,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                ],
                "newStartLine": 1,
                "oldStartLine": 0,
                "oldStartLine2": null,
              },
            ],
            "checksumAfter": "e1e22ec",
            "checksumBefore": "0000000",
            "deletedLines": 0,
            "isCombined": false,
            "isGitDiff": true,
            "isNew": true,
            "language": "js",
            "newFileMode": "100644",
            "newName": "test.js",
            "oldName": "/dev/null",
          },
        ]
      `);
    });

    it('should parse diff with nested diff', () => {
      const diff =
        'diff --git a/src/offset.js b/src/offset.js\n' +
        'index cc6ffb4..fa51f18 100644\n' +
        '--- a/src/offset.js\n' +
        '+++ b/src/offset.js\n' +
        '@@ -1,6 +1,5 @@\n' +
        "+var parser = require('./source/git-parser');\n" +
        '+\n' +
        "+var text = 'diff --git a/components/app/app.html b/components/app/app.html\\nindex ecb7a95..027bd9b 100644\\n--- a/components/app/app.html\\n+++ b/components/app/app.html\\n@@ -52,0 +53,3 @@\\n+\\n+\\n+\\n@@ -56,0 +60,3 @@\\n+\\n+\\n+\\n'\n" +
        '+var patchLineList = [ false, false, false, false ];\n' +
        '+\n' +
        '+console.log(parser.parsePatchDiffResult(text, patchLineList));\n';
      const result = parse(diff);
      expect(result).toMatchInlineSnapshot(`
        [
          {
            "addedLines": 6,
            "blocks": [
              {
                "header": "@@ -1,6 +1,5 @@",
                "lines": [
                  {
                    "content": "+var parser = require('./source/git-parser');",
                    "newNumber": 1,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                  {
                    "content": "+",
                    "newNumber": 2,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                  {
                    "content": "+var text = 'diff --git a/components/app/app.html b/components/app/app.html\\nindex ecb7a95..027bd9b 100644\\n--- a/components/app/app.html\\n+++ b/components/app/app.html\\n@@ -52,0 +53,3 @@\\n+\\n+\\n+\\n@@ -56,0 +60,3 @@\\n+\\n+\\n+\\n'",
                    "newNumber": 3,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                  {
                    "content": "+var patchLineList = [ false, false, false, false ];",
                    "newNumber": 4,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                  {
                    "content": "+",
                    "newNumber": 5,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                  {
                    "content": "+console.log(parser.parsePatchDiffResult(text, patchLineList));",
                    "newNumber": 6,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                ],
                "newStartLine": 1,
                "oldStartLine": 1,
                "oldStartLine2": null,
              },
            ],
            "checksumAfter": "fa51f18",
            "checksumBefore": "cc6ffb4",
            "deletedLines": 0,
            "isCombined": false,
            "isGitDiff": true,
            "language": "js",
            "mode": "100644",
            "newName": "src/offset.js",
            "oldName": "src/offset.js",
          },
        ]
      `);
    });

    it('should parse diff with multiple blocks', () => {
      const diff =
        'diff --git a/src/attributes/classes.js b/src/attributes/classes.js\n' +
        'index c617824..c8d1393 100644\n' +
        '--- a/src/attributes/classes.js\n' +
        '+++ b/src/attributes/classes.js\n' +
        '@@ -1,10 +1,9 @@\n' +
        ' define([\n' +
        '   "../core",\n' +
        '   "../var/rnotwhite",\n' +
        '-  "../var/strundefined",\n' +
        '   "../data/var/dataPriv",\n' +
        '   "../core/init"\n' +
        '-], function( jQuery, rnotwhite, strundefined, dataPriv ) {\n' +
        '+], function( jQuery, rnotwhite, dataPriv ) {\n' +
        ' \n' +
        ' var rclass = /[\\t\\r\\n\\f]/g;\n' +
        ' \n' +
        '@@ -128,7 +127,7 @@ jQuery.fn.extend({\n' +
        '         }\n' +
        ' \n' +
        '       // Toggle whole class name\n' +
        '-      } else if ( type === strundefined || type === "boolean" ) {\n' +
        '+      } else if ( value === undefined || type === "boolean" ) {\n' +
        '         if ( this.className ) {\n' +
        '           // store className if set\n' +
        '           dataPriv.set( this, "__className__", this.className );\n';
      const result = parse(diff);
      expect(result).toMatchInlineSnapshot(`
        [
          {
            "addedLines": 2,
            "blocks": [
              {
                "header": "@@ -1,10 +1,9 @@",
                "lines": [
                  {
                    "content": " define([",
                    "newNumber": 1,
                    "oldNumber": 1,
                    "type": "context",
                  },
                  {
                    "content": "   "../core",",
                    "newNumber": 2,
                    "oldNumber": 2,
                    "type": "context",
                  },
                  {
                    "content": "   "../var/rnotwhite",",
                    "newNumber": 3,
                    "oldNumber": 3,
                    "type": "context",
                  },
                  {
                    "content": "-  "../var/strundefined",",
                    "newNumber": undefined,
                    "oldNumber": 4,
                    "type": "delete",
                  },
                  {
                    "content": "   "../data/var/dataPriv",",
                    "newNumber": 4,
                    "oldNumber": 5,
                    "type": "context",
                  },
                  {
                    "content": "   "../core/init"",
                    "newNumber": 5,
                    "oldNumber": 6,
                    "type": "context",
                  },
                  {
                    "content": "-], function( jQuery, rnotwhite, strundefined, dataPriv ) {",
                    "newNumber": undefined,
                    "oldNumber": 7,
                    "type": "delete",
                  },
                  {
                    "content": "+], function( jQuery, rnotwhite, dataPriv ) {",
                    "newNumber": 6,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                  {
                    "content": " ",
                    "newNumber": 7,
                    "oldNumber": 8,
                    "type": "context",
                  },
                  {
                    "content": " var rclass = /[\\t\\r\\n\\f]/g;",
                    "newNumber": 8,
                    "oldNumber": 9,
                    "type": "context",
                  },
                  {
                    "content": " ",
                    "newNumber": 9,
                    "oldNumber": 10,
                    "type": "context",
                  },
                ],
                "newStartLine": 1,
                "oldStartLine": 1,
                "oldStartLine2": null,
              },
              {
                "header": "@@ -128,7 +127,7 @@ jQuery.fn.extend({",
                "lines": [
                  {
                    "content": "         }",
                    "newNumber": 127,
                    "oldNumber": 128,
                    "type": "context",
                  },
                  {
                    "content": " ",
                    "newNumber": 128,
                    "oldNumber": 129,
                    "type": "context",
                  },
                  {
                    "content": "       // Toggle whole class name",
                    "newNumber": 129,
                    "oldNumber": 130,
                    "type": "context",
                  },
                  {
                    "content": "-      } else if ( type === strundefined || type === "boolean" ) {",
                    "newNumber": undefined,
                    "oldNumber": 131,
                    "type": "delete",
                  },
                  {
                    "content": "+      } else if ( value === undefined || type === "boolean" ) {",
                    "newNumber": 130,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                  {
                    "content": "         if ( this.className ) {",
                    "newNumber": 131,
                    "oldNumber": 132,
                    "type": "context",
                  },
                  {
                    "content": "           // store className if set",
                    "newNumber": 132,
                    "oldNumber": 133,
                    "type": "context",
                  },
                  {
                    "content": "           dataPriv.set( this, "__className__", this.className );",
                    "newNumber": 133,
                    "oldNumber": 134,
                    "type": "context",
                  },
                ],
                "newStartLine": 127,
                "oldStartLine": 128,
                "oldStartLine2": null,
              },
            ],
            "checksumAfter": "c8d1393",
            "checksumBefore": "c617824",
            "deletedLines": 3,
            "isCombined": false,
            "isGitDiff": true,
            "language": "js",
            "mode": "100644",
            "newName": "src/attributes/classes.js",
            "oldName": "src/attributes/classes.js",
          },
        ]
      `);
    });

    it('should parse diff with multiple files', () => {
      const diff =
        'diff --git a/src/core/init.js b/src/core/init.js\n' +
        'index e49196a..50f310c 100644\n' +
        '--- a/src/core/init.js\n' +
        '+++ b/src/core/init.js\n' +
        '@@ -101,7 +101,7 @@ var rootjQuery,\n' +
        '     // HANDLE: $(function)\n' +
        '     // Shortcut for document ready\n' +
        '     } else if ( jQuery.isFunction( selector ) ) {\n' +
        '-      return typeof rootjQuery.ready !== "undefined" ?\n' +
        '+      return rootjQuery.ready !== undefined ?\n' +
        '         rootjQuery.ready( selector ) :\n' +
        '         // Execute immediately if ready is not present\n' +
        '         selector( jQuery );\n' +
        'diff --git a/src/event.js b/src/event.js\n' +
        'index 7336f4d..6183f70 100644\n' +
        '--- a/src/event.js\n' +
        '+++ b/src/event.js\n' +
        '@@ -1,6 +1,5 @@\n' +
        ' define([\n' +
        '   "./core",\n' +
        '-  "./var/strundefined",\n' +
        '   "./var/rnotwhite",\n' +
        '   "./var/hasOwn",\n' +
        '   "./var/slice",\n';
      const result = parse(diff);
      expect(result).toMatchInlineSnapshot(`
        [
          {
            "addedLines": 1,
            "blocks": [
              {
                "header": "@@ -101,7 +101,7 @@ var rootjQuery,",
                "lines": [
                  {
                    "content": "     // HANDLE: $(function)",
                    "newNumber": 101,
                    "oldNumber": 101,
                    "type": "context",
                  },
                  {
                    "content": "     // Shortcut for document ready",
                    "newNumber": 102,
                    "oldNumber": 102,
                    "type": "context",
                  },
                  {
                    "content": "     } else if ( jQuery.isFunction( selector ) ) {",
                    "newNumber": 103,
                    "oldNumber": 103,
                    "type": "context",
                  },
                  {
                    "content": "-      return typeof rootjQuery.ready !== "undefined" ?",
                    "newNumber": undefined,
                    "oldNumber": 104,
                    "type": "delete",
                  },
                  {
                    "content": "+      return rootjQuery.ready !== undefined ?",
                    "newNumber": 104,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                  {
                    "content": "         rootjQuery.ready( selector ) :",
                    "newNumber": 105,
                    "oldNumber": 105,
                    "type": "context",
                  },
                  {
                    "content": "         // Execute immediately if ready is not present",
                    "newNumber": 106,
                    "oldNumber": 106,
                    "type": "context",
                  },
                  {
                    "content": "         selector( jQuery );",
                    "newNumber": 107,
                    "oldNumber": 107,
                    "type": "context",
                  },
                ],
                "newStartLine": 101,
                "oldStartLine": 101,
                "oldStartLine2": null,
              },
            ],
            "checksumAfter": "50f310c",
            "checksumBefore": "e49196a",
            "deletedLines": 1,
            "isCombined": false,
            "isGitDiff": true,
            "language": "js",
            "mode": "100644",
            "newName": "src/core/init.js",
            "oldName": "src/core/init.js",
          },
          {
            "addedLines": 0,
            "blocks": [
              {
                "header": "@@ -1,6 +1,5 @@",
                "lines": [
                  {
                    "content": " define([",
                    "newNumber": 1,
                    "oldNumber": 1,
                    "type": "context",
                  },
                  {
                    "content": "   "./core",",
                    "newNumber": 2,
                    "oldNumber": 2,
                    "type": "context",
                  },
                  {
                    "content": "-  "./var/strundefined",",
                    "newNumber": undefined,
                    "oldNumber": 3,
                    "type": "delete",
                  },
                  {
                    "content": "   "./var/rnotwhite",",
                    "newNumber": 3,
                    "oldNumber": 4,
                    "type": "context",
                  },
                  {
                    "content": "   "./var/hasOwn",",
                    "newNumber": 4,
                    "oldNumber": 5,
                    "type": "context",
                  },
                  {
                    "content": "   "./var/slice",",
                    "newNumber": 5,
                    "oldNumber": 6,
                    "type": "context",
                  },
                ],
                "newStartLine": 1,
                "oldStartLine": 1,
                "oldStartLine2": null,
              },
            ],
            "checksumAfter": "6183f70",
            "checksumBefore": "7336f4d",
            "deletedLines": 1,
            "isCombined": false,
            "isGitDiff": true,
            "language": "js",
            "mode": "100644",
            "newName": "src/event.js",
            "oldName": "src/event.js",
          },
        ]
      `);
    });

    it('should parse combined diff', () => {
      const diff =
        'diff --combined describe.c\n' +
        'index fabadb8,cc95eb0..4866510\n' +
        '--- a/describe.c\n' +
        '+++ b/describe.c\n' +
        '@@@ -98,20 -98,12 +98,20 @@@\n' +
        '   return (a_date > b_date) ? -1 : (a_date == b_date) ? 0 : 1;\n' +
        '  }\n' +
        '  \n' +
        '- static void describe(char *arg)\n' +
        ' -static void describe(struct commit *cmit, int last_one)\n' +
        '++static void describe(char *arg, int last_one)\n' +
        '  {\n' +
        ' + unsigned char sha1[20];\n' +
        ' + struct commit *cmit;\n' +
        '   struct commit_list *list;\n' +
        '   static int initialized = 0;\n' +
        '   struct commit_name *n;\n' +
        '  \n' +
        ' + if (get_sha1(arg, sha1) < 0)\n' +
        ' +     usage(describe_usage);\n' +
        ' + cmit = lookup_commit_reference(sha1);\n' +
        ' + if (!cmit)\n' +
        ' +     usage(describe_usage);\n' +
        ' +\n' +
        '   if (!initialized) {\n' +
        '       initialized = 1;\n' +
        '       for_each_ref(get_name);\n';
      const result = parse(diff);
      expect(result).toMatchInlineSnapshot(`
        [
          {
            "addedLines": 9,
            "blocks": [
              {
                "header": "@@@ -98,20 -98,12 +98,20 @@@",
                "lines": [
                  {
                    "content": "   return (a_date > b_date) ? -1 : (a_date == b_date) ? 0 : 1;",
                    "newNumber": 98,
                    "oldNumber": 98,
                    "type": "context",
                  },
                  {
                    "content": "  }",
                    "newNumber": 99,
                    "oldNumber": 99,
                    "type": "context",
                  },
                  {
                    "content": "  ",
                    "newNumber": 100,
                    "oldNumber": 100,
                    "type": "context",
                  },
                  {
                    "content": "- static void describe(char *arg)",
                    "newNumber": undefined,
                    "oldNumber": 101,
                    "type": "delete",
                  },
                  {
                    "content": " -static void describe(struct commit *cmit, int last_one)",
                    "newNumber": undefined,
                    "oldNumber": undefined,
                    "type": "delete",
                  },
                  {
                    "content": "++static void describe(char *arg, int last_one)",
                    "newNumber": 101,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                  {
                    "content": "  {",
                    "newNumber": 102,
                    "oldNumber": 102,
                    "type": "context",
                  },
                  {
                    "content": " + unsigned char sha1[20];",
                    "newNumber": 103,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                  {
                    "content": " + struct commit *cmit;",
                    "newNumber": 104,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                  {
                    "content": "   struct commit_list *list;",
                    "newNumber": 105,
                    "oldNumber": 105,
                    "type": "context",
                  },
                  {
                    "content": "   static int initialized = 0;",
                    "newNumber": 106,
                    "oldNumber": 106,
                    "type": "context",
                  },
                  {
                    "content": "   struct commit_name *n;",
                    "newNumber": 107,
                    "oldNumber": 107,
                    "type": "context",
                  },
                  {
                    "content": "  ",
                    "newNumber": 108,
                    "oldNumber": 108,
                    "type": "context",
                  },
                  {
                    "content": " + if (get_sha1(arg, sha1) < 0)",
                    "newNumber": 109,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                  {
                    "content": " +     usage(describe_usage);",
                    "newNumber": 110,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                  {
                    "content": " + cmit = lookup_commit_reference(sha1);",
                    "newNumber": 111,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                  {
                    "content": " + if (!cmit)",
                    "newNumber": 112,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                  {
                    "content": " +     usage(describe_usage);",
                    "newNumber": 113,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                  {
                    "content": " +",
                    "newNumber": 114,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                  {
                    "content": "   if (!initialized) {",
                    "newNumber": 115,
                    "oldNumber": 115,
                    "type": "context",
                  },
                  {
                    "content": "       initialized = 1;",
                    "newNumber": 116,
                    "oldNumber": 116,
                    "type": "context",
                  },
                  {
                    "content": "       for_each_ref(get_name);",
                    "newNumber": 117,
                    "oldNumber": 117,
                    "type": "context",
                  },
                ],
                "newStartLine": 98,
                "oldStartLine": 98,
                "oldStartLine2": 98,
              },
            ],
            "checksumAfter": "4866510",
            "checksumBefore": [
              "fabadb8",
              "cc95eb0",
            ],
            "deletedLines": 2,
            "isCombined": true,
            "isGitDiff": true,
            "language": "c",
            "newName": "describe.c",
            "oldName": "describe.c",
            "parentCount": 2,
          },
        ]
      `);
    });

    it('should start a new file at a diff --cc header', () => {
      // `git show --format= <commit> <merge>`: git shows the merge in the dense combined format.
      const diff =
        'diff --git a/notes.txt b/notes.txt\n' +
        'index 258cd57..f396ab0 100644\n' +
        '--- a/notes.txt\n' +
        '+++ b/notes.txt\n' +
        '@@ -1 +1,2 @@\n' +
        ' todo\n' +
        '+done\n' +
        'diff --cc readme.txt\n' +
        'index 02dc020,9550552..07eb45e\n' +
        '--- a/readme.txt\n' +
        '+++ b/readme.txt\n' +
        '@@@ -1,3 -1,3 +1,3 @@@\n' +
        '  one\n' +
        '- two main\n' +
        ' -two side\n' +
        '++two merged\n' +
        '  three\n';
      const result = parse(diff);
      expect(
        result.map(file => [
          file.oldName,
          file.newName,
          file.isGitDiff,
          file.isCombined,
          file.addedLines,
          file.deletedLines,
          file.blocks.map(block => [block.header, block.lines.length]),
        ]),
      ).toEqual([
        ['notes.txt', 'notes.txt', true, false, 1, 0, [['@@ -1 +1,2 @@', 2]]],
        ['readme.txt', 'readme.txt', true, true, 1, 2, [['@@@ -1,3 -1,3 +1,3 @@@', 5]]],
      ]);
      expect([result[0].checksumBefore, result[0].checksumAfter]).toEqual(['258cd57', 'f396ab0']);
    });

    it('should parse a merge of more than two parents', () => {
      // Written by hand: the blank line has lost its three markers.
      const diff =
        'diff --cc f\n' +
        'index 08fe19c,1a2b3c4,5d6e7f8..12e2da4\n' +
        'mode 100644,100644,100755..100755\n' +
        '--- a/f\n' +
        '+++ b/f\n' +
        '@@@@ -4,4 -5,4 -1,2 +4,5 @@@@ heading\n' +
        '  +4\n' +
        '-- 5\n' +
        '+++FIVE\n' +
        '+++-5\n' +
        '\n' +
        '   7\n';
      const [file] = parse(diff);
      expect(file).toMatchObject({
        isCombined: true,
        parentCount: 3,
        addedLines: 3,
        deletedLines: 1,
        checksumBefore: ['08fe19c', '1a2b3c4', '5d6e7f8'],
        checksumAfter: '12e2da4',
        oldMode: ['100644', '100644', '100755'],
        newMode: '100755',
      });
      const [block] = file.blocks;
      expect([block.oldStartLine, block.oldStartLine2, block.newStartLine]).toEqual([4, 5, 4]);
      expect(block.lines.map(line => [line.type, line.newNumber, line.content])).toEqual([
        ['insert', 4, '  +4'],
        ['delete', undefined, '-- 5'],
        ['insert', 5, '+++FIVE'],
        ['insert', 6, '+++-5'],
        ['context', 7, '   '],
        ['context', 8, '   7'],
      ]);
    });

    it('should number the lines of the first parent in a merge of more than two parents', () => {
      // `git show` of a merge. The first parent has the lines a, b, both, c, d.
      const diff =
        'diff --cc f\n' +
        'index 95bbec4,5441587,6372083..d68dd40\n' +
        '--- a/f\n' +
        '+++ b/f\n' +
        '@@@@ -1,5 -1,6 -1,3 +1,4 @@@@\n' +
        '   a\n' +
        '  +b\n' +
        ' - theirs\n' +
        '-- both\n' +
        '   c\n' +
        '   d\n';
      const [file] = parse(diff);
      // Only the second parent has `theirs`, so it has no number of the first parent to check.
      const firstParentLines = file.blocks[0].lines.filter(line => line.content !== ' - theirs');
      expect(firstParentLines.map(line => [line.content, line.oldNumber, line.newNumber])).toEqual([
        ['   a', 1, 1],
        ['  +b', undefined, 2],
        ['-- both', 3, undefined],
        ['   c', 4, 3],
        ['   d', 5, 4],
      ]);
    });

    it('should read one marker per line in an ordinary file after a merge of more than two parents', () => {
      const diff =
        'diff --cc f\nindex 1,2,3..4\n--- a/f\n+++ b/f\n@@@@ -1 -1 -1 +1 @@@@\n---a\n+++b\n' +
        'diff --git a/g b/g\nindex 5..6 100644\n--- a/g\n+++ b/g\n@@ -1,3 +1,3 @@\n -a\n +b\n-c\n+d\n';
      expect(parse(diff).map(file => [file.isCombined, file.blocks[0].lines.map(line => line.type)])).toEqual([
        [true, ['delete', 'insert']],
        [false, ['context', 'context', 'delete', 'insert']],
      ]);
    });

    it('should list a binary file of a diff --cc', () => {
      // `git diff` during a merge with a conflicted binary file.
      const diff =
        'diff --cc img.png\n' +
        'index 53ebb7c,a98f84b..0000000\n' +
        'Binary files differ\n' +
        'diff --cc a b.png\n' +
        'index 1111111,2222222..0000000\n' +
        'Binary files differ\n' +
        'diff --cc "\\303\\244.png"\n' +
        'index 3333333,4444444..0000000\n' +
        'Binary files differ\n';
      const result = parse(diff);
      expect(
        result.map(file => [
          file.oldName,
          file.newName,
          file.isBinary,
          file.blocks.map(block => [block.header, block.lines.length]),
        ]),
      ).toEqual([
        ['img.png', 'img.png', true, [['Binary file', 0]]],
        ['a b.png', 'a b.png', true, [['Binary file', 0]]],
        ['ä.png', 'ä.png', true, [['Binary file', 0]]],
      ]);
    });

    it.each([
      ['changed mode', ['index 2830a8c,7f33027..e433689', 'mode 100644,100644..100755', '--- a/f', '+++ b/f']],
      ['is new', ['index 0000000,0000000..e69de29', 'new file mode 100644', '--- /dev/null', '+++ b/f']],
      ['is deleted', ['index e69de29,e69de29..0000000', 'deleted file mode 100644,100644', '--- a/f', '+++ /dev/null']],
    ])('should not add the text after a merge file without hunks that %s to it', (_, header) => {
      // `git log --cc -p`: the next commit comes after the file.
      const merge = ['diff --cc f', ...header, ''].join('\n');
      const nextCommit = ['', 'commit 4cfe79c82f7275baf5d81b4eb1be84defa50f0bc', '', '    main work', '', ''].join(
        '\n',
      );
      const nextFile = 'diff --git a/g b/g\nindex 5..6 100644\n--- a/g\n+++ b/g\n@@ -1 +1 @@\n-a\n+b\n';

      const [file] = parse(merge);
      expect(file.blocks).toEqual([]);
      expect(parse(merge + nextCommit + nextFile)).toEqual([file, ...parse(nextFile)]);
    });

    it.each([
      ['rename from the old API'],
      ['copy to clipboard'],
      ['Binary files differ'],
      ['@@ marker subject'],
      ['a subject that is longer than the limit'],
    ])('should not read the text "%s" after a merge file without hunks as part of it', subject => {
      // `git log --cc -p --format=%s` does not indent the subject of the next commit.
      const merge = 'diff --cc f\nmode 100644,100644..100755\n--- a/f\n+++ b/f\n';
      expect(parse(`${merge}${subject}\n`, { diffMaxLineLength: 30 })).toEqual(parse(merge));
    });

    // `git show --format=` of a merge where both parents changed the same lines, the side parent 3 lines lower.
    const combinedDiff =
      'diff --cc note.txt\n' +
      'index 65a8b33,7c3daca..176b97c\n' +
      '--- a/note.txt\n' +
      '+++ b/note.txt\n' +
      '@@@ -6,7 -9,7 +9,7 @@@ line \n' +
      '  line 6\n' +
      '  line 7\n' +
      '  line 8\n' +
      '- line 9 main\n' +
      ' -line 9 side\n' +
      '++line 9 both\n' +
      '  line 10\n' +
      '  line 11\n' +
      '  line 12\n' +
      '@@@ -18,7 -21,7 +21,7 @@@ line 1\n' +
      '  line 18\n' +
      '  line 19\n' +
      '  line 20\n' +
      '- line 21 main\n' +
      ' -line 21 side\n' +
      '++line 21 both\n' +
      '  line 22\n' +
      '  line 23\n' +
      '  line 24\n';

    it.each([
      [
        'an ordinary file',
        'diff --git a/page.txt b/page.txt\nindex bf1a1fd..de6ee05 100644\n--- a/page.txt\n+++ b/page.txt\n' +
          '@@ -1 +1,2 @@\n top\n+new\n',
        [['@@ -1 +1,2 @@', null]],
      ],
      [
        'a binary file',
        'diff --git a/logo.png b/logo.png\nindex 737c229..eef239c 100644\nBinary files a/logo.png and b/logo.png differ\n',
        [['Binary file', null]],
      ],
    ])('should not give %s the second parent line of an earlier combined diff', (_, nextDiff, nextBlocks) => {
      const [combined, next] = parse(combinedDiff + nextDiff);
      expect(combined.blocks.map(block => [block.header, block.oldStartLine, block.oldStartLine2])).toEqual([
        ['@@@ -6,7 -9,7 +9,7 @@@ line ', 6, 9],
        ['@@@ -18,7 -21,7 +21,7 @@@ line 1', 18, 21],
      ]);
      expect(next.blocks.map(block => [block.header, block.oldStartLine2])).toEqual(nextBlocks);
    });

    it('should number the old lines of a combined diff by the lines of the first parent', () => {
      // `git show` of a merge. The first parent has the lines a, ours, b, both, c, d.
      const diff =
        'diff --cc f\n' +
        'index 1a2f9b1,8d4e2c7..5c3a7e0\n' +
        '--- a/f\n' +
        '+++ b/f\n' +
        '@@@ -1,6 -1,7 +1,7 @@@\n' +
        '  a\n' +
        ' +ours\n' +
        '  b\n' +
        ' -theirs\n' +
        '--both\n' +
        '++merged\n' +
        '  c\n' +
        '+ added by theirs\n' +
        '  d\n';
      const [file] = parse(diff);
      expect(file.blocks[0].lines.map(line => [line.content, line.oldNumber, line.newNumber])).toEqual([
        ['  a', 1, 1],
        [' +ours', undefined, 2],
        ['  b', 3, 3],
        [' -theirs', undefined, undefined],
        ['--both', 4, undefined],
        ['++merged', undefined, 4],
        ['  c', 5, 5],
        ['+ added by theirs', undefined, 6],
        ['  d', 6, 7],
      ]);
    });

    it.each([
      ['the name in the first parent', ['--- a/old1', '--- a/old2'], 'old1'],
      ['the name in the first of three parents', ['--- a/old1', '--- a/old2', '--- a/old3'], 'old1'],
      ['the name in the first parent when the second has no file', ['--- a/old1', '--- /dev/null'], 'old1'],
      ['the name in the second parent when the first has no file', ['--- /dev/null', '--- a/old2'], 'old2'],
      ['no name when no parent has the file', ['--- /dev/null', '--- /dev/null'], '/dev/null'],
      ['the only name without --combined-all-paths', ['--- a/new'], 'new'],
    ])('should give a combined diff %s as its old name', (_, oldNames, oldName) => {
      // `git show -c --combined-all-paths -M` writes the name of the file in each parent.
      const diff = [
        'diff --combined new',
        'index 997d8f0,d4fefbe..e1cfccc',
        ...oldNames,
        '+++ b/new',
        '@@@ -1,2 -1,2 +1,2 @@@',
        '  104',
        '- 105',
        ' -105 side',
        '++105 both',
        '',
      ].join('\n');
      const [file] = parse(diff);
      expect([file.oldName, file.newName]).toEqual([oldName, 'new']);
      expect(file.blocks[0].lines).toHaveLength(4);
    });

    it('should only look for the names of more parents in a combined diff', () => {
      const names = '--- a/first\n--- a/second\n+++ b/f\n';
      expect(parse(`diff --git a/f b/f\n${names}@@ -1 +1 @@\n-a\n+b\n`)[0].oldName).toBe('second');
      expect(parse(`diff --cc f\n${names}@@@ -1 -1 +1 @@@\n--a\n++b\n`)[0].oldName).toBe('first');
    });

    it('should keep deleted lines that look like the names of a combined diff', () => {
      const diff = 'diff --cc f\nindex 1,2..3\n@@@ -1,2 -1,2 +1,0 @@@\n--- a\n--- b\n';
      const [file] = parse(diff);
      expect(file.oldName).toBe('f');
      expect(file.blocks[0].lines.map(line => line.content)).toEqual(['--- a', '--- b']);
    });

    it('should parse the parent and result modes and hashes of a combined diff', () => {
      const diff =
        'diff --combined f\n' +
        'index 59362d4,7be73ce..f763426\n' +
        'mode 100644,100755..100755\n' +
        '--- a/f\n' +
        '+++ b/f\n' +
        '@@@ -1,3 -1,3 +1,3 @@@\n' +
        '  a\n' +
        '- b2\n' +
        ' -B\n' +
        '++merged\n' +
        '  c\n';
      const [file] = parse(diff);
      expect(file.checksumBefore).toEqual(['59362d4', '7be73ce']);
      expect(file.checksumAfter).toBe('f763426');
      expect(file.oldMode).toEqual(['100644', '100755']);
      expect(file.newMode).toBe('100755');
    });

    it('should parse diffs with copied files', () => {
      const diff =
        'diff --git a/index.js b/more-index.js\n' +
        'dissimilarity index 5%\n' +
        'copy from index.js\n' +
        'copy to more-index.js\n';
      const result = parse(diff);
      expect(result).toMatchInlineSnapshot(`
        [
          {
            "addedLines": 0,
            "blocks": [],
            "changedPercentage": 5,
            "deletedLines": 0,
            "isCopy": true,
            "isGitDiff": true,
            "language": "js",
            "newName": "more-index.js",
            "oldName": "index.js",
          },
        ]
      `);
    });

    it('should parse diffs with moved files', () => {
      const diff =
        'diff --git a/more-index.js b/other-index.js\n' +
        'similarity index 86%\n' +
        'rename from more-index.js\n' +
        'rename to other-index.js\n';
      const result = parse(diff);
      expect(result).toMatchInlineSnapshot(`
        [
          {
            "addedLines": 0,
            "blocks": [],
            "deletedLines": 0,
            "isGitDiff": true,
            "isRename": true,
            "language": "js",
            "newName": "other-index.js",
            "oldName": "more-index.js",
            "unchangedPercentage": 86,
          },
        ]
      `);
    });

    it('should parse diffs correct line numbers', () => {
      const diff =
        'diff --git a/sample b/sample\n' +
        'index 0000001..0ddf2ba\n' +
        '--- a/sample\n' +
        '+++ b/sample\n' +
        '@@ -1 +1,2 @@\n' +
        '-test\n' +
        '+test1r\n';
      const result = parse(diff);
      expect(result).toMatchInlineSnapshot(`
        [
          {
            "addedLines": 1,
            "blocks": [
              {
                "header": "@@ -1 +1,2 @@",
                "lines": [
                  {
                    "content": "-test",
                    "newNumber": undefined,
                    "oldNumber": 1,
                    "type": "delete",
                  },
                  {
                    "content": "+test1r",
                    "newNumber": 1,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                ],
                "newStartLine": 1,
                "oldStartLine": 1,
                "oldStartLine2": null,
              },
            ],
            "checksumAfter": "0ddf2ba",
            "checksumBefore": "0000001",
            "deletedLines": 1,
            "isCombined": false,
            "isGitDiff": true,
            "language": undefined,
            "newName": "sample",
            "oldName": "sample",
          },
        ]
      `);
    });

    it('should parse unified non git diff and strip timestamps off the headers', () => {
      const diffs = [
        // 2 hours ahead of GMT
        '--- a/sample.js  2016-10-25 11:37:14.000000000 +0200\n' +
          '+++ b/sample.js  2016-10-25 11:37:14.000000000 +0200\n' +
          '@@ -1 +1,2 @@\n' +
          '-test\n' +
          '+test1r\n' +
          '+test2r',
        // 2 hours behind GMT
        '--- a/sample.js 2016-10-25 11:37:14.000000000 -0200\n' +
          '+++ b/sample.js  2016-10-25 11:37:14.000000000 -0200\n' +
          '@@ -1 +1,2 @@\n' +
          '-test\n' +
          '+test1r\n' +
          '+test2r',
      ].join('\n');
      const result = parse(diffs);
      expect(result).toMatchInlineSnapshot(`
        [
          {
            "addedLines": 2,
            "blocks": [
              {
                "header": "@@ -1 +1,2 @@",
                "lines": [
                  {
                    "content": "-test",
                    "newNumber": undefined,
                    "oldNumber": 1,
                    "type": "delete",
                  },
                  {
                    "content": "+test1r",
                    "newNumber": 1,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                  {
                    "content": "+test2r",
                    "newNumber": 2,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                ],
                "newStartLine": 1,
                "oldStartLine": 1,
                "oldStartLine2": null,
              },
            ],
            "deletedLines": 1,
            "isCombined": false,
            "language": "js",
            "newName": "sample.js",
            "oldName": "sample.js",
          },
          {
            "addedLines": 2,
            "blocks": [
              {
                "header": "@@ -1 +1,2 @@",
                "lines": [
                  {
                    "content": "-test",
                    "newNumber": undefined,
                    "oldNumber": 1,
                    "type": "delete",
                  },
                  {
                    "content": "+test1r",
                    "newNumber": 1,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                  {
                    "content": "+test2r",
                    "newNumber": 2,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                ],
                "newStartLine": 1,
                "oldStartLine": 1,
                "oldStartLine2": null,
              },
            ],
            "deletedLines": 1,
            "isCombined": false,
            "language": "js",
            "newName": "sample.js",
            "oldName": "sample.js",
          },
        ]
      `);
    });

    it('should strip unified diff timestamps without timezone', () => {
      const diff =
        '--- file1.js\t2025-04-06 13:33:10\n' +
        '+++ file2.js\t2025-04-07 09:10:40\n' +
        '@@ -1 +1 @@\n' +
        '-a\n' +
        '+b\n';
      const [file] = parse(diff);
      expect(file.oldName).toBe('file1.js');
      expect(file.newName).toBe('file2.js');
      expect(file.language).toBe('js');
    });

    it('should strip unified diff timestamps with fractional seconds and without timezone', () => {
      const diff =
        '--- file1.ts\t2025-04-06 13:33:10.123456\n' +
        '+++ file2.ts\t2025-04-07 09:10:40.654321\n' +
        '@@ -1 +1 @@\n' +
        '-a\n' +
        '+b\n';
      const [file] = parse(diff);
      expect([file.oldName, file.newName, file.language]).toEqual(['file1.ts', 'file2.ts', 'ts']);
    });

    it('should strip unified diff timestamps without timezone when filenames contain spaces or quotes', () => {
      const diffs = [
        '--- my file.js\t2025-04-06 13:33:10\n' +
          '+++ my file.js\t2025-04-07 09:10:40\n' +
          '@@ -1 +1 @@\n' +
          '-a\n' +
          '+b\n',
        '--- "quoted file.js"\t2025-04-06 13:33:10\n' +
          '+++ "quoted file.js"\t2025-04-07 09:10:40\n' +
          '@@ -1 +1 @@\n' +
          '-a\n' +
          '+b\n',
      ].join('\n');
      const [spaceFile, quotedFile] = parse(diffs);
      expect([spaceFile.oldName, spaceFile.newName, spaceFile.language]).toEqual(['my file.js', 'my file.js', 'js']);
      expect([quotedFile.oldName, quotedFile.newName, quotedFile.language]).toEqual([
        'quoted file.js',
        'quoted file.js',
        'js',
      ]);
    });

    it('should preserve filenames containing a date and extension when no timestamp is present', () => {
      const diff =
        '--- backup 2025-04-06 13:33:10.log\n' +
        '+++ backup 2025-04-07 09:10:40.log\n' +
        '@@ -1 +1 @@\n' +
        '-a\n' +
        '+b\n';
      const [file] = parse(diff);
      expect([file.oldName, file.newName, file.language]).toEqual([
        'backup 2025-04-06 13:33:10.log',
        'backup 2025-04-07 09:10:40.log',
        'log',
      ]);
    });

    it('should preserve space-delimited date labels without timezone or tab', () => {
      const diff =
        '--- snapshot 2025-04-06 13:33:10\n' + '+++ snapshot 2025-04-07 09:10:40\n' + '@@ -1 +1 @@\n' + '-a\n' + '+b\n';
      const [file] = parse(diff);
      expect([file.oldName, file.newName, file.language]).toEqual([
        'snapshot 2025-04-06 13:33:10',
        'snapshot 2025-04-07 09:10:40',
        undefined,
      ]);
    });

    it('should strip tab-separated labels from other unified diff tools', () => {
      const headers = [
        // OpenBSD diff and ctime-style dates
        ['--- foo.js\tMon Apr  6 13:33:10 2025', '+++ foo.js\tTue Apr  7 09:10:40 2025'],
        // Mercurial
        ['--- a/foo.js\tThu Jan 01 00:00:00 1970 +0000', '+++ b/foo.js\tMon Apr 06 13:33:10 2025 +0200'],
        // Subversion
        ['--- foo.js\t(revision 123)', '+++ foo.js\t(working copy)'],
      ];
      const diff = headers
        .map(([oldHeader, newHeader]) => `${oldHeader}\n${newHeader}\n@@ -1 +1 @@\n-a\n+b\n`)
        .join('');
      expect(parse(diff).map(file => [file.oldName, file.newName, file.language])).toEqual([
        ['foo.js', 'foo.js', 'js'],
        ['foo.js', 'foo.js', 'js'],
        ['foo.js', 'foo.js', 'js'],
      ]);
    });

    it('should strip the timestamp after a GNU diff quoted filename containing a tab', () => {
      const diff =
        '--- "x\\ty.js"\t2026-12-06 10:47:45.862147518 +0000\n' +
        '+++ "z w.js"\t2026-12-06 10:47:45.862147518 +0000\n' +
        '@@ -1 +1 @@\n' +
        '-a\n' +
        '+b\n';
      const [file] = parse(diff);
      expect([file.oldName, file.newName, file.language]).toEqual(['x\ty.js', 'z w.js', 'js']);
    });

    it('should not take the language from a dot in a directory name', () => {
      const diffs = [
        'diff --git a/v1.2/Makefile b/v1.2/Makefile\n' +
          '--- a/v1.2/Makefile\n' +
          '+++ b/v1.2/Makefile\n' +
          '@@ -1 +1 @@\n' +
          '-a\n' +
          '+b\n',
        'diff --git a/my.dir/file.js b/my.dir/file.js\n' +
          '--- a/my.dir/file.js\n' +
          '+++ b/my.dir/file.js\n' +
          '@@ -1 +1 @@\n' +
          '-a\n' +
          '+b\n',
      ].join('');
      expect(parse(diffs).map(file => [file.newName, file.language])).toEqual([
        ['v1.2/Makefile', undefined],
        ['my.dir/file.js', 'js'],
      ]);
    });

    it('should not take the language from a dot in a Windows directory name', () => {
      const diff = '--- my.dir\\Makefile\n+++ my.dir\\Makefile\n@@ -1 +1 @@\n-a\n+b\n';
      expect(parse(diff).map(file => [file.newName, file.language])).toEqual([['my.dir\\Makefile', undefined]]);
    });

    it('should set the language of files without ---/+++ headers', () => {
      const diffs = [
        // A binary file has no hunk, so no ---/+++ lines name it.
        'diff --git a/img.png b/img.png\n' + 'Binary files a/img.png and b/img.png differ\n',
        // A pure rename or copy has no hunks either.
        'diff --git a/old.js b/new.ts\n' + 'similarity index 100%\n' + 'rename from old.js\n' + 'rename to new.ts\n',
        'diff --git a/a.js b/b.py\n' + 'similarity index 100%\n' + 'copy from a.js\n' + 'copy to b.py\n',
        // Neither does a mode-only change.
        'diff --git a/run.sh b/run.sh\n' + 'old mode 100644\n' + 'new mode 100755\n',
        // A deleted binary file keeps the extension of the old name.
        'diff --git a/gone.png b/gone.png\n' +
          'deleted file mode 100644\n' +
          'Binary files a/gone.png and /dev/null differ\n',
      ].join('');
      expect(parse(diffs).map(file => [file.oldName, file.newName, file.language])).toEqual([
        ['img.png', 'img.png', 'png'],
        ['old.js', 'new.ts', 'ts'],
        ['a.js', 'b.py', 'py'],
        ['run.sh', 'run.sh', 'sh'],
        ['gone.png', '/dev/null', 'png'],
      ]);
    });

    it('should parse unified non git diff', () => {
      const diff =
        '--- a/sample.js\n' + '+++ b/sample.js\n' + '@@ -1 +1,2 @@\n' + '-test\n' + '+test1r\n' + '+test2r\n';
      const result = parse(diff);
      expect(result).toMatchInlineSnapshot(`
        [
          {
            "addedLines": 2,
            "blocks": [
              {
                "header": "@@ -1 +1,2 @@",
                "lines": [
                  {
                    "content": "-test",
                    "newNumber": undefined,
                    "oldNumber": 1,
                    "type": "delete",
                  },
                  {
                    "content": "+test1r",
                    "newNumber": 1,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                  {
                    "content": "+test2r",
                    "newNumber": 2,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                ],
                "newStartLine": 1,
                "oldStartLine": 1,
                "oldStartLine2": null,
              },
            ],
            "deletedLines": 1,
            "isCombined": false,
            "language": "js",
            "newName": "sample.js",
            "oldName": "sample.js",
          },
        ]
      `);
    });

    it('should parse unified diff with multiple hunks and files', () => {
      const diff =
        '--- sample.js\n' +
        '+++ sample.js\n' +
        '@@ -1 +1,2 @@\n' +
        '-test\n' +
        '@@ -10 +20,2 @@\n' +
        '+test\n' +
        '--- sample1.js\n' +
        '+++ sample1.js\n' +
        '@@ -1 +1,2 @@\n' +
        '+test1';
      const result = parse(diff);
      expect(result).toMatchInlineSnapshot(`
        [
          {
            "addedLines": 1,
            "blocks": [
              {
                "header": "@@ -1 +1,2 @@",
                "lines": [
                  {
                    "content": "-test",
                    "newNumber": undefined,
                    "oldNumber": 1,
                    "type": "delete",
                  },
                ],
                "newStartLine": 1,
                "oldStartLine": 1,
                "oldStartLine2": null,
              },
              {
                "header": "@@ -10 +20,2 @@",
                "lines": [
                  {
                    "content": "+test",
                    "newNumber": 20,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                ],
                "newStartLine": 20,
                "oldStartLine": 10,
                "oldStartLine2": null,
              },
            ],
            "deletedLines": 1,
            "isCombined": false,
            "language": "js",
            "newName": "sample.js",
            "oldName": "sample.js",
          },
          {
            "addedLines": 1,
            "blocks": [
              {
                "header": "@@ -1 +1,2 @@",
                "lines": [
                  {
                    "content": "+test1",
                    "newNumber": 1,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                ],
                "newStartLine": 1,
                "oldStartLine": 1,
                "oldStartLine2": null,
              },
            ],
            "deletedLines": 0,
            "isCombined": false,
            "language": "js",
            "newName": "sample1.js",
            "oldName": "sample1.js",
          },
        ]
      `);
    });

    it('should parse diff with --- and +++ in the context lines', () => {
      const diff =
        '--- sample.js\n' +
        '+++ sample.js\n' +
        '@@ -1,8 +1,8 @@\n' +
        ' test\n' +
        ' \n' +
        '-- 1\n' +
        '--- 1\n' +
        '---- 1\n' +
        ' \n' +
        '++ 2\n' +
        '+++ 2\n' +
        '++++ 2';
      const result = parse(diff);
      expect(result).toMatchInlineSnapshot(`
        [
          {
            "addedLines": 3,
            "blocks": [
              {
                "header": "@@ -1,8 +1,8 @@",
                "lines": [
                  {
                    "content": " test",
                    "newNumber": 1,
                    "oldNumber": 1,
                    "type": "context",
                  },
                  {
                    "content": " ",
                    "newNumber": 2,
                    "oldNumber": 2,
                    "type": "context",
                  },
                  {
                    "content": "-- 1",
                    "newNumber": undefined,
                    "oldNumber": 3,
                    "type": "delete",
                  },
                  {
                    "content": "--- 1",
                    "newNumber": undefined,
                    "oldNumber": 4,
                    "type": "delete",
                  },
                  {
                    "content": "---- 1",
                    "newNumber": undefined,
                    "oldNumber": 5,
                    "type": "delete",
                  },
                  {
                    "content": " ",
                    "newNumber": 3,
                    "oldNumber": 6,
                    "type": "context",
                  },
                  {
                    "content": "++ 2",
                    "newNumber": 4,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                  {
                    "content": "+++ 2",
                    "newNumber": 5,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                  {
                    "content": "++++ 2",
                    "newNumber": 6,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                ],
                "newStartLine": 1,
                "oldStartLine": 1,
                "oldStartLine2": null,
              },
            ],
            "deletedLines": 3,
            "isCombined": false,
            "language": "js",
            "newName": "sample.js",
            "oldName": "sample.js",
          },
        ]
      `);
    });

    it('should parse diff without proper hunk headers', () => {
      const diff = '--- sample.js\n' + '+++ sample.js\n' + '@@ @@\n' + ' test';
      const result = parse(diff);
      expect(result).toMatchInlineSnapshot(`
        [
          {
            "addedLines": 0,
            "blocks": [
              {
                "header": "@@ @@",
                "lines": [
                  {
                    "content": " test",
                    "newNumber": 0,
                    "oldNumber": 0,
                    "type": "context",
                  },
                ],
                "newStartLine": 0,
                "oldStartLine": 0,
                "oldStartLine2": null,
              },
            ],
            "deletedLines": 0,
            "isCombined": false,
            "language": "js",
            "newName": "sample.js",
            "oldName": "sample.js",
          },
        ]
      `);
    });

    it('should parse binary file diff', () => {
      const diff =
        'diff --git a/last-changes-config.png b/last-changes-config.png\n' +
        'index 322248b..56fc1f2 100644\n' +
        '--- a/last-changes-config.png\n' +
        '+++ b/last-changes-config.png\n' +
        'Binary files differ';
      const result = parse(diff);
      expect(result).toMatchInlineSnapshot(`
        [
          {
            "addedLines": 0,
            "blocks": [
              {
                "header": "Binary files differ",
                "lines": [],
                "newStartLine": 0,
                "oldStartLine": 0,
                "oldStartLine2": null,
              },
            ],
            "checksumAfter": "56fc1f2",
            "checksumBefore": "322248b",
            "deletedLines": 0,
            "isCombined": false,
            "isGitDiff": true,
            "language": "png",
            "mode": "100644",
            "newName": "last-changes-config.png",
            "oldName": "last-changes-config.png",
          },
        ]
      `);
    });

    it('should parse diff with --find-renames', () => {
      const diff =
        'diff --git a/src/test-bar.js b/src/test-baz.js\n' +
        'similarity index 98%\n' +
        'rename from src/test-bar.js\n' +
        'rename to src/test-baz.js\n' +
        'index e01513b..f14a870 100644\n' +
        '--- a/src/test-bar.js\n' +
        '+++ b/src/test-baz.js\n' +
        '@@ -1,4 +1,32 @@\n' +
        ' function foo() {\n' +
        '-var bar = "Whoops!";\n' +
        '+var baz = "Whoops!";\n' +
        ' }\n' +
        ' ';
      const result = parse(diff);
      expect(result).toMatchInlineSnapshot(`
        [
          {
            "addedLines": 1,
            "blocks": [
              {
                "header": "@@ -1,4 +1,32 @@",
                "lines": [
                  {
                    "content": " function foo() {",
                    "newNumber": 1,
                    "oldNumber": 1,
                    "type": "context",
                  },
                  {
                    "content": "-var bar = "Whoops!";",
                    "newNumber": undefined,
                    "oldNumber": 2,
                    "type": "delete",
                  },
                  {
                    "content": "+var baz = "Whoops!";",
                    "newNumber": 2,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                  {
                    "content": " }",
                    "newNumber": 3,
                    "oldNumber": 3,
                    "type": "context",
                  },
                  {
                    "content": " ",
                    "newNumber": 4,
                    "oldNumber": 4,
                    "type": "context",
                  },
                ],
                "newStartLine": 1,
                "oldStartLine": 1,
                "oldStartLine2": null,
              },
            ],
            "checksumAfter": "f14a870",
            "checksumBefore": "e01513b",
            "deletedLines": 1,
            "isCombined": false,
            "isGitDiff": true,
            "isRename": true,
            "language": "js",
            "mode": "100644",
            "newName": "src/test-baz.js",
            "oldName": "src/test-bar.js",
            "unchangedPercentage": 98,
          },
        ]
      `);
    });

    it('should parse diff with prefix 2', () => {
      const diff =
        'diff --git "\tTest.scala" "\tScalaTest.scala"\n' +
        'similarity index 88%\n' +
        'rename from Test.scala\n' +
        'rename to ScalaTest.scala\n' +
        'index 7d1f9bf..8b13271 100644\n' +
        '--- "\tTest.scala"\n' +
        '+++ "\tScalaTest.scala"\n' +
        '@@ -1,6 +1,8 @@\n' +
        ' class Test {\n' +
        ' \n' +
        '   def method1 = ???\n' +
        '+\n' +
        '+  def method2 = ???\n' +
        ' \n' +
        '   def myMethod = ???\n' +
        ' \n' +
        '@@ -10,7 +12,6 @@ class Test {\n' +
        ' \n' +
        '   def + = ???\n' +
        ' \n' +
        '-  def |> = ???\n' +
        ' \n' +
        ' }\n' +
        ' \n' +
        'diff --git "\ttardis.png" "\ttardis.png"\n' +
        'new file mode 100644\n' +
        'index 0000000..d503a29\n' +
        'Binary files /dev/null and "\ttardis.png" differ\n' +
        'diff --git a/src/test-bar.js b/src/test-baz.js\n' +
        'similarity index 98%\n' +
        'rename from src/test-bar.js\n' +
        'rename to src/test-baz.js\n' +
        'index e01513b..f14a870 100644\n' +
        '--- a/src/test-bar.js\n' +
        '+++ b/src/test-baz.js\n' +
        '@@ -1,4 +1,32 @@\n' +
        ' function foo() {\n' +
        '-var bar = "Whoops!";\n' +
        '+var baz = "Whoops!";\n' +
        ' }\n' +
        ' ';
      const result = parse(diff);
      expect(result).toMatchInlineSnapshot(`
        [
          {
            "addedLines": 2,
            "blocks": [
              {
                "header": "@@ -1,6 +1,8 @@",
                "lines": [
                  {
                    "content": " class Test {",
                    "newNumber": 1,
                    "oldNumber": 1,
                    "type": "context",
                  },
                  {
                    "content": " ",
                    "newNumber": 2,
                    "oldNumber": 2,
                    "type": "context",
                  },
                  {
                    "content": "   def method1 = ???",
                    "newNumber": 3,
                    "oldNumber": 3,
                    "type": "context",
                  },
                  {
                    "content": "+",
                    "newNumber": 4,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                  {
                    "content": "+  def method2 = ???",
                    "newNumber": 5,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                  {
                    "content": " ",
                    "newNumber": 6,
                    "oldNumber": 4,
                    "type": "context",
                  },
                  {
                    "content": "   def myMethod = ???",
                    "newNumber": 7,
                    "oldNumber": 5,
                    "type": "context",
                  },
                  {
                    "content": " ",
                    "newNumber": 8,
                    "oldNumber": 6,
                    "type": "context",
                  },
                ],
                "newStartLine": 1,
                "oldStartLine": 1,
                "oldStartLine2": null,
              },
              {
                "header": "@@ -10,7 +12,6 @@ class Test {",
                "lines": [
                  {
                    "content": " ",
                    "newNumber": 12,
                    "oldNumber": 10,
                    "type": "context",
                  },
                  {
                    "content": "   def + = ???",
                    "newNumber": 13,
                    "oldNumber": 11,
                    "type": "context",
                  },
                  {
                    "content": " ",
                    "newNumber": 14,
                    "oldNumber": 12,
                    "type": "context",
                  },
                  {
                    "content": "-  def |> = ???",
                    "newNumber": undefined,
                    "oldNumber": 13,
                    "type": "delete",
                  },
                  {
                    "content": " ",
                    "newNumber": 15,
                    "oldNumber": 14,
                    "type": "context",
                  },
                  {
                    "content": " }",
                    "newNumber": 16,
                    "oldNumber": 15,
                    "type": "context",
                  },
                  {
                    "content": " ",
                    "newNumber": 17,
                    "oldNumber": 16,
                    "type": "context",
                  },
                ],
                "newStartLine": 12,
                "oldStartLine": 10,
                "oldStartLine2": null,
              },
            ],
            "checksumAfter": "8b13271",
            "checksumBefore": "7d1f9bf",
            "deletedLines": 1,
            "isCombined": false,
            "isGitDiff": true,
            "isRename": true,
            "language": "scala",
            "mode": "100644",
            "newName": "	ScalaTest.scala",
            "oldName": "	Test.scala",
            "unchangedPercentage": 88,
          },
          {
            "addedLines": 0,
            "blocks": [
              {
                "header": "Binary file",
                "lines": [],
                "newStartLine": 0,
                "oldStartLine": 0,
                "oldStartLine2": null,
              },
            ],
            "checksumAfter": "d503a29",
            "checksumBefore": "0000000",
            "deletedLines": 0,
            "isBinary": true,
            "isCombined": false,
            "isGitDiff": true,
            "isNew": true,
            "language": "png",
            "newFileMode": "100644",
            "newName": "	tardis.png",
            "oldName": "/dev/null",
          },
          {
            "addedLines": 1,
            "blocks": [
              {
                "header": "@@ -1,4 +1,32 @@",
                "lines": [
                  {
                    "content": " function foo() {",
                    "newNumber": 1,
                    "oldNumber": 1,
                    "type": "context",
                  },
                  {
                    "content": "-var bar = "Whoops!";",
                    "newNumber": undefined,
                    "oldNumber": 2,
                    "type": "delete",
                  },
                  {
                    "content": "+var baz = "Whoops!";",
                    "newNumber": 2,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                  {
                    "content": " }",
                    "newNumber": 3,
                    "oldNumber": 3,
                    "type": "context",
                  },
                  {
                    "content": " ",
                    "newNumber": 4,
                    "oldNumber": 4,
                    "type": "context",
                  },
                ],
                "newStartLine": 1,
                "oldStartLine": 1,
                "oldStartLine2": null,
              },
            ],
            "checksumAfter": "f14a870",
            "checksumBefore": "e01513b",
            "deletedLines": 1,
            "isCombined": false,
            "isGitDiff": true,
            "isRename": true,
            "language": "js",
            "mode": "100644",
            "newName": "src/test-baz.js",
            "oldName": "src/test-bar.js",
            "unchangedPercentage": 98,
          },
        ]
      `);
    });

    it('should parse binary with content', () => {
      const diff =
        'diff --git a/favicon.png b/favicon.png\n' +
        'deleted file mode 100644\n' +
        'index 2a9d516a5647205d7be510dd0dff93a3663eff6f..0000000000000000000000000000000000000000\n' +
        'GIT binary patch\n' +
        'literal 0\n' +
        'HcmV?d00001\n' +
        '\n' +
        'literal 471\n' +
        'zcmeAS@N?(olHy`uVBq!ia0vp^0wB!61|;P_|4#%`EX7WqAsj$Z!;#Vf<Z~8yL>4nJ\n' +
        'za0`Jj<E6WGe}IBwC9V-A&PAz-C7Jno3L%-fsSJk3`UaNzMkcGzh!g=;$beJ?=ckpF\n' +
        'zCl;kLIHu$$r7E~(7NwTw7iAYKI0u`(*t4mJfq_xq)5S5wqIc=!hrWj$cv|<b{x!c(\n' +
        'z;3r#y;31Y&=1q>qPVOAS4ANVKzqmCp=Cty@U^(7zk!jHsvT~YI{F^=Ex6g|gox78w\n' +
        'z+Sn2Du3GS9U7qU`1*NYYlJi3u-!<?H-eky}wyIIL;8VU@wCDrb0``&v(jQ*DWSR4K\n' +
        'zPq(3;isEyho{emNa=%%!jDPE`l3u;5d=q=<+v8kO-=C`*G#t-*AiE-D>-_B#8k9H0\n' +
        'zGl{FnZs<2$wz5^=Q2h-1XI^s{LQL1#T4epqNPC%Orl(tD_@!*EY++~^Lt2<2&!&%=\n' +
        'z`m>(TYj6uS7jDdt=eH>iOyQg(QMR<-Fw8)Dk^ZG)XQTuzEgl{`GpS?Cfq9818R9~=\n' +
        'z{&h9@9n8F^?|qusoPy{k#%tVHzu7H$t26CR`BJZk*Ixf&u36WuS=?6m2^ho-p00i_\n' +
        'I>zopr0Nz-&lmGw#\n' +
        'diff --git a/src/test-bar.js b/src/test-baz.js\n' +
        'similarity index 98%\n' +
        'rename from src/test-bar.js\n' +
        'rename to src/test-baz.js\n' +
        'index e01513b..f14a870 100644\n' +
        '--- a/src/test-bar.js\n' +
        '+++ b/src/test-baz.js\n' +
        '@@ -1,4 +1,32 @@\n' +
        ' function foo() {\n' +
        '-var bar = "Whoops!";\n' +
        '+var baz = "Whoops!";\n' +
        ' }\n' +
        ' ';
      const result = parse(diff);
      expect(result).toMatchInlineSnapshot(`
        [
          {
            "addedLines": 0,
            "blocks": [
              {
                "header": "GIT binary patch",
                "lines": [],
                "newStartLine": 0,
                "oldStartLine": 0,
                "oldStartLine2": null,
              },
            ],
            "checksumAfter": "0000000000000000000000000000000000000000",
            "checksumBefore": "2a9d516a5647205d7be510dd0dff93a3663eff6f",
            "deletedFileMode": "100644",
            "deletedLines": 0,
            "isBinary": true,
            "isCombined": false,
            "isDeleted": true,
            "isGitDiff": true,
            "language": "png",
            "newName": "favicon.png",
            "oldName": "favicon.png",
          },
          {
            "addedLines": 1,
            "blocks": [
              {
                "header": "@@ -1,4 +1,32 @@",
                "lines": [
                  {
                    "content": " function foo() {",
                    "newNumber": 1,
                    "oldNumber": 1,
                    "type": "context",
                  },
                  {
                    "content": "-var bar = "Whoops!";",
                    "newNumber": undefined,
                    "oldNumber": 2,
                    "type": "delete",
                  },
                  {
                    "content": "+var baz = "Whoops!";",
                    "newNumber": 2,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                  {
                    "content": " }",
                    "newNumber": 3,
                    "oldNumber": 3,
                    "type": "context",
                  },
                  {
                    "content": " ",
                    "newNumber": 4,
                    "oldNumber": 4,
                    "type": "context",
                  },
                ],
                "newStartLine": 1,
                "oldStartLine": 1,
                "oldStartLine2": null,
              },
            ],
            "checksumAfter": "f14a870",
            "checksumBefore": "e01513b",
            "deletedLines": 1,
            "isCombined": false,
            "isGitDiff": true,
            "isRename": true,
            "language": "js",
            "mode": "100644",
            "newName": "src/test-baz.js",
            "oldName": "src/test-bar.js",
            "unchangedPercentage": 98,
          },
        ]
      `);
    });

    it('should work when `diffMaxChanges` is set and excedeed', () => {
      const diff =
        'diff --git a/src/core/init.js b/src/core/init.js\n' +
        'index e49196a..50f310c 100644\n' +
        '--- a/src/core/init.js\n' +
        '+++ b/src/core/init.js\n' +
        '@@ -101,7 +101,7 @@ var rootjQuery,\n' +
        '     // HANDLE: $(function)\n' +
        '     // Shortcut for document ready\n' +
        '     } else if ( jQuery.isFunction( selector ) ) {\n' +
        '-      return typeof rootjQuery.ready !== "undefined" ?\n' +
        '+      return rootjQuery.ready !== undefined ?\n' +
        '         rootjQuery.ready( selector ) :\n' +
        '         // Execute immediately if ready is not present\n' +
        '         selector( jQuery );\n' +
        'diff --git a/src/event.js b/src/event.js\n' +
        'index 7336f4d..6183f70 100644\n' +
        '--- a/src/event.js\n' +
        '+++ b/src/event.js\n' +
        '@@ -1,6 +1,5 @@\n' +
        ' define([\n' +
        '   "./core",\n' +
        '-  "./var/strundefined",\n' +
        '   "./var/rnotwhite",\n' +
        '   "./var/hasOwn",\n' +
        '   "./var/slice",\n';
      const result = parse(diff, { diffMaxChanges: 1 });
      expect(result).toMatchInlineSnapshot(`
        [
          {
            "addedLines": 0,
            "blocks": [
              {
                "header": "Diff too big to be displayed",
                "lines": [],
                "newStartLine": 0,
                "oldStartLine": 0,
                "oldStartLine2": null,
              },
            ],
            "checksumAfter": "50f310c",
            "checksumBefore": "e49196a",
            "deletedLines": 0,
            "isCombined": false,
            "isGitDiff": true,
            "isTooBig": true,
            "language": "js",
            "mode": "100644",
            "newName": "src/core/init.js",
            "oldName": "src/core/init.js",
          },
          {
            "addedLines": 0,
            "blocks": [
              {
                "header": "@@ -1,6 +1,5 @@",
                "lines": [
                  {
                    "content": " define([",
                    "newNumber": 1,
                    "oldNumber": 1,
                    "type": "context",
                  },
                  {
                    "content": "   "./core",",
                    "newNumber": 2,
                    "oldNumber": 2,
                    "type": "context",
                  },
                  {
                    "content": "-  "./var/strundefined",",
                    "newNumber": undefined,
                    "oldNumber": 3,
                    "type": "delete",
                  },
                  {
                    "content": "   "./var/rnotwhite",",
                    "newNumber": 3,
                    "oldNumber": 4,
                    "type": "context",
                  },
                  {
                    "content": "   "./var/hasOwn",",
                    "newNumber": 4,
                    "oldNumber": 5,
                    "type": "context",
                  },
                  {
                    "content": "   "./var/slice",",
                    "newNumber": 5,
                    "oldNumber": 6,
                    "type": "context",
                  },
                ],
                "newStartLine": 1,
                "oldStartLine": 1,
                "oldStartLine2": null,
              },
            ],
            "checksumAfter": "6183f70",
            "checksumBefore": "7336f4d",
            "deletedLines": 1,
            "isCombined": false,
            "isGitDiff": true,
            "language": "js",
            "mode": "100644",
            "newName": "src/event.js",
            "oldName": "src/event.js",
          },
        ]
      `);
    });

    it('should work when `diffMaxChanges` is set and excedeed, and `diffTooBigMessage` is set', () => {
      const diff =
        'diff --git a/src/core/init.js b/src/core/init.js\n' +
        'index e49196a..50f310c 100644\n' +
        '--- a/src/core/init.js\n' +
        '+++ b/src/core/init.js\n' +
        '@@ -101,7 +101,7 @@ var rootjQuery,\n' +
        '     // HANDLE: $(function)\n' +
        '     // Shortcut for document ready\n' +
        '     } else if ( jQuery.isFunction( selector ) ) {\n' +
        '-      return typeof rootjQuery.ready !== "undefined" ?\n' +
        '+      return rootjQuery.ready !== undefined ?\n' +
        '         rootjQuery.ready( selector ) :\n' +
        '         // Execute immediately if ready is not present\n' +
        '         selector( jQuery );\n' +
        'diff --git a/src/event.js b/src/event.js\n' +
        'index 7336f4d..6183f70 100644\n' +
        '--- a/src/event.js\n' +
        '+++ b/src/event.js\n' +
        '@@ -1,6 +1,5 @@\n' +
        ' define([\n' +
        '   "./core",\n' +
        '-  "./var/strundefined",\n' +
        '   "./var/rnotwhite",\n' +
        '   "./var/hasOwn",\n' +
        '   "./var/slice",\n';
      const result = parse(diff, { diffMaxChanges: 1, diffTooBigMessage: (i: number) => `Custom ${i}` });
      expect(result).toMatchInlineSnapshot(`
        [
          {
            "addedLines": 0,
            "blocks": [
              {
                "header": "Custom 0",
                "lines": [],
                "newStartLine": 0,
                "oldStartLine": 0,
                "oldStartLine2": null,
              },
            ],
            "checksumAfter": "50f310c",
            "checksumBefore": "e49196a",
            "deletedLines": 0,
            "isCombined": false,
            "isGitDiff": true,
            "isTooBig": true,
            "language": "js",
            "mode": "100644",
            "newName": "src/core/init.js",
            "oldName": "src/core/init.js",
          },
          {
            "addedLines": 0,
            "blocks": [
              {
                "header": "@@ -1,6 +1,5 @@",
                "lines": [
                  {
                    "content": " define([",
                    "newNumber": 1,
                    "oldNumber": 1,
                    "type": "context",
                  },
                  {
                    "content": "   "./core",",
                    "newNumber": 2,
                    "oldNumber": 2,
                    "type": "context",
                  },
                  {
                    "content": "-  "./var/strundefined",",
                    "newNumber": undefined,
                    "oldNumber": 3,
                    "type": "delete",
                  },
                  {
                    "content": "   "./var/rnotwhite",",
                    "newNumber": 3,
                    "oldNumber": 4,
                    "type": "context",
                  },
                  {
                    "content": "   "./var/hasOwn",",
                    "newNumber": 4,
                    "oldNumber": 5,
                    "type": "context",
                  },
                  {
                    "content": "   "./var/slice",",
                    "newNumber": 5,
                    "oldNumber": 6,
                    "type": "context",
                  },
                ],
                "newStartLine": 1,
                "oldStartLine": 1,
                "oldStartLine2": null,
              },
            ],
            "checksumAfter": "6183f70",
            "checksumBefore": "7336f4d",
            "deletedLines": 1,
            "isCombined": false,
            "isGitDiff": true,
            "language": "js",
            "mode": "100644",
            "newName": "src/event.js",
            "oldName": "src/event.js",
          },
        ]
      `);
    });

    describe('when the last line of a file goes over `diffMaxChanges`', () => {
      const added = (path: string, lines: string[]): string =>
        [`diff --git a/${path} b/${path}`, `--- a/${path}`, `+++ b/${path}`, `@@ -0,0 +1,${lines.length} @@`]
          .concat(lines)
          .join('\n') + '\n';
      const small = added('small', ['+a', '+b']);
      const big = added('big', ['+a', '+b', '+c']);

      it.each([
        ['nothing', ''],
        ['a context line', ' d\n'],
        ['an end of file marker', '\\ No newline at end of file\n'],
        ['another file', small],
        ['another commit', '\ncommit 4cfe79c82f7275baf5d81b4eb1be84defa50f0bc\n\n    main work\n'],
      ])('should mark the file as too big when %s comes after it', (_, rest) => {
        const files = parse(small + big + rest, {
          diffMaxChanges: 2,
          diffTooBigMessage: (fileIndex, file) => `Too big: ${fileIndex} ${file.newName}`,
        });

        expect(files[0]).toEqual(parse(small)[0]);
        expect(files[1]).toEqual({
          oldName: 'big',
          newName: 'big',
          language: undefined,
          isGitDiff: true,
          isCombined: false,
          isTooBig: true,
          addedLines: 0,
          deletedLines: 0,
          blocks: [{ header: 'Too big: 1 big', lines: [], oldStartLine: 0, oldStartLine2: null, newStartLine: 0 }],
        });
        expect(files.slice(2)).toEqual(rest === small ? parse(small) : []);
      });

      it('should keep a file with exactly the maximum number of changes', () => {
        expect(parse(small, { diffMaxChanges: 2 })).toEqual(parse(small));
      });
    });

    describe('lines that are longer than `diffMaxLineLength`', () => {
      const tooBig = (diff: string): (boolean | undefined)[] =>
        parse(diff, { diffMaxLineLength: 30 }).map(file => file.isTooBig);
      const long = 'x'.repeat(40);

      it.each([
        ['a file that only changed its mode', 'diff --git a/f b/f\nold mode 100644\nnew mode 100755\n'],
        ['a new empty file', 'diff --git a/f b/f\nnew file mode 100644\nindex 0000000..e69de29\n'],
        ['a renamed file', 'diff --git a/f b/g\nsimilarity index 100%\nrename from f\nrename to g\n'],
      ])('should not count the text after %s', (_, file) => {
        // `git log -p`: the message of the next commit comes after the file.
        const text = `\ncommit 4cfe79c\n\n    ${long}\n`;
        expect(parse(file + text, { diffMaxLineLength: 30 })).toEqual(parse(file));
      });

      it('should not count the header of a file with a long name', () => {
        const names = `--- a/${long}\n+++ b/${long}\n`;
        expect(tooBig(`diff --git a/${long} b/${long}\n${names}@@ -1 +1 @@\n-a\n+b\n`)).toEqual([undefined]);
        expect(tooBig(`${names}@@ -1 +1 @@\n-a\n+b\n`)).toEqual([undefined]);
      });

      it.each([
        ['a changed line', `@@ -1 +1 @@\n-a\n+${long}\n`],
        ['a context line', `@@ -1,2 +1,2 @@\n ${long}\n-a\n+b\n`],
        ['the header of the first hunk', `@@ -1 +1 @@ ${long}\n-a\n+b\n`],
        ['the header of a later hunk', `@@ -1 +1 @@\n-a\n+b\n@@ -9 +9 @@ ${long}\n-a\n+b\n`],
      ])('should count %s', (_, hunks) => {
        expect(tooBig(`diff --git a/f b/f\n--- a/f\n+++ b/f\n${hunks}`)).toEqual([true]);
        expect(tooBig(`--- a/f\n+++ b/f\n${hunks}`)).toEqual([true]);
      });
    });

    describe('a file without hunks after a unified file that is too big', () => {
      // `svn diff`: only the properties of the second file changed.
      const header = (path: string): string => `--- ${path}\t(revision 1)\n+++ ${path}\t(working copy)\n`;
      const svnFile = (path: string): string => `Index: ${path}\n${'='.repeat(67)}\n${header(path)}`;
      const propertyChange = '\nProperty changes on: b\n___\nAdded: svn:eol-style\n';
      const summary = (diff: string): unknown[] =>
        parse(diff, { diffMaxChanges: 1 }).map(file => [file.newName, file.isTooBig, file.blocks.length]);

      it.each([
        ['at the last line', '@@ -1 +1,3 @@\n x\n+1\n+2\n'],
        ['before the last line', '@@ -1,2 +1,4 @@\n+1\n+2\n x\n y\n'],
        ['before the last hunk', '@@ -1 +1,3 @@\n x\n+1\n+2\n@@ -5,2 +7,2 @@\n x\n-1\n+2\n'],
      ])('should be parsed when the first file is too big %s', (_, hunks) => {
        expect(summary(svnFile('a') + hunks + svnFile('b') + propertyChange)).toEqual([
          ['a', true, 1],
          ['b', undefined, 0],
        ]);
      });

      it.each([
        ['the same hunk', '@@ -1,3 +1,4 @@\n+1\n+2\n x\n--- c\n+++ d\n y\n'],
        ['a later hunk', '@@ -1 +1,3 @@\n+1\n+2\n x\n@@ -5,2 +7,2 @@\n--- c\n+++ d\n x\n'],
      ])('should not be read from changed lines that look like a file header in %s', (_, hunks) => {
        expect(summary(svnFile('a') + hunks)).toEqual([['a', true, 1]]);
      });
    });

    it('should work when `diffMaxLineLength` is set and excedeed', () => {
      const diff =
        'diff --git a/src/core/init.js b/src/core/init.js\n' +
        'index e49196a..50f310c 100644\n' +
        '--- a/src/core/init.js\n' +
        '+++ b/src/core/init.js\n' +
        '@@ -101,7 +101,7 @@ var rootjQuery,\n' +
        '     // HANDLE: $(function)\n' +
        '     // Shortcut for document ready\n' +
        '     } else if ( jQuery.isFunction( selector ) ) {\n' +
        '-      return typeof rootjQuery.ready !== "undefined" ?\n' +
        '+      return rootjQuery.ready !== undefined ?\n' +
        '         rootjQuery.ready( selector ) :\n' +
        '         // Execute immediately if ready is not present\n' +
        '         selector( jQuery );\n' +
        'diff --git a/src/event.js b/src/event.js\n' +
        'index 7336f4d..6183f70 100644\n' +
        '--- a/src/event.js\n' +
        '+++ b/src/event.js\n' +
        '@@ -1,6 +1,5 @@\n' +
        ' define([\n' +
        '   "./core",\n' +
        '-  "./var/strundefined",\n' +
        '   "./var/rnotwhite",\n' +
        '   "./var/hasOwn",\n' +
        '   "./var/slice",\n';
      const result = parse(diff, { diffMaxLineLength: 50 });
      expect(result).toMatchInlineSnapshot(`
        [
          {
            "addedLines": 0,
            "blocks": [
              {
                "header": "Diff too big to be displayed",
                "lines": [],
                "newStartLine": 0,
                "oldStartLine": 0,
                "oldStartLine2": null,
              },
            ],
            "checksumAfter": "50f310c",
            "checksumBefore": "e49196a",
            "deletedLines": 0,
            "isCombined": false,
            "isGitDiff": true,
            "isTooBig": true,
            "language": "js",
            "mode": "100644",
            "newName": "src/core/init.js",
            "oldName": "src/core/init.js",
          },
          {
            "addedLines": 0,
            "blocks": [
              {
                "header": "@@ -1,6 +1,5 @@",
                "lines": [
                  {
                    "content": " define([",
                    "newNumber": 1,
                    "oldNumber": 1,
                    "type": "context",
                  },
                  {
                    "content": "   "./core",",
                    "newNumber": 2,
                    "oldNumber": 2,
                    "type": "context",
                  },
                  {
                    "content": "-  "./var/strundefined",",
                    "newNumber": undefined,
                    "oldNumber": 3,
                    "type": "delete",
                  },
                  {
                    "content": "   "./var/rnotwhite",",
                    "newNumber": 3,
                    "oldNumber": 4,
                    "type": "context",
                  },
                  {
                    "content": "   "./var/hasOwn",",
                    "newNumber": 4,
                    "oldNumber": 5,
                    "type": "context",
                  },
                  {
                    "content": "   "./var/slice",",
                    "newNumber": 5,
                    "oldNumber": 6,
                    "type": "context",
                  },
                ],
                "newStartLine": 1,
                "oldStartLine": 1,
                "oldStartLine2": null,
              },
            ],
            "checksumAfter": "6183f70",
            "checksumBefore": "7336f4d",
            "deletedLines": 1,
            "isCombined": false,
            "isGitDiff": true,
            "language": "js",
            "mode": "100644",
            "newName": "src/event.js",
            "oldName": "src/event.js",
          },
        ]
      `);
    });

    it('should work when `diffMaxLineLength` is set and excedeed, and `diffTooBigMessage` is set', () => {
      const diff =
        'diff --git a/src/core/init.js b/src/core/init.js\n' +
        'index e49196a..50f310c 100644\n' +
        '--- a/src/core/init.js\n' +
        '+++ b/src/core/init.js\n' +
        '@@ -101,7 +101,7 @@ var rootjQuery,\n' +
        '     // HANDLE: $(function)\n' +
        '     // Shortcut for document ready\n' +
        '     } else if ( jQuery.isFunction( selector ) ) {\n' +
        '-      return typeof rootjQuery.ready !== "undefined" ?\n' +
        '+      return rootjQuery.ready !== undefined ?\n' +
        '         rootjQuery.ready( selector ) :\n' +
        '         // Execute immediately if ready is not present\n' +
        '         selector( jQuery );\n' +
        'diff --git a/src/event.js b/src/event.js\n' +
        'index 7336f4d..6183f70 100644\n' +
        '--- a/src/event.js\n' +
        '+++ b/src/event.js\n' +
        '@@ -1,6 +1,5 @@\n' +
        ' define([\n' +
        '   "./core",\n' +
        '-  "./var/strundefined",\n' +
        '   "./var/rnotwhite",\n' +
        '   "./var/hasOwn",\n' +
        '   "./var/slice",\n';
      const result = parse(diff, { diffMaxLineLength: 50, diffTooBigMessage: (i: number) => `Custom ${i}` });
      expect(result).toMatchInlineSnapshot(`
        [
          {
            "addedLines": 0,
            "blocks": [
              {
                "header": "Custom 0",
                "lines": [],
                "newStartLine": 0,
                "oldStartLine": 0,
                "oldStartLine2": null,
              },
            ],
            "checksumAfter": "50f310c",
            "checksumBefore": "e49196a",
            "deletedLines": 0,
            "isCombined": false,
            "isGitDiff": true,
            "isTooBig": true,
            "language": "js",
            "mode": "100644",
            "newName": "src/core/init.js",
            "oldName": "src/core/init.js",
          },
          {
            "addedLines": 0,
            "blocks": [
              {
                "header": "@@ -1,6 +1,5 @@",
                "lines": [
                  {
                    "content": " define([",
                    "newNumber": 1,
                    "oldNumber": 1,
                    "type": "context",
                  },
                  {
                    "content": "   "./core",",
                    "newNumber": 2,
                    "oldNumber": 2,
                    "type": "context",
                  },
                  {
                    "content": "-  "./var/strundefined",",
                    "newNumber": undefined,
                    "oldNumber": 3,
                    "type": "delete",
                  },
                  {
                    "content": "   "./var/rnotwhite",",
                    "newNumber": 3,
                    "oldNumber": 4,
                    "type": "context",
                  },
                  {
                    "content": "   "./var/hasOwn",",
                    "newNumber": 4,
                    "oldNumber": 5,
                    "type": "context",
                  },
                  {
                    "content": "   "./var/slice",",
                    "newNumber": 5,
                    "oldNumber": 6,
                    "type": "context",
                  },
                ],
                "newStartLine": 1,
                "oldStartLine": 1,
                "oldStartLine2": null,
              },
            ],
            "checksumAfter": "6183f70",
            "checksumBefore": "7336f4d",
            "deletedLines": 1,
            "isCombined": false,
            "isGitDiff": true,
            "language": "js",
            "mode": "100644",
            "newName": "src/event.js",
            "oldName": "src/event.js",
          },
        ]
      `);
    });

    it('should parse unix diff with binary file', () => {
      const diff =
        'diff -ur a/htest.html b/htest.html\n' +
        '--- a/htest.html        2023-01-10 09:43:04.284427636 +0800\n' +
        '+++ b/htest.html        2023-01-10 09:43:10.308388990 +0800\n' +
        '@@ -1 +1 @@\n' +
        '-<a>test</a>\n' +
        '+<a>new test</a>\n' +
        'Binary files a/image.gif and b/image.gif differ\n' +
        'diff -ur a/test.json b/test.json\n' +
        '--- a/test.json 2023-01-10 09:43:07.832404870 +0800\n' +
        '+++ b/test.json 2023-01-10 09:43:12.708373605 +0800\n' +
        '@@ -1 +1 @@\n' +
        '-{"list": [1, 2]}\n' +
        '+{"list": [1, 2, 3]}';

      const result = parse(diff);
      expect(result).toMatchInlineSnapshot(`
        [
          {
            "addedLines": 1,
            "blocks": [
              {
                "header": "@@ -1 +1 @@",
                "lines": [
                  {
                    "content": "-<a>test</a>",
                    "newNumber": undefined,
                    "oldNumber": 1,
                    "type": "delete",
                  },
                  {
                    "content": "+<a>new test</a>",
                    "newNumber": 1,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                ],
                "newStartLine": 1,
                "oldStartLine": 1,
                "oldStartLine2": null,
              },
            ],
            "deletedLines": 1,
            "isCombined": false,
            "language": "html",
            "newName": "htest.html",
            "oldName": "htest.html",
          },
          {
            "addedLines": 0,
            "blocks": [
              {
                "header": "Binary file",
                "lines": [],
                "newStartLine": 0,
                "oldStartLine": 0,
                "oldStartLine2": null,
              },
            ],
            "deletedLines": 0,
            "isBinary": true,
            "isCombined": false,
            "language": "gif",
            "newName": "image.gif",
            "oldName": "image.gif",
          },
          {
            "addedLines": 1,
            "blocks": [
              {
                "header": "@@ -1 +1 @@",
                "lines": [
                  {
                    "content": "-{"list": [1, 2]}",
                    "newNumber": undefined,
                    "oldNumber": 1,
                    "type": "delete",
                  },
                  {
                    "content": "+{"list": [1, 2, 3]}",
                    "newNumber": 1,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                ],
                "newStartLine": 1,
                "oldStartLine": 1,
                "oldStartLine2": null,
              },
            ],
            "deletedLines": 1,
            "isCombined": false,
            "language": "json",
            "newName": "test.json",
            "oldName": "test.json",
          },
        ]
      `);
    });

    it('should parse unix diff binary files whose names have no a/ b/ prefix', () => {
      const diff =
        'Binary files old/image.gif and new/image.gif differ\n' +
        '--- old/test.json\t2023-01-10 09:43:07.832404870 +0800\n' +
        '+++ new/test.json\t2023-01-10 09:43:12.708373605 +0800\n' +
        '@@ -1 +1 @@\n' +
        '-{"list": [1, 2]}\n' +
        '+{"list": [1, 2, 3]}\n';
      const result = parse(diff);
      expect(result.map(file => [file.oldName, file.newName, file.isBinary])).toEqual([
        ['old/image.gif', 'new/image.gif', true],
        ['old/test.json', 'new/test.json', undefined],
      ]);
    });

    it('should keep " and " inside prefixed unix diff binary file names', () => {
      const result = parse('Binary files a/rock and roll.bin and b/rock and roll.bin differ\n');
      expect(result.map(file => [file.oldName, file.newName, file.isBinary])).toEqual([
        ['rock and roll.bin', 'rock and roll.bin', true],
      ]);
    });

    it('should split unprefixed unix diff binary file names where both sides share their path', () => {
      const diff =
        'Binary files old/rock and roll/x.bin and new/rock and roll/x.bin differ\n' +
        'Binary files rock and roll.png and logo.png differ\n';
      expect(parse(diff).map(file => [file.oldName, file.newName, file.isBinary])).toEqual([
        ['old/rock and roll/x.bin', 'new/rock and roll/x.bin', true],
        ['rock and roll.png', 'logo.png', true],
      ]);
    });

    it('should mark unix diff binary files with a binary block', () => {
      const [file] = parse('Binary files logo.png and logo-new.png differ\n');
      expect(file.blocks.map(block => [block.header, block.lines.length])).toEqual([['Binary file', 0]]);
    });

    it('should keep "\\ No newline at end of file" text inside content lines', () => {
      const diff =
        'diff --git a/fix.patch b/fix.patch\n' +
        'index 0000001..0ddf2ba 100644\n' +
        '--- a/fix.patch\n' +
        '+++ b/fix.patch\n' +
        '@@ -1,4 +1,4 @@\n' +
        ' @@ -1 +1 @@\n' +
        '-+old\n' +
        '-\\ No newline at end of file\n' +
        '++new\n' +
        '+\\ No newline at end of file\n' +
        ' \\ No newline at end of file\n' +
        '\\ No newline at end of file\n';

      const result = parse(diff);
      expect(result).toMatchInlineSnapshot(`
        [
          {
            "addedLines": 2,
            "blocks": [
              {
                "header": "@@ -1,4 +1,4 @@",
                "lines": [
                  {
                    "content": " @@ -1 +1 @@",
                    "newNumber": 1,
                    "oldNumber": 1,
                    "type": "context",
                  },
                  {
                    "content": "-+old",
                    "newNumber": undefined,
                    "oldNumber": 2,
                    "type": "delete",
                  },
                  {
                    "content": "-\\ No newline at end of file",
                    "newNumber": undefined,
                    "oldNumber": 3,
                    "type": "delete",
                  },
                  {
                    "content": "++new",
                    "newNumber": 2,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                  {
                    "content": "+\\ No newline at end of file",
                    "newNumber": 3,
                    "oldNumber": undefined,
                    "type": "insert",
                  },
                  {
                    "content": " \\ No newline at end of file",
                    "newNumber": 4,
                    "noNewline": "\\ No newline at end of file",
                    "oldNumber": 4,
                    "type": "context",
                  },
                ],
                "newStartLine": 1,
                "oldStartLine": 1,
                "oldStartLine2": null,
              },
            ],
            "checksumAfter": "0ddf2ba",
            "checksumBefore": "0000001",
            "deletedLines": 2,
            "isCombined": false,
            "isGitDiff": true,
            "language": "patch",
            "mode": "100644",
            "newName": "fix.patch",
            "oldName": "fix.patch",
          },
        ]
      `);
    });

    describe('blank context lines without a leading space', () => {
      // git diff with diff.suppressBlankEmpty, two files
      const gitDiff = (blank: string): string =>
        [
          'diff --git a/f.txt b/f.txt',
          'index 7ee8c4f..5f4e5dc 100644',
          '--- a/f.txt',
          '+++ b/f.txt',
          '@@ -1,5 +1,5 @@',
          ' a',
          blank,
          '-b',
          '+B',
          blank,
          ' c',
          '@@ -20,3 +20,2 @@ x',
          ' d',
          blank,
          '-e',
          'diff --git a/g.txt b/g.txt',
          'index 7ee8c4f..5f4e5dc 100644',
          '--- a/g.txt',
          '+++ b/g.txt',
          '@@ -1 +1 @@',
          '-g',
          '+G',
          '',
        ].join('\n');

      it('should keep them and their line numbers', () => {
        const [file] = parse(gitDiff(''));
        expect(file.blocks[0].lines.map(l => [l.content, l.oldNumber, l.newNumber])).toEqual([
          [' a', 1, 1],
          [' ', 2, 2],
          ['-b', 3, undefined],
          ['+B', undefined, 3],
          [' ', 4, 4],
          [' c', 5, 5],
        ]);
      });

      it('should parse the same as with the leading space', () => {
        expect(parse(gitDiff(''))).toEqual(parse(gitDiff(' ')));
        expect(parse(gitDiff('').replace(/\n/g, '\r\n'))).toEqual(parse(gitDiff(' ')));
      });

      it('should keep them in a combined diff', () => {
        const combinedDiff = (blank: string): string =>
          [
            'diff --cc f.txt',
            'index 1acfac8,3e049a2..0000000',
            '--- a/f.txt',
            '+++ b/f.txt',
            '@@@ -1,5 -1,5 +1,6 @@@',
            '  a',
            blank,
            ' +B2',
            '+ B1',
            blank,
            '  c',
            '',
          ].join('\n');
        expect(parse(combinedDiff(''))).toEqual(parse(combinedDiff('  ')));
        expect(parse(combinedDiff(''))[0].blocks[0].lines).toHaveLength(6);
      });

      it('should not count the end of the diff as an empty line when the hunk header has a wrong count', () => {
        const [file] = parse('--- a\n+++ b\n@@ -1,3 +1,3 @@\n a\n-x\n+y\n');
        expect(file.blocks[0].lines.map(l => l.content)).toEqual([' a', '-x', '+y']);
      });

      // The hunk is 2 lines long on each side, but its header says 9.
      const wrongCounts = '@@ -1,9 +1,9 @@\n a\n-x\n+y\n';

      it.each([
        [
          'a git file',
          'diff --git a/a b/a\n--- a/a\n+++ b/a\n',
          '\n\ndiff --git a/b b/b\n--- a/b\n+++ b/b\n@@ -1 +1 @@\n-c\n+d\n',
        ],
        ['a unified file', '--- a\n+++ a\n', '\n\n--- b\n+++ b\n@@ -1 +1 @@\n-c\n+d\n'],
        ['a hunk', '--- a\n+++ a\n', '\n\n@@ -20 +20 @@\n-c\n+d\n'],
        ['the end of the diff', '--- a\n+++ a\n', '\n\n\n'],
      ])('should not add empty lines before %s when the hunk header counts too many lines', (_, header, rest) => {
        const [file] = parse(header + wrongCounts + rest);
        expect(file.blocks[0].lines.map(l => l.content)).toEqual([' a', '-x', '+y']);
      });

      it('should keep empty lines between hunk lines when the hunk header counts too many lines', () => {
        const [file] = parse('--- a\n+++ a\n' + wrongCounts + '\n\n-- c\n\n d\n');
        expect(file.blocks[0].lines.map(l => l.content)).toEqual([' a', '-x', '+y', ' ', ' ', '-- c', ' ', ' d']);
      });

      it('should keep empty lines that end a hunk before another file', () => {
        const diff = '--- a\n+++ a\n@@ -1,4 +1,4 @@\n a\n-x\n+y\n\n\n--- b\n+++ b\n@@ -1 +1 @@\n-c\n+d\n';
        expect(parse(diff).map(f => f.blocks[0].lines.map(l => l.content))).toEqual([
          [' a', '-x', '+y', ' ', ' '],
          ['-c', '+d'],
        ]);
      });

      it('should not add empty lines when only one side of the hunk has lines left', () => {
        const contents = (hunk: string): string[] =>
          parse('--- a\n+++ a\n' + hunk)[0].blocks[0].lines.map(l => l.content);
        expect(contents('@@ -1,9 +1,3 @@\n a\n-x\n+y\n\n--- b\n+++ b\n@@ -1 +1 @@\n-c\n+d\n')).toEqual([
          ' a',
          '-x',
          '+y',
        ]);
        expect(contents('@@ -1 +1,4 @@\n-x\n+y\n\n d\n')).toEqual(['-x', '+y', ' d']);
      });

      it('should keep empty lines before deleted and added lines that look like a file header in a git diff', () => {
        const hunks = '@@ -1,9 +1,9 @@\n a\n\n--- x\n+++ y\n@@ -20 +20 @@\n-c\n+d\n';
        const [file] = parse('diff --git a/a b/a\n--- a/a\n+++ b/a\n' + hunks);
        expect(file.blocks[0].lines.map(l => l.content)).toEqual([' a', ' ', '--- x', '+++ y']);
      });

      it('should keep a carriage return that is content', () => {
        const [file] = parse('--- a\n+++ a\n@@ -1,3 +1,3 @@\n a\r\n\r\n-x\r\n+y\r\n');
        expect(file.blocks[0].lines.map(l => l.content)).toEqual([' a\r', ' \r', '-x\r', '+y\r']);
      });

      it.each([
        ['mark a missing final newline', '\\ No newline at end of file\n', {}],
        ['check the maximum number of changes', '', { diffMaxChanges: 1 }],
      ])('should %s the same as with the leading space', (_, rest, config) => {
        const diff = (blank: string): string => '--- a\n+++ a\n@@ -1,2 +1,2 @@\n-x\n+y\n' + blank + '\n' + rest;
        const [file] = parse(diff(''), config);
        expect(file).toEqual(parse(diff(' '), config)[0]);
        expect(file.isTooBig ?? file.blocks[0].lines[2].noNewline).toBeTruthy();
      });

      it('should not add empty lines after a complete hunk', () => {
        const unifiedDiff = '--- a\n+++ b\n@@ -1,2 +1,2 @@\n-x\n+y\n\n\n\n--- c\n+++ d\n@@ -1 +1 @@\n-x\n+y\n\n';
        expect(parse(unifiedDiff).map(f => f.blocks[0].lines.map(l => l.content))).toEqual([
          ['-x', '+y', ' '],
          ['-x', '+y'],
        ]);
      });
    });

    it('should not count the format-patch signature as a deleted line', () => {
      const diff =
        'From 0000000000000000000000000000000000000000 Mon Sep 17 00:00:00 2001\n' +
        '\n' +
        'diff --git a/f.txt b/f.txt\n' +
        'index 1..2 100644\n' +
        '--- a/f.txt\n' +
        '+++ b/f.txt\n' +
        '@@ -1,2 +1,3 @@\n' +
        ' a\n' +
        ' b\n' +
        '+c\n' +
        '-- \n' +
        '2.53.0\n';
      const [file] = parse(diff);
      expect(file.addedLines).toBe(1);
      expect(file.deletedLines).toBe(0);
      expect(file.blocks[0].lines.map(l => l.content)).toEqual([' a', ' b', '+c']);
    });

    it('should ignore the format-patch signature after a combined diff while keeping real trailing deletions', () => {
      const envelope = 'From 0000000000000000000000000000000000000000 Mon Sep 17 00:00:00 2001\n\n';
      const octopus =
        envelope +
        'diff --combined f.txt\n' +
        'index 1,2,3..4\n' +
        '--- a/f.txt\n' +
        '+++ b/f.txt\n' +
        '@@@@ -1,2 -1,2 -1 +1 @@@@\n' +
        '   a\n' +
        '-- \n' +
        '-- \n' +
        '2.53.0\n';
      const [octopusFile] = parse(octopus);
      expect(octopusFile.deletedLines).toBe(1);
      expect(octopusFile.blocks[0].lines.map(l => l.content)).toEqual(['   a', '-- ']);

      // In `--cc` dense mode git may omit a single-parent deletion still counted in that parent's header.
      const dense =
        envelope +
        'diff --cc f.txt\n' +
        'index 1,2..3\n' +
        '--- a/f.txt\n' +
        '+++ b/f.txt\n' +
        '@@@ -1,3 -1,2 +1,2 @@@\n' +
        '  a\n' +
        '- ours\n' +
        ' -theirs\n' +
        '++both\n' +
        '-- \n' +
        '2.53.0\n';
      const [denseFile] = parse(dense);
      expect(denseFile.deletedLines).toBe(2);
      expect(denseFile.blocks[0].lines.map(l => l.content)).toEqual(['  a', '- ours', ' -theirs', '++both']);

      const fourParents =
        envelope +
        'diff --cc f.txt\n' +
        'index 1,2,3,4..5\n' +
        '--- a/f.txt\n' +
        '+++ b/f.txt\n' +
        '@@@@@ -1 -1 -1 -1 +1 @@@@@\n' +
        '----old\n' +
        '++++new\n' +
        '-- \n' +
        '2.53.0\n';
      const [fourParentFile] = parse(fourParents);
      expect(fourParentFile.deletedLines).toBe(1);
      expect(fourParentFile.blocks[0].lines.map(l => l.content)).toEqual(['----old', '++++new']);
    });

    // git format-patch --stdout --max-parents=-1 --diff-merges=cc -1 94be901
    it('should ignore the format-patch signature after a real merge of this repository', () => {
      const patch = [
        'From 94be9010f15e953461792fce75521f5b706039b0 Mon Sep 17 00:00:00 2001',
        'Subject: [PATCH] Merge pull request #130 from dickeylth/patch-1',
        '',
        'diff --cc README.md',
        'index 30517fe,36ad933..63e56ab',
        '--- a/README.md',
        '+++ b/README.md',
        '@@@ -76,11 -76,11 +76,11 @@@ let dif2html = require("diff2html").Dif',
        '  ',
        '  ## API',
        '  ',
        '- > Pretty HTML diff',
        '+ > Intermediate Json From Git Word Diff Output',
        '  ',
        ' -    getJsonFromDiff(input: string, configuration?: Options): Result',
        ' +    getJsonFromDiff(input: string, configuration?: Options): Result[]',
        '  ',
        '- > Intermediate Json From Git Word Diff Output',
        '+ > Pretty HTML diff',
        '  ',
        '      getPrettyHtml(input: any, configuration?: Options): string',
        '  ',
        '-- ',
        '2.98.0',
        '',
      ].join('\n');
      const files = parse(patch);
      expect(files.map(file => [file.newName, file.addedLines, file.deletedLines])).toEqual([['README.md', 3, 3]]);
      expect(files).toEqual(parse(patch.slice(patch.indexOf('diff --cc'), patch.indexOf('-- \n'))));
    });

    it.each([
      ['lines that only one parent has', '@@@ -1,2 -1,2 +1,3 @@@', ['  a', ' +ours', '+ theirs']],
      ['a deletion from the second parent that git left out', '@@@ -1,2 -1,3 +1,2 @@@', ['  a', '- ours', '++both']],
    ])('should ignore the format-patch signature after a combined diff with %s', (_, header, lines) => {
      const [file] = parse(
        [
          'From 0000000000000000000000000000000000000000 Mon Sep 17 00:00:00 2001',
          '',
          'diff --cc f.txt',
          'index 1,2..3',
          '--- a/f.txt',
          '+++ b/f.txt',
          header,
          ...lines,
          '-- ',
          '2.53.0',
          '',
        ].join('\n'),
      );
      expect(file.blocks[0].lines.map(l => l.content)).toEqual(lines);
    });

    it('should keep a real deletion of `- ` in the patch after a combined diff', () => {
      const envelope = 'From 0000000000000000000000000000000000000000 Mon Sep 17 00:00:00 2001\n\n';
      const merge =
        'diff --cc f.txt\nindex 1,2..3\n--- a/f.txt\n+++ b/f.txt\n@@@ -1 -1 +1 @@@\n- a\n -b\n++c\n-- \n2.53.0\n\n';
      const next =
        'diff --git a/g.txt b/g.txt\nindex 1..2 100644\n--- a/g.txt\n+++ b/g.txt\n@@ -1,2 +0,0 @@\n-x\n-- \n-- \n2.53.0\n';
      const files = parse(envelope + merge + envelope + next);
      expect(files.map(file => file.blocks[0].lines.map(l => l.content))).toEqual([
        ['- a', ' -b', '++c'],
        ['-x', '-- '],
      ]);
    });

    describe('text after a complete hunk', () => {
      const summary = (diff: string) =>
        parse(diff).map(file => [
          file.newName,
          file.addedLines,
          file.deletedLines,
          file.blocks.map(block => block.lines.map(line => line.content)),
        ]);

      it('should not add the commit messages of git log -p to the file before them', () => {
        const diff = [
          'commit 6dcd4ce23d88e2ee9568ba546c007c63d9131c1b',
          'Author: Jane Doe <jane@example.com>',
          'Date:   Wed Dec 23 10:00:00 2026 +0000',
          '',
          '    second',
          '',
          'diff --git a/a.txt b/a.txt',
          'index 5626abf..814f4a4 100644',
          '--- a/a.txt',
          '+++ b/a.txt',
          '@@ -1 +1,2 @@',
          ' one',
          '+two',
          '',
          'commit 1a410efbd13591db07496601ebc7a059dd55cfe9',
          'Author: Jane Doe <jane@example.com>',
          'Date:   Tue Dec 22 10:00:00 2026 +0000',
          '',
          '    first',
          '    ',
          '    - with a list',
          '',
          'diff --git a/a.txt b/a.txt',
          'new file mode 100644',
          'index 0000000..5626abf',
          '--- /dev/null',
          '+++ b/a.txt',
          '@@ -0,0 +1 @@',
          '+one',
          '',
        ].join('\n');
        expect(summary(diff)).toEqual([
          ['a.txt', 1, 0, [[' one', '+two']]],
          ['a.txt', 1, 0, [['+one']]],
        ]);
      });

      it('should not add the commit messages of hg export to the file before them', () => {
        const diff = [
          'diff -r 000000000000 -r 1bb6988f01aa a.txt',
          '--- /dev/null\tThu Jan 01 00:00:00 1970 +0000',
          '+++ b/a.txt\tWed Dec 23 10:00:00 2026 +0000',
          '@@ -0,0 +1,1 @@',
          '+one',
          '# HG changeset patch',
          '# User jane',
          '# Parent  1bb6988f01aa4dbfb5b79b8caa8f66c12f46514e',
          'second change',
          '',
          '- item',
          '+ other',
          '',
          'diff -r 1bb6988f01aa -r bc7bca309279 a.txt',
          '--- a/a.txt\tWed Dec 23 10:00:00 2026 +0000',
          '+++ b/a.txt\tWed Dec 23 11:00:00 2026 +0000',
          '@@ -1,1 +1,2 @@',
          ' one',
          '+two',
          '',
        ].join('\n');
        expect(summary(diff)).toEqual([
          ['a.txt', 1, 0, [['+one']]],
          ['a.txt', 1, 0, [[' one', '+two']]],
        ]);
      });

      it('should not add the properties of svn diff to the file, and list files with only property changes', () => {
        const properties = (file: string, name: string, value: string): string[] => [
          '',
          `Property changes on: ${file}`,
          '___________________________________________________________________',
          `Added: ${name}`,
          '## -0,0 +1 ##',
          `+${value}`,
          '\\ No newline at end of property',
        ];
        const header = (file: string): string[] => [
          `Index: ${file}`,
          '===================================================================',
          `--- ${file}\t(revision 1)`,
          `+++ ${file}\t(working copy)`,
        ];
        const diff = [
          ...header('a.txt'),
          '@@ -1 +1,2 @@',
          ' one',
          '+two',
          ...properties('a.txt', 'svn:eol-style', 'native'),
          ...header('b.sh'),
          ...properties('b.sh', 'svn:executable', '*'),
          ...header('c.sh'),
          ...properties('c.sh', 'svn:executable', '*'),
          ...header('d.txt'),
          '@@ -1 +1,2 @@',
          ' x',
          '+y',
          '',
        ].join('\n');
        expect(summary(diff)).toEqual([
          ['a.txt', 1, 0, [[' one', '+two']]],
          ['b.sh', 0, 0, []],
          ['c.sh', 0, 0, []],
          ['d.txt', 1, 0, [[' x', '+y']]],
        ]);
      });

      it('should end a combined hunk at the text after it', () => {
        const diff = [
          'diff --cc note',
          'index 02dc020,9550552..07eb45e',
          '--- a/note',
          '+++ b/note',
          '@@@ -1,1 -1,1 +1,1 @@@',
          '- left',
          ' -right',
          '++both',
          '',
          'commit 1a410efbd13591db07496601ebc7a059dd55cfe9',
          '',
          '    first',
          '',
        ].join('\n');
        expect(summary(diff)).toEqual([['note', 1, 2, [['- left', ' -right', '++both']]]]);
      });

      it('should keep the hunks after the text in the same file', () => {
        const diff = [
          '--- a.txt',
          '+++ a.txt',
          '@@ -1 +1 @@',
          '-a',
          '+A',
          'A note about the hunk above:',
          '  not a context line',
          '@@ -9 +9 @@',
          '-i',
          '+I',
          '',
        ].join('\n');
        expect(summary(diff)).toEqual([
          [
            'a.txt',
            2,
            2,
            [
              ['-a', '+A'],
              ['-i', '+I'],
            ],
          ],
        ]);
      });

      it('should keep reading a hunk with more lines than its header counts', () => {
        const diff = ['--- a.txt', '+++ a.txt', '@@ -1 +1 @@', '-a', '+A', ' b', '+c', ''].join('\n');
        expect(summary(diff)).toEqual([['a.txt', 2, 1, [['-a', '+A', ' b', '+c']]]]);
      });

      it('should keep reading a hunk with more lines than its header counts after an empty line', () => {
        const diff = ['--- a.txt', '+++ a.txt', '@@ -1 +1 @@', '-a', '+A', '', ' b', '+c', ''].join('\n');
        expect(summary(diff)).toEqual([['a.txt', 2, 1, [['-a', '+A', ' b', '+c']]]]);
      });

      it('should not end a hunk at other text while lines of either side are left', () => {
        const diff = ['--- a.txt', '+++ a.txt', '@@ -1,3 +1,2 @@', ' a', 'text', ' b', 'text', '-c', ''].join('\n');
        expect(summary(diff)).toEqual([['a.txt', 0, 1, [[' a', ' b', '-c']]]]);
      });

      it('should list the first files of svn diff when only their properties changed', () => {
        const file = (name: string): string[] => [
          `Index: ${name}`,
          '===================================================================',
          `--- ${name}\t(revision 1)`,
          `+++ ${name}\t(working copy)`,
          '',
          `Property changes on: ${name}`,
          '___________________________________________________________________',
          'Added: svn:executable',
          '## -0,0 +1 ##',
          '+*',
        ];
        const diff = [...file('a.sh'), ...file('b.sh'), ''].join('\n');
        expect(summary(diff)).toEqual([
          ['a.sh', 0, 0, []],
          ['b.sh', 0, 0, []],
        ]);
      });

      it('should not end a hunk at the rest of a line with carriage returns inside it', () => {
        const diff = [
          'diff --git a/ci.log b/ci.log',
          'index 7b0dd0d..5f2ad3d 100644',
          '--- a/ci.log',
          '+++ b/ci.log',
          '@@ -1,4 +1,5 @@',
          ' get',
          ' \r  0%\r  50%\r  99%\r100%\rdone',
          ' x',
          '+y',
          ' z',
          '',
        ].join('\n');
        expect(summary(diff)).toEqual([['ci.log', 1, 0, [[' get', ' ', '  0%', '  50%', '  99%', ' x', '+y', ' z']]]]);
      });

      it('should end a hunk at the text after a last line with carriage returns inside it', () => {
        const diff = [
          'diff --git a/ci.log b/ci.log',
          'index 7b0dd0d..5f2ad3d 100644',
          '--- a/ci.log',
          '+++ b/ci.log',
          '@@ -1 +1,2 @@',
          ' get',
          '+10%\rdone',
          '',
          'commit 1a410efbd13591db07496601ebc7a059dd55cfe9',
          '',
          '    first',
          '',
        ].join('\n');
        expect(summary(diff)).toEqual([['ci.log', 1, 0, [[' get', '+10%']]]]);
      });

      it.each([
        ['line feeds', '\n'],
        ['windows line endings', '\r\n'],
      ])('should not end a hunk at the rest of a line when a carriage return comes before %s', (_, lineEnding) => {
        const diff = [
          'log 10%\rlog 100%',
          'diff --git a/ci.log b/ci.log',
          'index 7b0dd0d..5f2ad3d 100644',
          '--- a/ci.log',
          '+++ b/ci.log',
          '@@ -1,2 +1,3 @@',
          ' 0%\r 50%\r 99%\rdone',
          '+y',
          ' z',
          '',
        ].join(lineEnding);
        expect(summary(diff)).toEqual([['ci.log', 1, 0, [[' 0%', ' 50%', ' 99%', '+y', ' z']]]]);
      });

      it('should end a hunk at the text after it when all line breaks are carriage returns', () => {
        const diff = ['--- a.txt', '+++ a.txt', '@@ -1 +1 @@', '-a', '+A', 'text', '- item', ''].join('\r');
        expect(summary(diff)).toEqual([['a.txt', 1, 1, [['-a', '+A']]]]);
      });

      it('should not end a hunk at the line breaks of git diff --word-diff=porcelain', () => {
        const diff = [
          'diff --git a/w b/w',
          'index add38ef..9ee8f25 100644',
          '--- a/w',
          '+++ b/w',
          '@@ -1,2 +1,2 @@',
          ' a ',
          '-b',
          '+X',
          '  c',
          '~',
          ' d ',
          '-e',
          '+Y',
          '  f',
          '~',
          '',
        ].join('\n');
        expect(summary(diff)).toEqual([['w', 2, 2, [[' a ', '-b', '+X', '  c', ' d ', '-e', '+Y', '  f']]]]);
      });

      it('should end a hunk with more lines than its header counts at the text after it', () => {
        const diff = ['--- a.txt', '+++ a.txt', '@@ -1 +1 @@', '-a', '+A', ' b', 'text', '- item', ''].join('\n');
        expect(summary(diff)).toEqual([['a.txt', 1, 1, [['-a', '+A', ' b']]]]);
      });

      it('should end a hunk at a text line that starts with "*"', () => {
        const diff = ['--- a.txt', '+++ a.txt', '@@ -1 +1 @@', '-a', '+A', '* a.c: Fix', '  the build.', ''].join('\n');
        expect(summary(diff)).toEqual([['a.txt', 1, 1, [['-a', '+A']]]]);
      });

      it('should not start a file at a changed "-- " line inside a hunk', () => {
        const diff = ['--- a.sql', '+++ a.sql', '@@ -1,2 +1,2 @@', '--- old', '+++ new', ' x', ''].join('\n');
        expect(summary(diff)).toEqual([['a.sql', 1, 1, [['--- old', '+++ new', ' x']]]]);
      });

      it('should not change the file before a commit message', () => {
        const message = [
          '',
          `Explain the ${'long '.repeat(30)}story`,
          'rename from the old name',
          'GIT binary patch',
          '',
        ];
        const file = (name: string): string[] => [
          `diff --git a/${name} b/${name}`,
          'index 5626abf..814f4a4 100644',
          `--- a/${name}`,
          `+++ b/${name}`,
          '@@ -1 +1,2 @@',
          ' one',
          '+two',
        ];
        const files = parse([...file('a.txt'), ...message, ...file('b.txt'), ''].join('\n'), {
          diffMaxLineLength: 100,
        });
        const clean = parse([...file('a.txt'), ...file('b.txt'), ''].join('\n'), { diffMaxLineLength: 100 });
        expect(files).toEqual(clean);
      });

      it('should not add the commit messages of git log -p --binary to a binary patch before them', () => {
        const diff = [
          'diff --git a/a.bin b/a.bin',
          'index aed2973e4a1ca3dd38f8e2b0b0fa5c0c5e3e9d6b..5c1a2e8a3dcd2b5e2a4e9e1c6bbf2b7f5c0d9e1f 100644',
          'GIT binary patch',
          'literal 3',
          'KcmZPo;A8*+5dZ)H',
          '',
          'literal 3',
          'KcmZQzWMT#Y01f~L',
          '',
          'commit 1a410efbd13591db07496601ebc7a059dd55cfe9',
          '',
          '    first',
          '    - item',
          '',
        ].join('\n');
        expect(summary(diff)).toEqual([['a.bin', 0, 0, [[]]]]);
      });

      it('should count the last change of a hunk for diffMaxChanges when text comes after it', () => {
        const diff = ['--- a.txt', '+++ a.txt', '@@ -1 +1,3 @@', ' one', '+two', '+three', 'text', ''].join('\n');
        expect(parse(diff, { diffMaxChanges: 1 }).map(file => file.isTooBig)).toEqual([true]);
        expect(parse(diff, { diffMaxChanges: 2 }).map(file => file.isTooBig)).toEqual([undefined]);
      });

      it('should not end a hunk at other text when its header has no line counts', () => {
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const diff = ['--- a.txt', '+++ a.txt', '@@ bad @@', '-a', 'text', '-c', ''].join('\n');
        expect(summary(diff)).toEqual([['a.txt', 0, 2, [['-a', '-c']]]]);
        expect(consoleError).toHaveBeenCalledOnce();
        consoleError.mockRestore();
      });

      it('should not add the text right after a binary file to it', () => {
        const diff = [
          'From 1a410efbd13591db07496601ebc7a059dd55cfe9 Mon Sep 17 00:00:00 2001',
          'Subject: [PATCH] image',
          '',
          'diff --git a/a.png b/a.png',
          'index 5626abf..814f4a4 100644',
          'Binary files a/a.png and b/a.png differ',
          '-- ',
          '2.47.0',
          '',
        ].join('\n');
        expect(summary(diff)).toEqual([['a.png', 0, 0, [[]]]]);
      });

      it('should not add the commit messages of git log -p to a binary file before them', () => {
        const diff = [
          'diff --git a/a.png b/a.png',
          'index 5626abf..814f4a4 100644',
          'Binary files a/a.png and b/a.png differ',
          '',
          'commit 1a410efbd13591db07496601ebc7a059dd55cfe9',
          'Author: Jane Doe <jane@example.com>',
          '',
          '    first',
          '',
          'diff --git a/a.txt b/a.txt',
          'index 5626abf..814f4a4 100644',
          '--- a/a.txt',
          '+++ b/a.txt',
          '@@ -1 +1,2 @@',
          ' one',
          '+two',
          '',
        ].join('\n');
        expect(summary(diff)).toEqual([
          ['a.png', 0, 0, [[]]],
          ['a.txt', 1, 0, [[' one', '+two']]],
        ]);
      });
    });

    it('should parse a deleted line that starts with "-- " at the end of a diff without a final line break', () => {
      const lines = ['@@ -1,2 +1 @@', ' SELECT 1;', '--- old comment'];
      const gitDiff = ['diff --git a/q.sql b/q.sql', '--- a/q.sql', '+++ b/q.sql', ...lines].join('\n');
      const unifiedDiff = ['--- q.sql', '+++ q.sql', ...lines].join('\n');

      [gitDiff, unifiedDiff].forEach(diff => {
        const files = parse(diff);
        expect(files).toHaveLength(1);
        expect(files[0].newName).toBe('q.sql');
        expect(files[0].deletedLines).toBe(1);
        expect(files[0].blocks[0].lines.map(l => l.content)).toEqual([' SELECT 1;', '--- old comment']);
        expect(parse(diff + '\n')).toEqual(files);
      });
    });

    it('should not throw on a file header line without its neighbour', () => {
      expect(() => parse('--- a/q.sql')).not.toThrow();
      expect(() => parse('--- a\n+++ b\n@@ -1 +1 @@\n-a\n+b\n--- c\n+++ d')).not.toThrow();
      expect(() => parse('+++ b/q.sql\n@@ -1 +1 @@\n-a\n+b')).not.toThrow();
    });
  });
});
