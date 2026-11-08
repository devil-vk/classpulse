import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';

// ESLint 9 flat config. Server code runs on Node (ES modules); client code runs in the browser
// with JSX. Unused-vars and a few stylistic checks are warnings so they don't fail the build while
// still flagging dead code; genuine errors (undefined vars, bad hook deps) stay errors.
export default [
  { ignores: ['client/dist/**', 'node_modules/**', 'data/**'] },

  js.configs.recommended,

  // Server + tooling (Node)
  {
    files: ['server/**/*.js', '*.js'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: { ...globals.node },
    },
    rules: {
      'no-unused-vars': ['warn', { argsIgnorePattern: '^_|^(req|res|next)$', varsIgnorePattern: '^_' }],
      'no-empty': ['warn', { allowEmptyCatch: true }],
    },
  },

  // Client (React, browser)
  {
    files: ['client/**/*.{js,jsx}'],
    plugins: { 'react-hooks': reactHooks },
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: { ...globals.browser },
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'no-unused-vars': ['warn', { varsIgnorePattern: '^[A-Z_]' }],
    },
  },
];
