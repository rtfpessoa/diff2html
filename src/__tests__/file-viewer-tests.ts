import { parse } from '../diff2html';
import { fileLabels } from '../ui/js/file-viewer';

const change = (path: string) =>
  [`diff --git a/${path} b/${path}`, `--- a/${path}`, `+++ b/${path}`, '@@ -1 +1 @@', '-old', '+new', ''].join('\n');

describe('file viewer labels', () => {
  it('preserves parsed order and distinguishes repeated display names', () => {
    const files = parse(change('z.js') + change('Aa.js') + change('BB.js') + change('z.js'));
    expect(fileLabels(files)).toEqual(['z.js (1 of 2)', 'Aa.js', 'BB.js', 'z.js (2 of 2)']);
    expect(files.map(file => file.newName)).toEqual(['z.js', 'Aa.js', 'BB.js', 'z.js']);
    expect(fileLabels([])).toEqual([]);
  });

  it('uses unique ordinals if a filename matches a generated occurrence label', () => {
    const files = parse(change('review.js') + change('review.js') + change('review.js (1 of 2)'));
    expect(fileLabels(files)).toEqual(['1. review.js', '2. review.js', '3. review.js (1 of 2)']);
  });

  it('identifies deleted files by old path and displays both sides of a rename', () => {
    const diff = [
      'diff --git a/removal.js b/removal.js',
      'deleted file mode 100644',
      '--- a/removal.js',
      '+++ /dev/null',
      '@@ -1 +0,0 @@',
      '-old',
      'diff --git a/src/before.js b/src/after.js',
      'similarity index 100%',
      'rename from src/before.js',
      'rename to src/after.js',
      '',
    ].join('\n');

    expect(fileLabels(parse(diff))).toEqual(['removal.js', 'src/{before.js → after.js}']);
  });
});
