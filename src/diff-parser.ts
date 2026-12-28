import {
  splitBinaryFiles,
  splitGitBinaryFiles,
  splitGitDiffStart,
  splitUnixBinaryFilenames,
  stripTimestamp,
} from './diff-header-names';
import { DiffFile, DiffBlock, DiffLine, LineType } from './types';

export interface DiffParserConfig {
  srcPrefix?: string;
  dstPrefix?: string;
  diffMaxChanges?: number;
  diffMaxLineLength?: number;
  diffTooBigMessage?: (fileIndex: number, file: DiffFile) => string;
}

/** The extension of @filename, or @language when its last path component has none, as `v1.2/Makefile` has none. */
function getExtension(filename: string, language: string): string {
  const basename = filename.slice(Math.max(filename.lastIndexOf('/'), filename.lastIndexOf('\\')) + 1);
  const filenameParts = basename.split('.');
  return filenameParts.length > 1 ? filenameParts[filenameParts.length - 1] : language;
}

function startsWithAny(str: string, prefixes: string[]): boolean {
  return prefixes.reduce<boolean>((startsWith, prefix) => startsWith || str.startsWith(prefix), false);
}

// A combined diff starts with `diff --combined <path>` (-c) or `diff --cc <path>` (--cc, what git shows for merges).
const isGitFileHeader = (line: string): boolean =>
  line.startsWith('diff --git') || line.startsWith('diff --combined') || line.startsWith('diff --cc');
const formatPatchEnvelope = /^From (?:[0-9a-f]{40}|[0-9a-f]{64}) Mon Sep 17 00:00:00 2001$/;
const carriageReturn = 13;

interface DiffLines {
  /** The lines as they are in the diff, with the carriage returns kept as line content. */
  rawLines: string[];
  /** The same lines without their trailing carriage returns, to match headers and markers. */
  diffLines: string[];
  /** Whether each line is the rest of the line before it, split off at a carriage return. Can be empty when none is. */
  isLineRest: boolean[];
}

/**
 * Splits a diff into lines, using its first line break to tell a line ending apart from line content: carriage
 * returns right before a line ending (a windows line ending inside a unix diff, or extra ones inside a windows diff)
 * are kept, while a lone carriage return still ends a line, so diffs that mix line endings keep parsing as before.
 * Every character is read a bounded number of times, so the split stays linear whatever the carriage returns.
 */
function splitDiffLines(diffInput: string): DiffLines {
  const firstLineBreak = /\r\n|\r|\n/.exec(diffInput)?.[0];
  if (firstLineBreak === '\r') {
    const lines = diffInput.split(/\r\n?|\n/);
    return { rawLines: lines, diffLines: lines, isLineRest: findLineRests(diffInput, lines) };
  }

  // Each piece is the text between two line feeds: the carriage returns at its end are line content.
  const pieces = diffInput.split('\n');
  if (!diffInput.includes('\r')) return { rawLines: pieces, diffLines: pieces, isLineRest: [] };

  const droppedCarriageReturns = firstLineBreak === '\r\n' ? 1 : 0;
  const lastPiece = pieces.length - 1;
  const contentEnds = pieces.map((piece, index) => (index < lastPiece ? contentEnd(piece) : piece.length));
  const rawEnd = (piece: string, index: number): number =>
    Math.max(contentEnds[index], piece.length - droppedCarriageReturns);

  if (pieces.some((piece, index) => endsLineAtCarriageReturn(piece, contentEnds[index]))) {
    const lines: DiffLines = { rawLines: [], diffLines: [], isLineRest: [] };
    pieces.forEach((piece, index) => splitAtCarriageReturns(piece, contentEnds[index], rawEnd(piece, index), lines));
    return lines;
  }
  const diffLines = pieces.map((piece, index) => sliceUpTo(piece, contentEnds[index]));
  const rawLines = pieces.map((piece, index) => {
    const end = rawEnd(piece, index);
    return end === contentEnds[index] ? diffLines[index] : sliceUpTo(piece, end);
  });
  return { rawLines, diffLines, isLineRest: [] };
}

/** Finds which of the @lines of @diffInput start after a lone carriage return */
function findLineRests(diffInput: string, lines: string[]): boolean[] {
  // Without line feeds, carriage returns are the line endings.
  if (!diffInput.includes('\n')) return [];

  let lineStart = 0;
  return lines.map(line => {
    const isRest = lineStart > 0 && diffInput.charCodeAt(lineStart - 1) === carriageReturn;
    const lineEnd = lineStart + line.length;
    lineStart = lineEnd + (diffInput.startsWith('\r\n', lineEnd) ? 2 : 1);
    return isRest;
  });
}

