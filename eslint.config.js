import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  // Bundles compilés : le code source est la référence pour ESLint, pas le
  // fichier minifié d’assemblage de cette Edge Function.
  globalIgnores(['dist', 'supabase/functions/resume-quotidien/deploiement.js']),
  {
    files: ['**/*.{js,jsx}'],
    extends: [
      js.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
      parserOptions: {
        ecmaVersion: 'latest',
        ecmaFeatures: { jsx: true },
        sourceType: 'module',
      },
    },
    rules: {
      // JSX element names are not counted as references by core no-unused-vars;
      // ignore uppercase component parameters such as `icon: Icon` in callbacks.
      'no-unused-vars': ['error', { varsIgnorePattern: '^[A-Z_]', argsIgnorePattern: '^[A-Z_]' }],
      // Keep these migration diagnostics visible without blocking the global
      // lint gate: shared legacy modules export UI helpers, and several screens
      // still synchronize controlled state in effects. Hook-order and dependency
      // checks remain errors/warnings at their recommended severities.
      'react-hooks/set-state-in-effect': 'warn',
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    },
  },
  {
    files: ['**/*.test.js', '**/*.test.jsx', '**/*.spec.js', '**/*.spec.jsx', 'essai-adms/**/*.{js,jsx}', 'scripts/**/*.{js,jsx}', 'vite.config.js'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['supabase/functions/**/*.{js,jsx}'],
    languageOptions: { globals: { Deno: 'readonly' } },
  },
])
