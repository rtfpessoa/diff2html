import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    coverage: {
      provider: 'istanbul',
      reportsDirectory: './coverage',
      reporter: ['lcov', 'text', 'html', 'json', 'cobertura', 'clover'],
      include: ['src/**/*.ts'],
      exclude: ['src/ui/**', 'src/diff2html-templates.ts', 'src/__tests__/**', 'node_modules/**'],
      thresholds: {
        statements: 93,
        branches: 86,
        functions: 98,
        lines: 93,
      },
    },
    include: ['**/*.{test,spec}.?(c|m)[jt]s?(x)', '**/__tests__/**/*.[jt]s?(x)'],
  },
});
