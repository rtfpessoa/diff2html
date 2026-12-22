/**
 * Splits the file names out of diff header lines in linear time. Regular expressions with two greedy name groups
 * backtrack over every separator, which takes quadratic time on a long crafted line, so these scans pick the same
 * names those expressions picked without retrying each split.
 */

const quotedAtStart = /^"(?:[^"\\]|\\.)*"/;
const wholeQuoted = /^"(?:[^"\\]|\\.)*"$/;
const lineTerminator = /[\n\r\u2028\u2029]/;

interface NamePattern {
  /** Whether an unquoted name needs a git prefix such as `a/` before its first character */
  prefixed: boolean;
  /** Whether `/dev/null` is a name, as git writes for a file that is added or deleted */
  devNull?: boolean;
}

/** An unquoted name: `[a-ciow]/[^"]+` when prefixed, `[^"]+` otherwise. `from` and `to` bound it in `text`. */
function isUnquotedName(text: string, from: number, to: number, { prefixed, devNull }: NamePattern): boolean {
  if (devNull && to - from === 9 && text.startsWith('/dev/null', from)) return true;
  if (!prefixed) return to > from;
  return to - from > 2 && 'abciow'.includes(text[from]) && text[from + 1] === '/';
}

function isName(name: string, pattern: NamePattern): boolean {
  return wholeQuoted.test(name) || (!name.includes('"') && isUnquotedName(name, 0, name.length, pattern));
}

/**
 * The names in `<name><separator><name>`, as `^(quoted|unquoted)<separator>(quoted|unquoted)$` captures them: an
 * unquoted first name takes the last separator that leaves two valid names.
 */
function splitNames(names: string, separator: string, pattern: NamePattern): [string, string] | null {
  if (names.startsWith('"')) {
    const first = quotedAtStart.exec(names)?.[0];
    if (first === undefined || !names.startsWith(separator, first.length)) return null;
    const second = names.slice(first.length + separator.length);
    return isName(second, pattern) ? [first, second] : null;
  }

  // An unquoted name has no quote, so the first quote starts a quoted second name.
  const quote = names.indexOf('"');
  if (quote !== -1) {
    const firstEnd = quote - separator.length;
    if (firstEnd < 0 || !names.startsWith(separator, firstEnd)) return null;
    const second = names.slice(quote);
    return isUnquotedName(names, 0, firstEnd, pattern) && wholeQuoted.test(second)
      ? [names.slice(0, firstEnd), second]
      : null;
  }

  for (let at = names.lastIndexOf(separator); at !== -1; at = at > 0 ? names.lastIndexOf(separator, at - 1) : -1) {
    if (isUnquotedName(names, at + separator.length, names.length, pattern) && isUnquotedName(names, 0, at, pattern)) {
      return [names.slice(0, at), names.slice(at + separator.length)];
    }
  }
  return null;
}

/**
 * The names of `diff --git <name> <name>`. Git writes the same path on both sides, except for a rename, a copy or
 * `--no-index`, which tells a space in a name from the separator; other lines split into names that are quoted or have a
 * git prefix.
 */
export function splitGitDiffStart(line: string, prefixes: GitPrefixes = {}): [string, string] | null {
  const start = 'diff --git ';
  if (!line.startsWith(start)) return null;
  const names = line.slice(start.length);
  const samePath = names.includes('"')
    ? null
    : (splitConfiguredPrefixes(names, ' ', prefixes) ?? splitSamePath(names, ' '));
  return samePath ?? splitNames(names, ' ', { prefixed: true });
}

function binaryFilesNames(line: string): string | null {
  const start = 'Binary files ';
  const end = ' differ';
  return line.startsWith(start) && line.endsWith(end) && line.length >= start.length + end.length
    ? line.slice(start.length, line.length - end.length)
    : null;
}

const binarySeparator = ' and ';
const devNull = '/dev/null';
const gitPrefixLength = 2;

/** The names of `Binary files <name> and <name> differ`, each quoted or with a git prefix when `prefixed` */
export function splitBinaryFiles(line: string, prefixed: boolean): [string, string] | null {
  const names = binaryFilesNames(line);
  return names === null ? null : splitNames(names, binarySeparator, { prefixed });
}

/** The prefixes a git diff was written with when not git's own, as `--src-prefix` and `--dst-prefix` set them */
export interface GitPrefixes {
  srcPrefix?: string;
  dstPrefix?: string;
}

function isGitPrefix(text: string, at: number): boolean {
  return 'abciow'.includes(text[at]) && text[at + 1] === '/';
}

/** Removes a git prefix such as `a/` from an unquoted name */
function stripGitPrefix(name: string): string {
  return name.length > gitPrefixLength && isGitPrefix(name, 0) ? name.slice(gitPrefixLength) : name;
}

function hasPrefix(text: string, at: number, prefix: string | undefined): boolean {
  return prefix ? text.startsWith(prefix, at) : isGitPrefix(text, at);
}

