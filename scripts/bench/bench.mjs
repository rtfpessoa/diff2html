// Compares the speed of the working tree with a baseline git ref, on large generated diffs, and exits with 1 when the
// working tree is slower than the baseline by more than the threshold.
// usage: node scripts/bench/bench.mjs [--base <ref>] [--threshold <fraction>] [--rounds <n>]
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { inputNames } from './inputs.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const cacheDirectory = join(root, 'node_modules', '.cache', 'diff2html-bench');
const binary = name => join(root, 'node_modules', '.bin', name);
const operations = ['parse', 'html'];

/** Runs per round. The carriage return run is short on purpose: it guards against quadratic splits. */
const runsPerRound = { parse: 10, html: 3 };
const carriageReturnRunRuns = 3;

/** Differences below this many ms are noise for any input. */
const noiseFloorMs = 2;

export const defaults = { base: 'origin/master', threshold: 0.15, rounds: 3 };

export function parseArguments(argv) {
  const options = { ...defaults };
  for (let index = 0; index < argv.length; index += 2) {
    const [flag, value] = [argv[index], argv[index + 1]];
    if (value === undefined) throw new Error(`Missing value for ${flag}`);
    if (flag === '--base') options.base = value;
    else if (flag === '--threshold') options.threshold = Number(value);
    else if (flag === '--rounds') options.rounds = Number(value);
    else throw new Error(`Unknown option: ${flag}`);
  }
  if (!(options.threshold >= 0)) throw new Error('--threshold must be a fraction, such as 0.15');
  if (!Number.isInteger(options.rounds) || options.rounds < 1) throw new Error('--rounds must be a positive integer');
  return options;
}

export function median(values) {
  if (values.length === 0) throw new Error('No values to take the median of');
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

/** A result regresses when it is slower than the baseline by more than both the threshold and the noise floor. */
export function compare(baselineMs, candidateMs, threshold) {
  const ratio = candidateMs / baselineMs;
  return { ratio, regressed: candidateMs - baselineMs > noiseFloorMs && ratio > 1 + threshold };
}

function buildLib(sourceDirectory, outDirectory) {
  const templates = execFileSync(
    binary('ts-node'),
    [
      join(sourceDirectory, 'scripts', 'hulk.ts'),
      '--wrapper',
      'ts',
      '--variable',
      'defaultTemplates',
      join(sourceDirectory, 'src', 'templates', '*.mustache'),
    ],
    { cwd: root, encoding: 'utf8' },
  );
  writeFileSync(join(sourceDirectory, 'src', 'diff2html-templates.ts'), templates);
  rmSync(outDirectory, { recursive: true, force: true });
  execFileSync(
    binary('tsc'),
    ['-p', join(sourceDirectory, 'tsconfig.json'), '--rootDir', join(sourceDirectory, 'src'), '--outDir', outDirectory],
    { cwd: root, stdio: 'inherit' },
  );
  return join(outDirectory, 'diff2html.js');
}

function resolveCommit(ref) {
  try {
    return execFileSync('git', ['rev-parse', '--verify', `${ref}^{commit}`], { cwd: root, encoding: 'utf8' }).trim();
  } catch {
    throw new Error(`Baseline ref ${ref} not found. Run git fetch, or pass --base <ref>.`);
  }
}

/** Builds the baseline once per commit and keeps it in the cache. */
function buildBaseline(ref) {
  const commit = resolveCommit(ref);
  const directory = join(cacheDirectory, commit);
  const entry = join(directory, 'lib', 'diff2html.js');
  const done = join(directory, '.built');
  if (existsSync(done)) return { commit, entry };

  rmSync(directory, { recursive: true, force: true });
  mkdirSync(directory, { recursive: true });
  const archive = execFileSync(
    'git',
    ['archive', '--format=tar', commit, 'src', 'scripts', 'typings', 'tsconfig.json'],
    {
      cwd: root,
      maxBuffer: 256 * 1024 * 1024,
    },
  );
  execFileSync('tar', ['-x', '-C', directory], { input: archive });
  buildLib(directory, join(directory, 'lib'));
  writeFileSync(done, '');
  return { commit, entry };
}

function time(entry, input, operation, runs) {
  const output = execFileSync(
    process.execPath,
    ['--expose-gc', join(root, 'scripts', 'bench', 'worker.mjs'), entry, input, operation, String(runs)],
    { cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 },
  );
  return JSON.parse(output).median;
}

/** Alternates the builds round after round, so a slow moment of the machine hits both of them. */
function measure(baselineEntry, candidateEntry, input, operation, rounds) {
  const runs = input === 'cr-run' ? carriageReturnRunRuns : runsPerRound[operation];
  const baseline = [];
  const candidate = [];
  for (let round = 0; round < rounds; round++) {
    const order = round % 2 === 0 ? ['baseline', 'candidate'] : ['candidate', 'baseline'];
    for (const build of order) {
      if (build === 'baseline') baseline.push(time(baselineEntry, input, operation, runs));
      else candidate.push(time(candidateEntry, input, operation, runs));
    }
  }
  return { baselineMs: median(baseline), candidateMs: median(candidate) };
}

function main() {
  const options = parseArguments(process.argv.slice(2));
  console.log(`Building baseline ${options.base} and the working tree...`);
  const baseline = buildBaseline(options.base);
  const candidateEntry = buildLib(root, join(cacheDirectory, 'worktree', 'lib'));

  console.log(`\nbaseline ${options.base} (${baseline.commit.slice(0, 7)}) vs working tree, median ms`);
  console.log(`${'input'.padEnd(8)} ${'op'.padEnd(6)} ${'baseline'.padStart(10)} ${'current'.padStart(10)}   change`);
  const regressions = [];
  for (const input of inputNames) {
    for (const operation of operations) {
      const { baselineMs, candidateMs } = measure(baseline.entry, candidateEntry, input, operation, options.rounds);
      const { ratio, regressed } = compare(baselineMs, candidateMs, options.threshold);
      const change = `${ratio >= 1 ? '+' : ''}${((ratio - 1) * 100).toFixed(1)}%`;
      console.log(
        `${input.padEnd(8)} ${operation.padEnd(6)} ${baselineMs.toFixed(1).padStart(10)} ${candidateMs
          .toFixed(1)
          .padStart(10)}   ${change}${regressed ? '  REGRESSION' : ''}`,
      );
      if (regressed) regressions.push(`${input} ${operation}`);
    }
  }

  if (regressions.length > 0) {
    console.error(
      `\nSlower than ${options.base} by more than ${options.threshold * 100}%: ${regressions.join(', ')}. ` +
        'Run it again to rule out noise: npm run bench',
    );
    process.exit(1);
  }
  console.log(`\nNo regression above ${options.threshold * 100}% against ${options.base}.`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(2);
  }
}
