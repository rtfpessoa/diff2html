import * as jsDiff from 'diff';

import { unifyPath, hashCode } from './utils';
import * as rematch from './rematch';
import {
  ColorSchemeType,
  DiffFile,
  DiffFileName,
  DiffLineParts,
  DiffStyleType,
  LineMatchingType,
  LineType,
} from './types';

export type CSSLineClass =
  'd2h-ins' | 'd2h-del' | 'd2h-cntx' | 'd2h-info' | 'd2h-ins d2h-change' | 'd2h-del d2h-change';

export const CSSLineClass: { [_: string]: CSSLineClass } = {
  INSERTS: 'd2h-ins',
  DELETES: 'd2h-del',
  CONTEXT: 'd2h-cntx',
  INFO: 'd2h-info',
  INSERT_CHANGES: 'd2h-ins d2h-change',
  DELETE_CHANGES: 'd2h-del d2h-change',
};

export type HighlightedLines = {
  oldLine: {
    prefix: string;
    content: string;
  };
  newLine: {
    prefix: string;
    content: string;
  };
};

export interface RenderConfig {
  matching?: LineMatchingType;
  matchWordsThreshold?: number;
  maxLineLengthHighlight?: number;
  maxEditLengthHighlight?: number;
  highlightBudget?: number;
  diffStyle?: DiffStyleType;
  colorScheme?: ColorSchemeType;
  wrapLines?: boolean;
  showInvisibles?: boolean;
  diffTooBigMessage?: (fileIndex: number, file: DiffFile) => string;
}

export const defaultRenderConfig = {
  matching: LineMatchingType.NONE,
  matchWordsThreshold: 0.25,
  maxLineLengthHighlight: 10000,
  maxEditLengthHighlight: 1000,
  highlightBudget: undefined as number | undefined,
  diffStyle: DiffStyleType.WORD,
  colorScheme: ColorSchemeType.LIGHT,
  wrapLines: false,
  showInvisibles: false,
};

const separator = '/';
const distance = rematch.newDistanceFn((change: jsDiff.Change) => change.value);
const matcher = rematch.newMatcherFn(distance);

function isDevNullName(name: string): boolean {
  return name === '/dev/null' || name === 'dev/null';
}

function removeInsElements(line: string): string {
  return line.replace(/(<ins[^>]*>([\s\S]*?)<\/ins>)/g, '');
}

function removeDelElements(line: string): string {
  return line.replace(/(<del[^>]*>([\s\S]*?)<\/del>)/g, '');
}

/**
 * Convert from LineType to CSSLineClass
 */
export function toCSSClass(lineType: LineType): CSSLineClass {
  switch (lineType) {
    case LineType.CONTEXT:
      return CSSLineClass.CONTEXT;
    case LineType.INSERT:
      return CSSLineClass.INSERTS;
    case LineType.DELETE:
      return CSSLineClass.DELETES;
  }
}

export function colorSchemeToCss(colorScheme: ColorSchemeType): string {
  switch (colorScheme) {
    case ColorSchemeType.DARK:
      return 'd2h-dark-color-scheme';
    case ColorSchemeType.AUTO:
      return 'd2h-auto-color-scheme';
    case ColorSchemeType.LIGHT:
    default:
      return 'd2h-light-color-scheme';
  }
}

/**
 * Prefix length of the hunk lines in the diff
 */
function prefixLength(isCombined: boolean, parentCount?: number): number {
  // A DiffFile can come from JSON, where the count may be missing or null.
  return isCombined ? (parentCount ?? 2) : 1;
}

