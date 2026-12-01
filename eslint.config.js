// Small explicit rule set; this is not a complete security or formatting audit.
export default [
  { ignores: ['node_modules/**', 'coverage/**', 'test-results/**', 'playwright-report/**'] },
  {
    files: ['**/*.js'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: {
        console: 'readonly',
        process: 'readonly',
        setTimeout: 'readonly',
      },
    },
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      'no-undef': 'error',
      'no-unreachable': 'error',
      'no-debugger': 'error',
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      eqeqeq: ['error', 'always'],
    },
  },
  {
    files: ['src/web/**/*.js', 'browser-tests/**/*.js'],
    languageOptions: {
      globals: {
        document: 'readonly', window: 'readonly', fetch: 'readonly',
        AbortSignal: 'readonly', localStorage: 'readonly', sessionStorage: 'readonly',
      },
    },
  },
];
