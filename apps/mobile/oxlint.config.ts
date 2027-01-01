import base from '../../.oxlintrc.json' with { type: 'json' }
export default {
  extends: [base],
  ignorePatterns: ['android/**', 'ios/**', 'e2e/**', 'node_modules/**'],
  plugins: ['eslint', 'oxc', 'react', 'unicorn', 'typescript', 'import'],
  jsPlugins: [
    { name: 'inkform', specifier: '../../scripts/lint/no-comments.js' },
    {
      name: 'inkform-colors',
      specifier: '../../scripts/lint/no-hard-coded-colors.js',
    },
    {
      name: 'inkform-transitions',
      specifier: '../../scripts/lint/no-stale-transition-after-await.js',
    },
  ],
  rules: {
    'react/no-array-index-key': 'off',
    'inkform/no-comments': 'error',
    'inkform-colors/no-hard-coded-colors': 'error',
    'inkform-transitions/no-stale-transition-after-await': 'warn',
    'import/no-cycle': ['error', { ignoreTypes: true }],
  },
}