/** Index where the carriage returns at the end of @piece start */
function contentEnd(piece: string): number {
  let end = piece.length;
  while (end > 0 && piece.charCodeAt(end - 1) === carriageReturn) end--;
  return end;
}

function endsLineAtCarriageReturn(piece: string, contentEnd: number): boolean {
  const at = piece.indexOf('\r');
  return at !== -1 && at < contentEnd;
}

function sliceUpTo(piece: string, end: number): string {
  return end === piece.length ? piece : piece.slice(0, end);
}

/**
 * Adds the lines of @piece, where each carriage return before @contentEnd ends a line. The last line keeps the
 * carriage returns up to @rawEnd as content in the raw lines.
 */
function splitAtCarriageReturns(piece: string, contentEnd: number, rawEnd: number, lines: DiffLines): void {
  let lineStart = 0;
  for (let at = piece.indexOf('\r'); at !== -1 && at < contentEnd; at = piece.indexOf('\r', at + 1)) {
    const line = piece.slice(lineStart, at);
    lines.rawLines.push(line);
    lines.diffLines.push(line);
    lines.isLineRest.push(lineStart > 0);
    lineStart = at + 1;
  }
  lines.rawLines.push(piece.slice(lineStart, rawEnd));
  lines.diffLines.push(piece.slice(lineStart, contentEnd));
  lines.isLineRest.push(lineStart > 0);
}

const gitEscapes: Record<string, string> = {
  a: '\x07',
  b: '\b',
  t: '\t',
  n: '\n',
  v: '\v',
  f: '\f',
  r: '\r',
  '"': '"',
  '\\': '\\',
};

function isQuotedFilename(filename: string): boolean {
  return filename.length >= 2 && filename.startsWith('"') && filename.endsWith('"');
}

