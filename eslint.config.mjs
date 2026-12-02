// Root ESLint flat config, shared by every package (apps/web extends it).
import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const MODULE_LAYERS = '(domain|application|infrastructure|http)';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/.next/**',
      '**/.turbo/**',
      '**/coverage/**',
      '**/generated/**',
      '**/playwright-report/**',
      '**/test-results/**',
      '.tools/**',
      'storage/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node } },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      'no-console': ['warn', { allow: ['warn', 'error'] }],
    },
  },
  {
    // Nest relies on runtime metadata of constructor parameter types, so type-only
    // imports would break dependency injection there.
    files: ['apps/api/src/**/*.ts'],
    rules: { '@typescript-eslint/consistent-type-imports': 'off' },
  },
  {
    // Modular-monolith boundary: a module may import another module only through its
    // public index.ts, never its domain/application/infrastructure/http internals.
    files: ['apps/api/src/**/*.ts'],
    ignores: ['apps/api/src/**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              // `shared/` is infrastructure, not a module, so it is exempt.
              regex: `^(\\.\\./)+(?!shared/)[\\w-]+/${MODULE_LAYERS}/`,
              message: 'Import other modules through their public index.ts, not their internals.',
            },
            {
              regex: `modules/[\\w-]+/${MODULE_LAYERS}/`,
              message: 'Import modules through their public index.ts, not their internals.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['**/*.{js,mjs}', 'scripts/**'],
    rules: { 'no-console': 'off' },
  },
  {
    files: ['apps/api/src/main.ts', 'apps/fake-psp/src/main.ts', 'packages/db/prisma/**'],
    rules: { 'no-console': 'off' },
  },
  prettier,
);
