import { expect, it } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse } from '../diff-parser';

it.each([true, false])('parses filenames with spaces from Git (core.quotePath=%s)', quotePath => {
  const cwd = mkdtempSync(join(tmpdir(), 'diff2html-git-'));
  const filenames = ['plain space.js', 'ünï space.txt'];

  try {
    mkdirSync(join(cwd, 'before'));
    mkdirSync(join(cwd, 'after'));
    for (const name of filenames) {
      writeFileSync(join(cwd, 'before', name), 'before\n');
      writeFileSync(join(cwd, 'after', name), 'after\n');
    }

    const result = spawnSync(
      'git',
      [
        '-c',
        `core.quotePath=${quotePath}`,
        'diff',
        '--no-index',
        '--no-color',
        '--no-ext-diff',
        '--no-textconv',
        '--src-prefix=a/',
        '--dst-prefix=b/',
        '--',
        'before',
        'after',
      ],
      { cwd, encoding: 'utf8' },
    );
    if (result.error) throw result.error;
    expect(result.status).toBe(1); // Git found differences.

    expect(parse(result.stdout).map(({ oldName, newName, language }) => [oldName, newName, language])).toEqual([
      ['before/plain space.js', 'after/plain space.js', 'js'],
      ['before/ünï space.txt', 'after/ünï space.txt', 'txt'],
    ]);
  } finally {
    rmSync(cwd, { force: true, recursive: true });
  }
});

it.each(['rename', 'copy'])('uses Git %s metadata when only the next file has a hunk', operation => {
  const cwd = mkdtempSync(join(tmpdir(), 'diff2html-git-'));
  const git = (...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' });
  const oldName = 'a-old.txt';
  const newName = 'a b/new.txt'; // Git does not quote this path; ` b/` makes its diff header ambiguous.
  const content = 'unchanged contents\n';

  try {
    git('init', '--quiet');
    writeFileSync(join(cwd, oldName), content);
    writeFileSync(join(cwd, 'z-text.txt'), 'before\n');
    git('add', '--all');
    const base = git('write-tree').trim();

    mkdirSync(join(cwd, 'a b'));
    if (operation === 'rename') git('mv', oldName, newName);
    else writeFileSync(join(cwd, newName), content);
    writeFileSync(join(cwd, 'z-text.txt'), 'after\n');
    git('add', '--all');

    const diff = git(
      'diff',
      '--cached',
      '--find-renames',
      '--find-copies-harder',
      '--src-prefix=a/',
      '--dst-prefix=b/',
      '--no-color',
      '--no-ext-diff',
      '--no-textconv',
      base,
    );
    expect(diff).toContain(`${operation} from ${oldName}\n${operation} to ${newName}\n`);
    expect(parse(diff).map(({ oldName, newName }) => [oldName, newName])).toEqual([
      [oldName, newName],
      ['z-text.txt', 'z-text.txt'],
    ]);
  } finally {
    rmSync(cwd, { force: true, recursive: true });
  }
});

it.each([
  { args: ['--src-prefix=a/', '--dst-prefix=b/'], config: {} },
  { args: ['--no-prefix'], config: {} },
  { args: ['--src-prefix=old/', '--dst-prefix=new/'], config: { srcPrefix: 'old/', dstPrefix: 'new/' } },
  { args: ['--src-prefix=a/repo/', '--dst-prefix=b/repo/'], config: { srcPrefix: 'a/repo/', dstPrefix: 'b/repo/' } },
  { args: ['--src-prefix=old/', '--dst-prefix='], config: { srcPrefix: 'old/', dstPrefix: '' } },
  { args: ['--src-prefix=', '--dst-prefix=new/'], config: { srcPrefix: '', dstPrefix: 'new/' } },
  { args: ['--src-prefix=a/', '--dst-prefix='], config: {} },
])('names files from git diff $args', ({ args, config }) => {
  const cwd = mkdtempSync(join(tmpdir(), 'diff2html-git-'));
  const git = (...gitArgs: string[]) => execFileSync('git', gitArgs, { cwd, encoding: 'utf8' });

  try {
    git('init', '--quiet');
    mkdirSync(join(cwd, 'x b'));
    writeFileSync(join(cwd, 'x b/run me.sh'), 'echo\n');
    writeFileSync(join(cwd, 'my x.bin'), '\0old');
    writeFileSync(join(cwd, 'edited.txt'), 'old\n');
    git('add', '--all');
    const base = git('write-tree').trim();

    git('update-index', '--chmod=+x', 'x b/run me.sh');
    writeFileSync(join(cwd, 'empty.txt'), '');
    writeFileSync(join(cwd, 'my x.bin'), '\0new');
    writeFileSync(join(cwd, 'edited.txt'), 'new\n');
    git('add', 'empty.txt', 'my x.bin', 'edited.txt');

    const diff = git('diff', '--cached', '--binary', '--no-color', '--no-ext-diff', ...args, base);
    expect(
      parse(diff, config).map(({ oldName, newName, isNew, newMode }) => ({ oldName, newName, isNew, newMode })),
    ).toEqual([
      { oldName: 'edited.txt', newName: 'edited.txt', isNew: undefined, newMode: undefined },
      { oldName: 'empty.txt', newName: 'empty.txt', isNew: true, newMode: undefined },
      { oldName: 'my x.bin', newName: 'my x.bin', isNew: undefined, newMode: undefined },
      { oldName: 'x b/run me.sh', newName: 'x b/run me.sh', isNew: undefined, newMode: '100755' },
    ]);
  } finally {
    rmSync(cwd, { force: true, recursive: true });
  }
});
