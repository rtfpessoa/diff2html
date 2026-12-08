import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Keep in sync with the test files glob in eslint.config.mjs.
    include: ['src/__tests__/**/*-tests.ts'],
    environment: 'node',
    // tree prints nested describe/it output; keep the annotations Vitest adds by default in GitHub Actions.
    reporters: ['tree', ...(process.env.GITHUB_ACTIONS === 'true' ? ['github-actions'] : [])],
    coverage: {
      provider: 'v8',
      reportsDirectory: './coverage',
      reporter: ['lcov', 'text', 'html', 'json', 'cobertura', 'clover'],
      include: ['src/**/*.ts'],
      exclude: ['src/ui/**', 'src/diff2html-templates.ts', 'src/__tests__/**'],
      thresholds: { statements: 93, branches: 86, functions: 98, lines: 93 },
    },
  },
});