/** Splits `<src><path><separator><dst><path>`, each prefix the configured one or, when not configured, a git prefix */
function splitConfiguredPrefixes(
  names: string,
  separator: string,
  { srcPrefix, dstPrefix }: GitPrefixes,
): [string, string] | null {
  if (!srcPrefix && !dstPrefix) return null;
  const srcLength = srcPrefix ? srcPrefix.length : gitPrefixLength;
  const dstLength = dstPrefix ? dstPrefix.length : gitPrefixLength;
  const pathLength = (names.length - separator.length - srcLength - dstLength) / 2;
  if (!Number.isInteger(pathLength) || pathLength <= 0) return null;

  const separatorAt = srcLength + pathLength;
  const dstAt = separatorAt + separator.length;
  if (!hasPrefix(names, 0, srcPrefix) || !names.startsWith(separator, separatorAt)) return null;
  if (!hasPrefix(names, dstAt, dstPrefix)) return null;
  if (names.slice(srcLength, separatorAt) !== names.slice(dstAt + dstLength)) return null;
  return [names.slice(0, separatorAt), names.slice(dstAt)];
}

/** Splits names around the only separator that leaves the same path on both sides, when both prefixes are as long */
function splitSamePath(names: string, separator: string): [string, string] | null {
  const middle = (names.length - separator.length) / 2;
  if (!Number.isInteger(middle) || !names.startsWith(separator, middle)) return null;
  const [oldName, newName] = [names.slice(0, middle), names.slice(middle + separator.length)];
  return stripGitPrefix(oldName) === stripGitPrefix(newName) ? [oldName, newName] : null;
}

/** Splits unquoted git names where one side is `/dev/null`, or both sides are the same path, so ` and ` in it is kept */
function splitGitBinaryNames(names: string, prefixes: GitPrefixes): [string, string] | null {
  if (names.startsWith(devNull + binarySeparator)) {
    return [devNull, names.slice(devNull.length + binarySeparator.length)];
  }
  if (names.endsWith(binarySeparator + devNull)) {
    return [names.slice(0, -(binarySeparator.length + devNull.length)), devNull];
  }
  return splitConfiguredPrefixes(names, binarySeparator, prefixes) ?? splitSamePath(names, binarySeparator);
}

/**
 * The names of a git `Binary files <name> and <name> differ` line. Git writes `/dev/null` at one end or the same path
 * on both sides, which tells a ` and ` in a name from the separator; other lines split as `splitBinaryFiles` does.
 */
export function splitGitBinaryFiles(line: string, prefixes: GitPrefixes): [string, string] | null {
  const names = binaryFilesNames(line);
  if (names === null) return null;
  const gitNames = names.includes('"') ? null : splitGitBinaryNames(names, prefixes);
  return (
    gitNames ??
    splitNames(names, binarySeparator, { prefixed: true, devNull: true }) ??
    splitNames(names, binarySeparator, { prefixed: false, devNull: true })
  );
}

/** For each position, the length of the longest common prefix of `text` and the text from that position */
function zFunction(text: string): number[] {
  const z = new Array<number>(text.length).fill(0);
  let left = 0;
  let right = 0;
  for (let i = 1; i < text.length; i++) {
    if (i < right) z[i] = Math.min(right - i, z[i - left]);
    while (i + z[i] < text.length && text[z[i]] === text[i + z[i]]) z[i]++;
    if (i + z[i] > right) {
      left = i;
      right = i + z[i];
    }
  }
  return z;
}

/**
 * `diff -r` writes `Binary files DIR1/path and DIR2/path differ` unquoted, so a path can contain " and ".
 * Both sides end with the same relative path, so split where the two names share the longest suffix, the last such
 * split on a tie. The common suffix of the text before each split and the whole text comes from one Z-function pass
 * over the reversed text.
 */
export function splitUnixBinaryFilenames(line: string): [string, string] | null {
  const names = binaryFilesNames(line);
  if (names === null || names.length === 0 || lineTerminator.test(names)) return null;

  const separator = ' and ';
  // Reverse UTF-16 code units, as the names are compared by index.
  const z = zFunction(names.split('').reverse().join(''));
  let best: [string, string] | null = null;
  let bestSuffix = -1;
  for (let at = names.indexOf(separator); at !== -1; at = names.indexOf(separator, at + 1)) {
    const newNameLength = names.length - at - separator.length;
    const shared = at === 0 ? 0 : z[names.length - at];
    const suffix = Math.min(shared, at, newNameLength);
    if (suffix >= bestSuffix) {
      best = [names.slice(0, at), names.slice(at + separator.length)];
      bestSuffix = suffix;
    }
  }
  return best;
}

const timestampAfterSpace = /\s\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d+)? [+-]\d{4}/g;
const whitespace = /\s/;

/**
 * Removes a GNU timestamp, e.g. ` 2016-10-25 11:37:14.000000000 +0200`, with the whitespace before it and everything
 * after it, as `path.replace(/\s+<timestamp>.*$/, '')` does. That expression retries `\s+` from every position of a
 * long whitespace run, so this finds the first timestamp after a whitespace character and then the start of its run.
 */
export function stripTimestamp(path: string): string {
  // `.*$` cannot cross a line terminator, so the timestamp must start after the last one.
  let lastTerminator = -1;
  for (let i = path.length - 1; i >= 0; i--) {
    if (lineTerminator.test(path[i])) {
      lastTerminator = i;
      break;
    }
  }
  timestampAfterSpace.lastIndex = Math.max(0, lastTerminator);
  const match = timestampAfterSpace.exec(path);
  if (match === null) return path;
  let start = match.index;
  while (start > 0 && whitespace.test(path[start - 1])) start--;
  return path.slice(0, start);
}