const htmlEntities: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#x27;',
  '/': '&#x2F;',
};
const htmlSpecialCharacter = /[&<>"'/]/;
const htmlSpecialCharacters = /[&<>"'/]/g;

/**
 * Escapes all required characters for safe HTML rendering
 */
// TODO: Test this method inside deconstructLine since it should not be used anywhere else
export function escapeForHtml(str: string): string {
  return htmlSpecialCharacter.test(str)
    ? str.replace(htmlSpecialCharacters, character => htmlEntities[character])
    : str;
}

// eslint-disable-next-line no-control-regex -- control characters are what this matches
const invisibleCharacters = /[\u0000-\u0008\u000a-\u001f\u007f]/g;
const controlPicturesStart = 0x2400;
const deletePicture = '\u2421';

/**
 * Replaces control characters, except tab, in escaped line content with visible Unicode control pictures
 */
export function markInvisibles(content: string): string {
  return content.replace(invisibleCharacters, character => {
    const code = character.charCodeAt(0);
    const picture = code === 0x7f ? deletePicture : String.fromCharCode(controlPicturesStart + code);
    return `<span class="d2h-invisible">${picture}</span>`;
  });
}

/**
 * Prepares escaped line content for the page. Without `showInvisibles`, carriage returns kept from the diff are dropped,
 * because browsers turn a raw carriage return into a line break when they parse the HTML, and so are the word
 * highlights left empty once they are gone.
 */
export function renderLineContent(content: string, showInvisibles?: boolean): string {
  if (showInvisibles) return markInvisibles(content);
  if (!content.includes('\r')) return content;
  return content.replace(/\r/g, '').replace(/<(ins|del)[^>]*><\/\1>/g, '');
}

export function prepareNoNewlineMarker(marker: string): DiffLineParts & { type: CSSLineClass } {
  return { ...deconstructLine(marker, false), type: CSSLineClass.CONTEXT };
}

/**
 * Deconstructs diff @line by separating the content from the prefix type
 */
export function deconstructLine(line: string, isCombined: boolean, escape = true, parentCount?: number): DiffLineParts {
  const indexToSplit = prefixLength(isCombined, parentCount);
  return {
    prefix: line.substring(0, indexToSplit),
    content: escape ? escapeForHtml(line.substring(indexToSplit)) : line.substring(indexToSplit),
  };
}

/**
 * Generates pretty filename diffs
 *
 *   e.g.:
 *     1. file = { oldName: "my/path/to/file.js", newName: "my/path/to/new-file.js" }
 *        returns "my/path/to/{file.js → new-file.js}"
 *     2. file = { oldName: "my/path/to/file.js", newName: "very/new/path/to/new-file.js" }
 *        returns "my/path/to/file.js → very/new/path/to/new-file.js"
 *     3. file = { oldName: "my/path/to/file.js", newName: "my/path/for/file.js" }
 *        returns "my/path/{to → for}/file.js"
 */
export function filenameDiff(file: DiffFileName): string {
  // TODO: Move unify path to parsing
  const oldFilename = unifyPath(file.oldName);
  const newFilename = unifyPath(file.newName);

  if (oldFilename !== newFilename && !isDevNullName(oldFilename) && !isDevNullName(newFilename)) {
    const prefixPaths = [];
    const suffixPaths = [];

    const oldFilenameParts = oldFilename.split(separator);
    const newFilenameParts = newFilename.split(separator);

    const oldFilenamePartsSize = oldFilenameParts.length;
    const newFilenamePartsSize = newFilenameParts.length;

    let i = 0;
    let j = oldFilenamePartsSize - 1;
    let k = newFilenamePartsSize - 1;

    while (i < j && i < k) {
      if (oldFilenameParts[i] === newFilenameParts[i]) {
        prefixPaths.push(newFilenameParts[i]);
        i += 1;
      } else {
        break;
      }
    }

    while (j > i && k > i) {
      if (oldFilenameParts[j] === newFilenameParts[k]) {
        suffixPaths.unshift(newFilenameParts[k]);
        j -= 1;
        k -= 1;
      } else {
        break;
      }
    }

    const finalPrefix = prefixPaths.join(separator);
    const finalSuffix = suffixPaths.join(separator);

    const oldRemainingPath = oldFilenameParts.slice(i, j + 1).join(separator);
    const newRemainingPath = newFilenameParts.slice(i, k + 1).join(separator);

    if (finalPrefix.length && finalSuffix.length) {
      return (
        finalPrefix + separator + '{' + oldRemainingPath + ' → ' + newRemainingPath + '}' + separator + finalSuffix
      );
    } else if (finalPrefix.length) {
      return finalPrefix + separator + '{' + oldRemainingPath + ' → ' + newRemainingPath + '}';
    } else if (finalSuffix.length) {
      return '{' + oldRemainingPath + ' → ' + newRemainingPath + '}' + separator + finalSuffix;
    }

    return oldFilename + ' → ' + newFilename;
  } else if (!isDevNullName(newFilename)) {
    return newFilename;
  } else {
    return oldFilename;
  }
}

/** The last path component of the name that @file has now, or had before it was deleted. */
function getBasename(file: DiffFileName): string {
  const name = isDevNullName(file.newName) ? file.oldName : file.newName;
  return name.slice(Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\')) + 1);
}

/**
 * @file with what the highlighter looks up in `language`: its extension, or its whole name when it has none, as with
 * `Makefile`. The parsed data has no `language` for such a file, unless its old name had an extension.
 */
export function withLanguageName(file: DiffFile): DiffFile {
  const basename = getBasename(file);
  // The one common name with an extension that says nothing about its language.
  if (basename === 'CMakeLists.txt') return { ...file, language: 'cmake' };
  return file.language ? file : { ...file, language: basename };
}

/**
 * Generates a unique string numerical identifier based on the names of the file diff
 */
export function getHtmlId(file: DiffFileName): string {
  return `d2h-${hashCode(filenameDiff(file)).toString().slice(-6)}`;
}

/**
 * The html id of each file, where a repeated id gets a number, so the file list links to the right one. The same file
 * comes more than once in a diff of several commits, such as from `git log -p`.
 */
export function getHtmlIds(files: DiffFileName[]): string[] {
  const counts = new Map<string, number>();
  return files.map(file => {
    const id = getHtmlId(file);
    const count = (counts.get(id) ?? 0) + 1;
    counts.set(id, count);
    return count === 1 ? id : `${id}-${count}`;
  });
}

/**
 * Selects the correct icon name for the file
 */
export function getFileIcon(file: DiffFile): string {
  if (file.isRename || file.isCopy) return 'file-renamed';
  if (file.isNew) return 'file-added';
  if (file.isDeleted) return 'file-deleted';

  if (file.newName !== file.oldName) {
    const oldFilename = unifyPath(file.oldName);
    const newFilename = unifyPath(file.newName);
    const oldIsDevNull = isDevNullName(oldFilename);
    const newIsDevNull = isDevNullName(newFilename);

    if (oldIsDevNull && !newIsDevNull) return 'file-added';
    if (newIsDevNull && !oldIsDevNull) return 'file-deleted';
    if (!oldIsDevNull && !newIsDevNull && oldFilename !== newFilename) return 'file-renamed';
  }

  return 'file-changed';
}

/** The highlighting work left in one render, counted as tokens in a line pair times the tokens that changed */
export interface HighlightBudget {
  remaining: number;
}

const minimumHighlightBudget = 1e7;
const highlightBudgetPerCharacter = 100;

/**
 * The budget for highlighting the changes in a set of files: `config.highlightBudget`, or by default 100 per character
 * of their lines and at least 10 million. On the history of 13 open source repositories this default leaves every
 * pair highlighted in all but one commit, and it keeps a crafted diff to about 2.5 seconds of highlighting per MB.
 */
export function newHighlightBudget(diffFiles: DiffFile[], config: RenderConfig = {}): HighlightBudget {
  if (config.highlightBudget !== undefined) return { remaining: config.highlightBudget };
  let characters = 0;
  diffFiles.forEach(file =>
    file.blocks.forEach(block => block.lines.forEach(line => (characters += line.content.length + 1))),
  );
  return { remaining: Math.max(minimumHighlightBudget, highlightBudgetPerCharacter * characters) };
}

function unhighlightedLines(line1: DiffLineParts, line2: DiffLineParts): HighlightedLines {
  return {
    oldLine: {
      prefix: line1.prefix,
      content: escapeForHtml(line1.content),
    },
    newLine: {
      prefix: line2.prefix,
      content: escapeForHtml(line2.content),
    },
  };
}

/**
 * The changes between two lines, or undefined when they need more than `maxEditLength` changed tokens. Spends their
 * cost from the budget: the tokens times the changed tokens, or for a pair over the limit, its characters times the
 * limit.
 */
function changesWithin(
  content1: string,
  content2: string,
  diffStyle: DiffStyleType,
  maxEditLength: number,
  budget: HighlightBudget,
): jsDiff.Change[] | undefined {
  const options = { maxEditLength };
  const diff =
    diffStyle === 'char'
      ? jsDiff.diffChars(content1, content2, options)
      : jsDiff.diffWordsWithSpace(content1, content2, options);
  if (diff === undefined) {
    budget.remaining -= (content1.length + content2.length) * maxEditLength;
    return undefined;
  }
  let tokens = 0;
  let changedTokens = 0;
  diff.forEach(part => {
    const count = part.count ?? 0;
    tokens += part.added || part.removed ? count : 2 * count;
    if (part.added || part.removed) changedTokens += count;
  });
  budget.remaining -= tokens * changedTokens;
  return diff;
}

// Like `matchingMaxComparisons` for lines: the matcher compares every removed word with every added word. It applies
// only with a finite budget, so `highlightBudget: Infinity` keeps the output of versions without limits.
const maxWordMatchComparisons = 2500;

const totalLength = (parts: jsDiff.Change[]): number => parts.reduce((length, part) => length + part.value.length, 0);

/**
 * The removed and added words of a line that `matching: 'words'` pairs up as changed words. The matcher computes an
 * edit distance for each removed and added word, so it runs only when the budget covers twice the product of their
 * lengths, the cost of those distances, and, with a finite budget, for up to `maxWordMatchComparisons` pairs.
 */
function matchChangedWords(
  diff: jsDiff.Change[],
  matchWordsThreshold: number,
  budget: HighlightBudget,
): jsDiff.Change[] {
  const removed = diff.filter(element => element.removed);
  const added = diff.filter(element => element.added);
  const cost = 2 * totalLength(added) * totalLength(removed);
  const tooManyWords = Number.isFinite(budget.remaining) && added.length * removed.length > maxWordMatchComparisons;
  if (tooManyWords || cost > budget.remaining) return [];
  budget.remaining -= cost;

  const changedWords: jsDiff.Change[] = [];
  matcher(added, removed).forEach(chunk => {
    if (chunk[0].length === 1 && chunk[1].length === 1) {
      const dist = distance(chunk[0][0], chunk[1][0]);
      if (dist < matchWordsThreshold) {
        changedWords.push(chunk[0][0]);
        changedWords.push(chunk[1][0]);
      }
    }
  });
  return changedWords;
}

/**
 * The HTML of a block header. The parser stores the `diffTooBigMessage` text as the header of a file marked too big,
 * but a DiffFile can come from JSON, so a stored header is always escaped. A too-big file shows the message from the
 * render config instead, as HTML, like the parser did.
 */
export function blockHeaderHtml(header: string, config: RenderConfig, file?: DiffFile, fileIndex = 0): string {
  if (file?.isTooBig && typeof config.diffTooBigMessage === 'function')
    return config.diffTooBigMessage(fileIndex, file);
  return escapeForHtml(header);
}

/**
 * Highlight differences between @diffLine1 and @diffLine2 using <ins> and <del> tags.
 *
 * Lines longer than `maxLineLengthHighlight`, pairs that need more than `maxEditLengthHighlight` changed tokens, and
 * pairs after the budget runs out are shown without highlighting, so a crafted diff cannot keep this busy for long.
 */
export function diffHighlight(
  diffLine1: string,
  diffLine2: string,
  isCombined: boolean,
  config: RenderConfig = {},
  budget: HighlightBudget = { remaining: Infinity },
  parentCount?: number,
): HighlightedLines {
  const { matching, maxLineLengthHighlight, maxEditLengthHighlight, matchWordsThreshold, diffStyle } = {
    ...defaultRenderConfig,
    ...config,
  };

  const line1 = deconstructLine(diffLine1, isCombined, false, parentCount);
  const line2 = deconstructLine(diffLine2, isCombined, false, parentCount);

  if (
    line1.content.length > maxLineLengthHighlight ||
    line2.content.length > maxLineLengthHighlight ||
    budget.remaining <= 0
  ) {
    return unhighlightedLines(line1, line2);
  }

  const diff = changesWithin(line1.content, line2.content, diffStyle, maxEditLengthHighlight, budget);
  if (diff === undefined) return unhighlightedLines(line1, line2);

  const changedWords: jsDiff.Change[] = [];
  if (diffStyle === 'word' && matching === 'words') {
    changedWords.push(...matchChangedWords(diff, matchWordsThreshold, budget));
  }

  const highlightedLine = diff.reduce((highlightedLine, part) => {
    const elemType = part.added ? 'ins' : part.removed ? 'del' : null;
    const addClass = changedWords.indexOf(part) > -1 ? ' class="d2h-change"' : '';
    const escapedValue = escapeForHtml(part.value);

    return elemType !== null
      ? `${highlightedLine}<${elemType}${addClass}>${escapedValue}</${elemType}>`
      : `${highlightedLine}${escapedValue}`;
  }, '');

  return {
    oldLine: {
      prefix: line1.prefix,
      content: removeInsElements(highlightedLine),
    },
    newLine: {
      prefix: line2.prefix,
      content: removeDelElements(highlightedLine),
    },
  };
}
