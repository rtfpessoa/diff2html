## How to contribute to diff2html

### Development setup

Use Node.js 26 (the exact default is in `.nvmrc`) and npm 12.2.3 to build the project from source. CI also validates
Node.js 24.22.3 and 22.23.5 with the same npm version. These are contributor requirements; the published library still
supports Node.js 12 and up.

With a matching Node.js and npm, run `npm ci` and `npm run validate`. Use the project npm script policy as committed so
local builds and release validation use the same dependency lifecycle rules.

### Performance

`npm run bench` compares the speed of your working tree with `origin/master` on large generated diffs (unix, windows and
mixed line endings, and a long run of carriage returns). It builds both, runs `parse` and `html` in alternating rounds,
and fails when your working tree is more than 15% slower on any of them. The baseline build is cached per commit in
`node_modules/.cache/diff2html-bench`, and a run takes about 40 seconds.

The `pre-push` git hook runs it, so a slowdown shows up before it reaches a pull request. It measures the working tree,
so push from a clean one. CI also runs it on every pull request, against the base branch. If the result looks like
noise, run it again. Options:

- `--base <ref>` compares with another git ref, such as `HEAD~1`.
- `--threshold <fraction>` changes the allowed slowdown, such as `0.1` for 10%.
- `--rounds <n>` runs more rounds for steadier numbers.

Pass options through npm with `npm run bench -- --base HEAD~1`.

### Main rules

- Before you open a ticket or send a pull request, [search](https://github.com/rtfpessoa/diff2html/issues) for previous
  discussions about the same feature or issue. Add to the earlier ticket if you find one.

- If you're proposing a new feature, make sure you create an issue to let other contributors know what you are working
  on.

- Before sending a pull request make sure your code is tested.

- Before sending a pull request for a feature, be sure to run tests with `npm run test`.

- Use the same coding style as the rest of the codebase, most of the check can be performed with `npm run run lint`.

- Use `git rebase` (not `git merge`) to sync your work from time to time with the master branch.

- After creating your pull request make sure the build is passing on
  [CircleCI](https://circleci.com/gh/rtfpessoa/diff2html) and that [Codacy](https://www.codacy.com/app/Codacy/diff2html)
  is also confident in the code quality.

- In your pull request, do not commit the `dist` or `build` folder if you needed to build the release files.

### Commit Style

Writing good commit logs is important. A commit log should describe what changed and why. Follow these guidelines when
writing one:

1. The first line should be 50 characters or less and contain a short description of the change prefixed with the name
   of the changed subsystem (e.g. "net: add localAddress and localPort to Socket").
2. Keep the second line blank.
3. Wrap all other lines at 72 columns.

A good commit log can look something like this:

```
subsystem: explaining the commit in one line

Body of commit message is a few lines of text, explaining things
in more detail, possibly giving some background about the issue
being fixed, etc. etc.

The body of the commit message can be several paragraphs, and
please do proper word-wrap and keep columns shorter than about
72 characters or so. That way `git log` will show things
nicely even when it is indented.
```

### Developer's Certificate of Origin 1.0

By making a contribution to this project, I certify that:

- (a) The contribution was created in whole or in part by me and I have the right to submit it under the open source
  license indicated in the file; or
- (b) The contribution is based upon previous work that, to the best of my knowledge, is covered under an appropriate
  open source license and I have the right under that license to submit that work with modifications, whether created in
  whole or in part by me, under the same open source license (unless I am permitted to submit under a different
  license), as indicated in the file; or
- (c) The contribution was provided directly to me by some other person who certified (a), (b) or (c) and I have not
  modified it.
