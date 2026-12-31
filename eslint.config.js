import js from '@eslint/js';
import globals from 'globals';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';

export default [
  { ignores: ['dist/', 'dist-neu/', 'dist-alt/', 'node_modules/', 'uploads/', 'uploads-trash/', 'dev-data/', 'backups/', '.superpowers/', '.worktrees/', 'private/'] },
  js.configs.recommended,
  {
    files: ['src/**/*.{js,jsx}', 'tests/**/*.js'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: globals.browser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    plugins: { react, 'react-hooks': reactHooks },
    settings: { react: { version: 'detect' } },
    rules: {
      'react/jsx-uses-react': 'error',
      'react/jsx-uses-vars': 'error',
      ...reactHooks.configs.recommended.rules,
    },
  },
  {
    files: ['server.js', 'browser-launcher.js', 'server/**/*.js', 'scripts/**/*.js', 'vite.config.js', 'tailwind.config.js', 'postcss.config.js', 'eslint.config.js'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: globals.node,
    },
  },
  {
    // Reine Module für Browser und Node (Engine, Filter, Schema): nur Globals,
    // die es in beiden Umgebungen gibt.
    files: ['shared/**/*.js'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: { URL: 'readonly' },
    },
  },
  {
    // Browser-Erweiterung (Manifest V3): Browser- und Erweiterungs-Globals.
    files: ['extension/**/*.js'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: { ...globals.browser, ...globals.webextensions },
    },
  },
  {
    files: ['tests/server/**/*.js', 'tests/extension/**/*.js'],
    languageOptions: { globals: { ...globals.node } },
  },
];
