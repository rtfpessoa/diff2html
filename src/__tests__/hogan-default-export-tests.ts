import { describe, expect, it, vi } from 'vitest';
// ESM CDNs such as jspm convert the CommonJS hogan package into a module with only a default export.
vi.mock('@profoundlogic/hogan', async importOriginal => ({
  default: (await importOriginal<{ default: unknown }>()).default,
}));

import { html } from '../diff2html';

describe('hogan default export', () => {
  it('should render when hogan only has a default export', () => {
    const diff = ['--- a/sample.js', '+++ b/sample.js', '@@ -1 +1 @@', '-old', '+new', ''].join('\n');

    expect(html(diff, { drawFileList: true })).toContain('d2h-file-list-line');
  });

  it('should compile raw templates when hogan only has a default export', () => {
    const diff = ['--- a/sample.js', '+++ b/sample.js', '@@ -1 +1 @@', '-old', '+new', ''].join('\n');

    expect(html(diff, { rawTemplates: { 'generic-wrapper': '<main>{{{content}}}</main>' } })).toContain('<main>');
  });
});
