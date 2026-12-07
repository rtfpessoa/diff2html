// Deterministic diffs for the benchmark: the same seed always gives the same input, on every machine.

const words = [
  'const',
  'return',
  'function',
  'value',
  'index',
  'line',
  'render',
  'parse',
  'file',
  'block',
  'if',
  'else',
  'for',
  'new',
  'string',
  'number',
  'this',
  'config',
  'result',
  'length',
  '=',
  '===',
  '(',
  ')',
  '{',
  '}',
  ';',
  '+',
  '.',
];

/** Small seeded generator (mulberry32), so inputs do not depend on Math.random */
export function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function codeLine(random) {
  const indent = '  '.repeat(Math.floor(random() * 4));
  const count = 2 + Math.floor(random() * 10);
  const parts = [];
  for (let i = 0; i < count; i++) parts.push(words[Math.floor(random() * words.length)]);
  return indent + parts.join(' ');
}

function hunkLines(random, size) {
  const lines = [];
  let oldCount = 0;
  let newCount = 0;
  for (let i = 0; i < size; i++) {
    const kind = random();
    if (kind < 0.6) {
      lines.push(' ' + codeLine(random));
      oldCount++;
      newCount++;
    } else if (kind < 0.8) {
      lines.push('-' + codeLine(random));
      oldCount++;
    } else {
      lines.push('+' + codeLine(random));
      newCount++;
    }
  }
  return { lines, oldCount, newCount };
}

/**
 * A git diff with @files files of @hunks hunks each, as lines without line endings. Content lines are marked so a
 * line ending variant can treat them apart from headers.
 */
function diffLines(random, files, hunks) {
  const lines = [];
  for (let file = 0; file < files; file++) {
    const name = `src/module-${file}/file-${file}.ts`;
    lines.push(
      { text: `diff --git a/${name} b/${name}` },
      { text: `index ${(1000000 + file).toString(16)}..${(2000000 + file).toString(16)} 100644` },
      { text: `--- a/${name}` },
      { text: `+++ b/${name}` },
    );
    let start = 1;
    for (let hunk = 0; hunk < hunks; hunk++) {
      const { lines: body, oldCount, newCount } = hunkLines(random, 10 + Math.floor(random() * 30));
      lines.push({ text: `@@ -${start},${oldCount} +${start},${newCount} @@` });
      body.forEach(text => lines.push({ text, content: true }));
      start += oldCount + 20;
    }
  }
  return lines;
}

const lineEndings = {
  lf: () => '\n',
  crlf: () => '\r\n',
  // Windows files in a unix diff: content lines end with CRLF, headers with LF.
  mixed: line => (line.content ? '\r\n' : '\n'),
};

/** Names of the inputs the benchmark runs */
export const inputNames = ['lf', 'crlf', 'mixed', 'cr-run'];

const carriageReturnRun = 20000;

/** Builds the input @name. Sizes are picked so a full benchmark stays around a minute. */
export function buildInput(name, { files = 400, hunks = 8, seed = 1 } = {}) {
  if (name === 'cr-run') {
    return `--- a/t\n+++ b/t\n@@ -1 +1 @@\n-a\n+a${'\r'.repeat(carriageReturnRun)}b\n`;
  }
  const lineEnding = lineEndings[name];
  if (!lineEnding) throw new Error(`Unknown benchmark input: ${name}`);
  return diffLines(seededRandom(seed), files, hunks)
    .map(line => line.text + lineEnding(line))
    .join('');
}