function unquoteFilename(filename: string): string {
  if (!isQuotedFilename(filename)) return filename;

  return filename.slice(1, -1).replace(/(?:\\[0-3][0-7]{2})+|\\([abtnvfr"\\])/g, (escaped, char?: string) => {
    if (char !== undefined) return gitEscapes[char];

    // Git quotes UTF-8 bytes as octal, so decode consecutive bytes together.
    const utf8 = escaped.replace(
      /\\([0-3][0-7]{2})/g,
      (_, octal: string) => `%${parseInt(octal, 8).toString(16).padStart(2, '0')}`,
    );
    try {
      return decodeURIComponent(utf8);
    } catch {
      // A Git path can contain bytes that aren't valid UTF-8.
      return escaped;
    }
  });
}

const baseDiffFilenamePrefixes = ['a/', 'b/', 'i/', 'w/', 'c/', 'o/'];
/** The name in @path without its prefix. @exactName is the name without a prefix, when another line shows it. */
function getFilename(path: string, extraPrefix?: string, exactName?: string | null): string {
  const filename = unquoteFilename(path);
  // There is no prefix, so what looks like one is a directory.
  if (filename === exactName) return filename;
  // A name that is only the configured prefix is a file with that name.
  const prefixes =
    extraPrefix && extraPrefix !== filename ? [...baseDiffFilenamePrefixes, extraPrefix] : baseDiffFilenamePrefixes;
  // The longest match, as a configured prefix such as `a/repo/` can start with one of git's own.
  const prefixLength = Math.max(0, ...prefixes.filter(p => filename.startsWith(p)).map(p => p.length));
  return filename.slice(prefixLength);
}

function getHeaderFilename(line: string, isGitDiff: boolean, extraPrefix?: string, exactName?: string | null): string {
  let path = line.slice(4); // Skip `--- ` or `+++ `.
  if (path.endsWith('\t')) {
    // Git may put a tab after the path, outside the quotes. Strip it before unquoting.
    path = path.slice(0, -1);
  } else if (!isGitDiff && !isQuotedFilename(path)) {
    // Unified diff tools write `<name>\t<label>`, where the label is a timestamp in any format
    // (GNU, BSD/macOS, OpenBSD, Mercurial) or a revision (Subversion). GNU diff quotes names that
    // contain a tab, so the first tab ends the name.
    const tab = path.indexOf('\t');
    if (tab !== -1) path = path.slice(0, tab);
    // A copy with its tabs turned into spaces can still end with a GNU timestamp,
    // e.g. 2016-10-25 11:37:14.000000000 +0200.
    path = stripTimestamp(path);
  }
  return getFilename(path, extraPrefix, exactName);
}

/**
 * The path in the two names of a `diff --git` line. Git writes the same path after both prefixes, unless it compares two
 * paths, as for a rename, a copy or `--no-index`. So the line shows the path when the configured prefixes leave the same
 * one on both sides, or when both names are equal: git's own prefixes differ, so equal names have none.
 *
 * Null when the line does not show it. That includes a prefix on one side only without both prefixes configured, as
 * `diff --git a/x b/a/x` is also what `git diff --no-index x a/x` writes.
 */
function getGitPath([src, dst]: [string, string], { srcPrefix, dstPrefix }: DiffParserConfig): string | null {
  if (typeof srcPrefix === 'string' && typeof dstPrefix === 'string') {
    const oldName = unquoteFilename(src);
    const path = oldName.slice(srcPrefix.length);
    if (oldName === srcPrefix + path && unquoteFilename(dst) === dstPrefix + path) return path;
  }
  return src === dst ? unquoteFilename(src) : null;
}

/**
 *
 * Docs:
 *   - Unified: https://www.gnu.org/software/diffutils/manual/html_node/Unified-Format.html
 *   - Git Diff: https://git-scm.com/docs/git-diff-tree#_raw_output_format
 *   - Git Combined Diff: https://git-scm.com/docs/git-diff-tree#_combined_diff_format
 *
 */
export function parse(diffInput: string, config: DiffParserConfig = {}): DiffFile[] {
  const files: DiffFile[] = [];
  let currentFile: DiffFile | null = null;
  let currentBlock: DiffBlock | null = null;
  let oldLine: number | null = null;
  let newLine: number | null = null;
  let prefixLength = 1; // marker columns before the content of a hunk line, one per parent
  // lines left in the current hunk, from its header (null when unknown, as the old lines of a combined diff are)
  let oldLinesLeft: number | null = null;
  let newLinesLeft: number | null = null;
  // per-parent old lines left in a combined hunk (null outside a combined hunk)
  let combinedOldLinesLeft: number[] | null = null;
  // whether other text came after the last line of the current hunk, so the lines after it are not part of the hunk
  let isHunkOver = false;
  // whether the current git file started with `diff --cc` or `diff --combined`
  let isCombinedFile = false;

  let possibleOldName: string | null = null;
  let possibleNewName: string | null = null;

  // names of the current git file from lines that show them without a prefix, to tell a prefix from a directory
  let exactOldName: string | null = null;
  let exactNewName: string | null = null;

  /* Diff Header */
  const oldFileNameHeader = '--- ';
  const newFileNameHeader = '+++ ';
  const hunkHeaderPrefix = '@@';

  /* Diff */
  const oldMode = /^old mode (\d{6})/;
  const newMode = /^new mode (\d{6})/;
  const deletedFileMode = /^deleted file mode (\d{6})/;
  const newFileMode = /^new file mode (\d{6})/;

  const copyFrom = /^copy from (.+)/;
  const copyTo = /^copy to (.+)/;

  const renameFrom = /^rename from (.+)/;
  const renameTo = /^rename to (.+)/;

  const similarityIndex = /^similarity index (\d+)%/;
  const dissimilarityIndex = /^dissimilarity index (\d+)%/;
  const index = /^index ([\da-z]+)\.\.([\da-z]+)\s*(\d{6})?/;

  const binaryDiff = /^GIT binary patch/;

  /*
   * Combined Diff
   *
   * The headers have one value per parent. Git's own markers are wrong from 64 parents on, so they are read up to 100.
   * Without a limit, a crafted header could overflow the stack of the regular expression, or make every blank line that
   * gets its markers back very long.
   */
  const combinedDiffStart = /^diff --(?:cc|combined) (.+)/;
  const combinedIndex = /^index ([\da-z]+(?:,[\da-z]+){1,99})\.\.([\da-z]+)/;
  const combinedMode = /^mode (\d{6}(?:,\d{6}){1,99})\.\.(\d{6})/;
  const combinedNewFile = /^new file mode (\d{6})/;
  const combinedDeletedFile = /^deleted file mode (\d{6}),(\d{6})/;

  const { rawLines, diffLines, isLineRest } = splitDiffLines(diffInput);
  // The first line has no previous line and the last line has no next line.
  const lineAt = (lineIdx: number): string => diffLines[lineIdx] ?? '';
  const isFormatPatch = formatPatchEnvelope.test(diffLines[0]);
  let inPatchSignature = false;

  /* Add previous block(if exists) before start a new file */
  function saveBlock(): void {
    if (currentBlock !== null && currentFile !== null) {
      currentFile.blocks.push(currentBlock);
      currentBlock = null;
    }
  }

  /*
   * Add previous file(if exists) before start a new one
   * if it has name (to avoid binary files errors)
   */
  function saveFile(): void {
    if (currentFile !== null) {
      if (!currentFile.oldName && possibleOldName !== null) {
        currentFile.oldName = possibleOldName;
      }

      if (!currentFile.newName && possibleNewName !== null) {
        currentFile.newName = possibleNewName;
      }

      if (currentFile.newName) {
        // A file without hunks, such as a binary file, a pure rename or a mode-only change, has no ---/+++ lines
        // to set its language from, so take it from its names here. The old name covers a deleted file, whose new
        // name is /dev/null.
        if (!currentFile.language) {
          currentFile.language = getExtension(
            currentFile.newName,
            getExtension(currentFile.oldName ?? '', currentFile.language),
          );
        }
        files.push(currentFile);
        currentFile = null;
      }
    }

    possibleOldName = null;
    possibleNewName = null;
  }

  /* Create file structure */
  function startFile(): void {
    saveBlock();
    saveFile();
    isCombinedFile = false;
    exactOldName = null;
    exactNewName = null;

    // eslint-disable-next-line
    // @ts-ignore
    currentFile = {
      blocks: [],
      deletedLines: 0,
      addedLines: 0,
    };
  }

  function startBlock(line: string): void {
    saveBlock();
    isHunkOver = false;

    let values;
    let oldLine2: number | null = null; // Only a combined diff hunk header has a second parent range

    /**
     * From Range:
     * -<start line>[,<number of lines>]
     *
     * To Range:
     * +<start line>[,<number of lines>]
     *
     * @@ from-file-range to-file-range @@
     *
     * @@@ from-file-range from-file-range to-file-range @@@
     *
     * A merge of more parents has one more @ and one more from-file-range for each of them.
     *
     * number of lines is optional, if omited consider 0
     */

    if (currentFile !== null) {
      oldLinesLeft = null;
      newLinesLeft = null;
      combinedOldLinesLeft = null;
      prefixLength = 1;
      if ((values = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@.*/.exec(line))) {
        currentFile.isCombined = false;
        oldLine = parseInt(values[1], 10);
        newLine = parseInt(values[3], 10);
        oldLinesLeft = values[2] === undefined ? 1 : parseInt(values[2], 10);
        newLinesLeft = values[4] === undefined ? 1 : parseInt(values[4], 10);
      } else if ((values = /^(@@@+)((?: -\d+(?:,\d+)?){2,100}) \+(\d+)(?:,(\d+))? \1/.exec(line))) {
        const oldRanges = values[2].trim().split(' ');
        prefixLength = oldRanges.length;
        currentFile.isCombined = true;
        currentFile.parentCount = oldRanges.length;
        oldLine = parseInt(oldRanges[0].slice(1), 10);
        oldLine2 = parseInt(oldRanges[1].slice(1), 10);
        combinedOldLinesLeft = oldRanges.map(range => {
          const comma = range.indexOf(',');
          return comma === -1 ? 1 : parseInt(range.slice(comma + 1), 10);
        });
        newLine = parseInt(values[3], 10);
        newLinesLeft = values[4] === undefined ? 1 : parseInt(values[4], 10);
      } else {
        if (line.startsWith(hunkHeaderPrefix)) {
          console.error('Failed to parse lines, starting in 0!');
        }

        oldLine = 0;
        newLine = 0;
        currentFile.isCombined = false;
      }
    }

    /* Create block metadata */
    currentBlock = {
      lines: [],
      // eslint-disable-next-line
      // @ts-ignore
      oldStartLine: oldLine,
      // eslint-disable-next-line
      // @ts-ignore
      oldStartLine2: oldLine2,
      // eslint-disable-next-line
      // @ts-ignore
      newStartLine: newLine,
      header: line,
    };
  }

  function createLine(line: string): void {
    if (currentFile === null || currentBlock === null || oldLine === null || newLine === null) return;

    // eslint-disable-next-line
    // @ts-ignore
    const currentLine: DiffLine = {
      content: line,
    };

    const prefix = line.slice(0, prefixLength);
    const isAdded = prefix.includes('+');
    const isDeleted = !isAdded && prefix.includes('-');
    if (oldLinesLeft !== null && !isAdded) oldLinesLeft--;
    if (newLinesLeft !== null && !isDeleted) newLinesLeft--;
    if (combinedOldLinesLeft !== null) {
      for (let i = 0; i < combinedOldLinesLeft.length; i++) {
        const isInParent = isAdded ? prefix[i] === ' ' : !isDeleted || prefix[i] === '-';
        if (isInParent) combinedOldLinesLeft[i]--;
      }
    }

    // The first column is for the first parent, the one that the old line numbers are for. In a combined diff ` +` adds
    // a line that the first parent already has, and ` -` deletes one that only another parent has.
    const isInOldFile = isAdded ? line.startsWith(' ') : !isDeleted || line.startsWith('-');
    const oldNumber = isInOldFile ? oldLine++ : undefined;

    if (isAdded) {
      currentFile.addedLines++;
      currentLine.type = LineType.INSERT;
      currentLine.oldNumber = undefined;
      currentLine.newNumber = newLine++;
    } else if (isDeleted) {
      currentFile.deletedLines++;
      currentLine.type = LineType.DELETE;
      currentLine.oldNumber = oldNumber;
      currentLine.newNumber = undefined;
    } else {
      currentLine.type = LineType.CONTEXT;
      currentLine.oldNumber = oldNumber;
      currentLine.newNumber = newLine++;
    }
    currentBlock.lines.push(currentLine);
  }

  /* Replaces the content of a file with a message */
  function markAsTooBig(file: DiffFile): void {
    file.isTooBig = true;
    file.addedLines = 0;
    file.deletedLines = 0;
    file.blocks = [];
    currentBlock = null;

    const message =
      typeof config.diffTooBigMessage === 'function'
        ? config.diffTooBigMessage(files.length, file)
        : 'Diff too big to be displayed';
    startBlock(message);
  }

  // The last scan of existHunkHeader: lines after `from` and before `until` have neither a file header nor a hunk
  // header, so a call for any line in between gives the same answer without scanning again.
  let hunkHeaderScan = { from: -1, until: -1, found: false };

  /*
   * Checks if there is a hunk header coming before a new file starts
   *
   * Hunk header is a group of three lines started by ( `--- ` , `+++ ` , `@@` )
   */
  function existHunkHeader(lineIdx: number): boolean {
    if (lineIdx >= hunkHeaderScan.from && lineIdx < hunkHeaderScan.until) return hunkHeaderScan.found;

    let idx = lineIdx + 1;
    let found = false;
    while (idx < diffLines.length - 3) {
      if (isGitFileHeader(diffLines[idx])) {
        break;
      }

      if (
        diffLines[idx].startsWith(oldFileNameHeader) &&
        diffLines[idx + 1].startsWith(newFileNameHeader) &&
        diffLines[idx + 2].startsWith(hunkHeaderPrefix)
      ) {
        found = true;
        break;
      }

      idx++;
    }

    hunkHeaderScan = { from: lineIdx, until: idx, found };
    return found;
  }

  function startBinaryBlock(header = 'Binary file'): void {
    startBlock(header);
    isHunkOver = true; // It has no lines
  }

  /* Checks if all the lines that the hunk header counts were read. A combined diff only has the new count. */
  function isHunkComplete(): boolean {
    return newLinesLeft !== null && newLinesLeft <= 0 && (oldLinesLeft === null || oldLinesLeft <= 0);
  }

  /*
   * Checks if a `-- ` line after the current hunk starts the `git format-patch` signature rather than deleting a line.
   * In a combined diff, `-- ` would delete a line present in the first two parents (and is too short for more than
   * three parents), so once the new lines are read and either parent has no lines left, it must be the signature.
   */
  function isFormatPatchHunkComplete(): boolean {
    if (newLinesLeft !== 0) return false;
    if (combinedOldLinesLeft === null) return oldLinesLeft === 0;
    return (
      combinedOldLinesLeft.every(count => count >= 0) &&
      (prefixLength > 3 || combinedOldLinesLeft[0] === 0 || combinedOldLinesLeft[1] === 0)
    );
  }

  /*
   * Checks if the name in a `--- ` line is the old name of a combined diff that has more of them.
   *
   * `git show -c --combined-all-paths` writes one for each parent. The old line numbers are for the first parent, so
   * its name is the old name, unless the file is not in that parent.
   */
  function isFirstParentName(lineIdx: number): boolean {
    return (
      isCombinedFile &&
      currentBlock === null &&
      diffLines[lineIdx] !== '--- /dev/null' &&
      lineAt(lineIdx + 1).startsWith(oldFileNameHeader)
    );
  }

  // Index after the last run of empty lines that was read, so each run is read once.
  let emptyLinesEnd = 0;

  /*
   * Checks if an empty line is a blank context line: `diff --suppress-blank-empty` and git's `diff.suppressBlankEmpty`
   * write those without their prefix.
   *
   * The hunk header can count too many lines, so having lines left is not enough: the empty lines must also complete
   * the hunk, or come before another line of it.
   */
  function isBlankContextLine(lineIdx: number): boolean {
    if (newLinesLeft === null || newLinesLeft <= 0 || oldLinesLeft === 0) return false;

    if (emptyLinesEnd <= lineIdx) {
      emptyLinesEnd = lineIdx + 1;
      while (diffLines[emptyLinesEnd] === '') emptyLinesEnd++;
    }

    // The text after the last line break is not a line.
    const emptyLines = Math.min(emptyLinesEnd, diffLines.length - 1) - lineIdx;
    const sidesEndTogether = oldLinesLeft === null || oldLinesLeft === newLinesLeft;
    return (sidesEndTogether && emptyLines >= newLinesLeft) || isHunkLine(emptyLinesEnd);
  }

  function isHunkLine(lineIdx: number): boolean {
    if (lineIdx >= diffLines.length || !startsWithAny(diffLines[lineIdx], [' ', '+', '-', '\\ '])) return false;

    const startsUnifiedFile =
      !currentFile?.isGitDiff &&
      lineIdx + 2 < diffLines.length &&
      diffLines[lineIdx].startsWith(oldFileNameHeader) &&
      diffLines[lineIdx + 1].startsWith(newFileNameHeader) &&
      diffLines[lineIdx + 2].startsWith(hunkHeaderPrefix);
    return !startsUnifiedFile;
  }

  // Index of the last line that was added to a block.
  let lastContentLine = -1;

  diffLines.forEach((diffLine, lineIndex) => {
    // A blank context line without its prefix gets it back, so it is read like one that has it.
    const isBlankContext = !diffLine && currentBlock !== null && isBlankContextLine(lineIndex);
    const missingPrefix = isBlankContext ? ' '.repeat(prefixLength) : '';
    const line = missingPrefix || diffLine;

    if (isFormatPatch && formatPatchEnvelope.test(line)) {
      saveBlock();
      saveFile();
      inPatchSignature = false;
      return;
    }
    if (inPatchSignature) return;

    // A format-patch footer follows a complete hunk (or a file without hunks).
    // A raw diff with inaccurate counts may still contain a real `-- ` deletion.
    if (isFormatPatch && line === '-- ' && currentFile?.isGitDiff && (!currentBlock || isFormatPatchHunkComplete())) {
      inPatchSignature = true;
      return;
    }

    // EOF metadata begins with a bare backslash-space even when localized.
    // Literal text still has its hunk prefix and is processed as content.
    if (line.startsWith('\\ ')) {
      const lines = currentBlock?.lines;
      const previous = lines?.[lines.length - 1];
      if (previous && lastContentLine === lineIndex - 1) previous.noNewline = line;
      return;
    }

    if (!line) {
      return;
    }

    /*
     * Other text after a complete hunk ends it. `git log -p` and `hg export` write the next commit there and `svn diff`
     * the changed properties, and their lines can start like the lines of a hunk.
     *
     * Empty lines do not end it, and neither do the rest of a line with carriage returns inside it and the `~` that
     * `git diff --word-diff=porcelain` writes for a line break.
     *
     * The lines of a file that is too big are not counted, so there any other text ends the hunk.
     */
    const isContentLine = line.startsWith('+') || line.startsWith('-') || line.startsWith(' ');
    if (
      currentBlock &&
      !isContentLine &&
      line !== '~' &&
      !isLineRest[lineIndex] &&
      (currentFile?.isTooBig || isHunkComplete())
    ) {
      isHunkOver = true;
    }

    // Unmerged paths, and possibly other non-diffable files
    // https://github.com/scottgonzalez/pretty-diff/issues/11
    if (line.startsWith('*')) {
      return;
    }

    // Used to store regex capture groups
    let values;

    if (isGitFileHeader(line)) {
      startFile();

      // diff --git a/blocked_delta_results.png b/blocked_delta_results.png
      if ((values = splitGitDiffStart(line, config))) {
        exactOldName = exactNewName = getGitPath(values, config);
        possibleOldName = getFilename(values[0], config.srcPrefix, exactOldName);
        possibleNewName = getFilename(values[1], config.dstPrefix, exactNewName);
      } else if ((values = combinedDiffStart.exec(line))) {
        // A combined diff names the file once, and a binary file has no ---/+++ lines to name it.
        exactOldName = exactNewName = unquoteFilename(values[1]);
        possibleOldName = possibleNewName = exactOldName;
      }

      if (currentFile === null) {
        throw new Error('Where is my file !!!');
      }

      currentFile.isGitDiff = true;
      isCombinedFile = !line.startsWith('diff --git');
      return;
    }

    if (line.startsWith('Binary files') && !currentFile?.isGitDiff) {
      startFile();
      if ((values = splitBinaryFiles(line, true))) {
        possibleOldName = getFilename(values[0], config.srcPrefix);
        possibleNewName = getFilename(values[1], config.dstPrefix);
      } else if ((values = splitUnixBinaryFilenames(line))) {
        possibleOldName = getFilename(values[0], config.srcPrefix);
        possibleNewName = getFilename(values[1], config.dstPrefix);
      }

      if (currentFile === null) {
        throw new Error('Where is my file !!!');
      }

      currentFile.isBinary = true;
      startBinaryBlock();
      return;
    }

    if (
      !currentFile || // If we do not have a file yet, we should crete one
      (!currentFile.isGitDiff &&
        currentFile && // If we already have some file in progress and
        line.startsWith(oldFileNameHeader) && // If we get to an old file path header line
        // And is followed by the new file path header line and the hunk header line
        lineAt(lineIndex + 1).startsWith(newFileNameHeader) &&
        // Outside a hunk the hunk header line can be missing: svn writes none when only properties changed
        (!currentBlock || isHunkOver || lineAt(lineIndex + 2).startsWith(hunkHeaderPrefix)))
    ) {
      startFile();
    }

    // A combined file has no hunk when only its mode changed. Its `+++` line is the last one of its header, so other text
    // after that line is not part of the file. Its hunks start with one more @ than it has parents.
    if (isCombinedFile && currentFile?.newName && !currentBlock && !line.startsWith('@@@')) {
      return;
    }

    const isAfterHunk = currentBlock !== null && isHunkOver && !line.startsWith(hunkHeaderPrefix);

    // Ignore remaining diff for current file if marked as too big
    if (currentFile?.isTooBig) {
      if (line.startsWith(hunkHeaderPrefix)) isHunkOver = false;
      return;
    }

    // Only the lines of a hunk count: a file without hunks can have a long name, or long text after it.
    if (
      currentFile &&
      typeof config.diffMaxLineLength === 'number' &&
      line.length > config.diffMaxLineLength &&
      (line.startsWith(hunkHeaderPrefix) || (currentBlock !== null && !isHunkOver))
    ) {
      markAsTooBig(currentFile);
      return;
    }

    // The lines after the end of a hunk are skipped until the next hunk or file.
    if (isAfterHunk) {
      return;
    }

    /*
     * We need to make sure that we have the three lines of the header.
     * This avoids cases like the ones described in:
     *   - https://github.com/rtfpessoa/diff2html/issues/87
     */
    if (
      (line.startsWith(oldFileNameHeader) &&
        (lineAt(lineIndex + 1).startsWith(newFileNameHeader) || isFirstParentName(lineIndex))) ||
      (line.startsWith(newFileNameHeader) && lineAt(lineIndex - 1).startsWith(oldFileNameHeader))
    ) {
      /*
       * --- Date Timestamp[FractionalSeconds] TimeZone
       * --- 2002-02-21 23:30:39.942229878 -0800
       */
      if (
        currentFile &&
        !currentFile.oldName &&
        line.startsWith('--- ') &&
        (values = getHeaderFilename(line, currentFile.isGitDiff, config.srcPrefix, exactOldName))
      ) {
        currentFile.oldName = values;
        currentFile.language = getExtension(currentFile.oldName, currentFile.language);
        return;
      }

      /*
       * +++ Date Timestamp[FractionalSeconds] TimeZone
       * +++ 2002-02-21 23:30:39.942229878 -0800
       */
      if (
        currentFile &&
        !currentFile.newName &&
        line.startsWith('+++ ') &&
        (values = getHeaderFilename(line, currentFile.isGitDiff, config.dstPrefix, exactNewName))
      ) {
        currentFile.newName = values;
        currentFile.language = getExtension(currentFile.newName, currentFile.language);
        return;
      }
    }

    if (
      currentFile &&
      (line.startsWith(hunkHeaderPrefix) ||
        (currentFile.isGitDiff &&
          currentFile.oldName &&
          currentFile.newName &&
          !currentBlock &&
          // Rename and copy lines name the file before its index and binary lines, which still need parsing.
          !currentFile.isRename &&
          !currentFile.isCopy))
    ) {
      startBlock(line);
      return;
    }

    /*
     * There are three types of diff lines. These lines are defined by the way they start.
     * 1. New line     starts with: +
     * 2. Old line     starts with: -
     * 3. Context line starts with: <SPACE>
     */
    if (currentBlock && isContentLine) {
      createLine(missingPrefix + rawLines[lineIndex]);
      lastContentLine = lineIndex;
      // Check it here, as this can be the last line of the file.
      if (
        currentFile &&
        typeof config.diffMaxChanges === 'number' &&
        currentFile.addedLines + currentFile.deletedLines > config.diffMaxChanges
      ) {
        markAsTooBig(currentFile);
      }
      return;
    }

    if (currentFile === null) {
      throw new Error('Where is my file !!!');
    }

    /*
     * Git diffs provide more information regarding files modes, renames, copies,
     * commits between changes and similarity indexes
     */
    if ((values = oldMode.exec(line))) {
      currentFile.oldMode = values[1];
    } else if ((values = newMode.exec(line))) {
      currentFile.newMode = values[1];
    } else if ((values = deletedFileMode.exec(line))) {
      currentFile.deletedFileMode = values[1];
      currentFile.isDeleted = true;
    } else if ((values = newFileMode.exec(line))) {
      currentFile.newFileMode = values[1];
      currentFile.isNew = true;
    } else if ((values = copyFrom.exec(line))) {
      exactOldName = unquoteFilename(values[1]);
      if (!existHunkHeader(lineIndex)) {
        currentFile.oldName = exactOldName;
      }
      currentFile.isCopy = true;
    } else if ((values = copyTo.exec(line))) {
      exactNewName = unquoteFilename(values[1]);
      if (!existHunkHeader(lineIndex)) {
        currentFile.newName = exactNewName;
      }
      currentFile.isCopy = true;
    } else if ((values = renameFrom.exec(line))) {
      exactOldName = unquoteFilename(values[1]);
      if (!existHunkHeader(lineIndex)) {
        currentFile.oldName = exactOldName;
      }
      currentFile.isRename = true;
    } else if ((values = renameTo.exec(line))) {
      exactNewName = unquoteFilename(values[1]);
      if (!existHunkHeader(lineIndex)) {
        currentFile.newName = exactNewName;
      }
      currentFile.isRename = true;
    } else if ((values = splitGitBinaryFiles(line, config))) {
      currentFile.isBinary = true;
      // Rename and copy lines name each file alone, so they are exact where this line can be ambiguous.
      if (!((currentFile.isRename || currentFile.isCopy) && currentFile.oldName && currentFile.newName)) {
        currentFile.oldName = getFilename(values[0], config.srcPrefix, exactOldName);
        currentFile.newName = getFilename(values[1], config.dstPrefix, exactNewName);
      }
      startBinaryBlock();
    } else if (line === 'Binary files differ') {
      // A combined diff of a binary file, such as one in a merge conflict, names no files here.
      currentFile.isBinary = true;
      startBinaryBlock();
    } else if (binaryDiff.test(line)) {
      currentFile.isBinary = true;
      startBinaryBlock(line);
    } else if ((values = similarityIndex.exec(line))) {
      currentFile.unchangedPercentage = parseInt(values[1], 10);
    } else if ((values = dissimilarityIndex.exec(line))) {
      currentFile.changedPercentage = parseInt(values[1], 10);
    } else if ((values = index.exec(line))) {
      currentFile.checksumBefore = values[1];
      currentFile.checksumAfter = values[2];
      if (values[3]) currentFile.mode = values[3];
    } else if ((values = combinedIndex.exec(line))) {
      // index <parent>,<parent>[,<parent>...]..<result>
      currentFile.checksumBefore = values[1].split(',');
      currentFile.checksumAfter = values[2];
    } else if ((values = combinedMode.exec(line))) {
      // mode <parent>,<parent>[,<parent>...]..<result>
      currentFile.oldMode = values[1].split(',');
      currentFile.newMode = values[2];
    } else if ((values = combinedNewFile.exec(line))) {
      currentFile.newFileMode = values[1];
      currentFile.isNew = true;
    } else if ((values = combinedDeletedFile.exec(line))) {
      currentFile.deletedFileMode = values[1];
      currentFile.isDeleted = true;
    }
  });

  saveBlock();
  saveFile();

  return files;
}
