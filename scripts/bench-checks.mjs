import assert from 'node:assert/strict';
import { test } from 'node:test';

import { compare, defaults, median, parseArguments } from './bench/bench.mjs';
import { buildInput, inputNames, seededRandom } from './bench/inputs.mjs';

test('should build the same input for the same seed', () => {
  assert.equal(buildInput('lf', { files: 3, hunks: 2 }), buildInput('lf', { files: 3, hunks: 2 }));
  assert.notEqual(buildInput('lf', { files: 3, hunks: 2, seed: 1 }), buildInput('lf', { files: 3, hunks: 2, seed: 2 }));
});

test('should give the same random sequence for the same seed', () => {
  const first = seededRandom(7);
  const second = seededRandom(7);
  for (let i = 0; i < 5; i++) assert.equal(first(), second());
});

test('should use the line endings of each input', () => {
  const options = { files: 2, hunks: 2 };
  const lf = buildInput('lf', options);
  const crlf = buildInput('crlf', options);
  const mixed = buildInput('mixed', options);

  assert.ok(!lf.includes('\r'));
  assert.equal(crlf, lf.replace(/\n/g, '\r\n'));
  assert.match(mixed, /^diff --git [^\r\n]+\n/);
  assert.match(mixed, /\n[-+ ][^\r\n]*\r\n/);
  assert.doesNotMatch(mixed, /@@[^\r\n]*\r\n/);
});

test('should build a long carriage return run', () => {
  assert.match(buildInput('cr-run'), /\+a\r{20000}b\n$/);
});

test('should build every listed input and reject unknown ones', () => {
  inputNames.forEach(name => assert.ok(buildInput(name, { files: 1, hunks: 1 }).length > 0));
  assert.throws(() => buildInput('nope'), /Unknown benchmark input: nope/);
});

test('should take the median of unsorted values', () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.throws(() => median([]), /No values/);
});

test('should flag only slowdowns above both the threshold and the noise floor', () => {
  assert.equal(compare(100, 114, 0.15).regressed, false);
  assert.equal(compare(100, 116, 0.15).regressed, true);
  assert.equal(compare(4, 5.9, 0.15).regressed, false);
  assert.equal(compare(100, 60, 0.15).regressed, false);
});

test('should read options and reject invalid ones', () => {
  assert.deepEqual(parseArguments([]), defaults);
  assert.deepEqual(parseArguments(['--base', 'HEAD~1', '--threshold', '0.2', '--rounds', '5']), {
    base: 'HEAD~1',
    threshold: 0.2,
    rounds: 5,
  });
  assert.throws(() => parseArguments(['--base']), /Missing value for --base/);
  assert.throws(() => parseArguments(['--nope', '1']), /Unknown option: --nope/);
  assert.throws(() => parseArguments(['--threshold', 'x']), /--threshold must be a fraction/);
  assert.throws(() => parseArguments(['--rounds', '0']), /--rounds must be a positive integer/);
});
