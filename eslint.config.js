import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['node_modules/', '.audit/'] },
  js.configs.recommended,
  {
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: globals.node },
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrors: 'none' }],
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      'prefer-const': 'error',
      'no-var': 'error',
    },
  },
  { files: ['src/ui/**/*.js'], languageOptions: { globals: globals.browser } },
];
