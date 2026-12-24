import { defineConfig, globalIgnores } from 'eslint/config';
import obsidianmd from 'eslint-plugin-obsidianmd';

export default defineConfig([
  globalIgnores([
    'node_modules/**', 'dist/**', 'main.js', 'tests/**', 'build/**',
    '_plans/**', 'esbuild.config.mjs', 'release-local.mjs', 'eslint.config.mjs',
  ]),
  ...obsidianmd.configs.recommended,
  {
    files: ['src/**/*.ts'],
    languageOptions: { parserOptions: { projectService: true } },
  },
  {
    files: ['manifest.json'],
    rules: { 'obsidianmd/validate-manifest': ['warn', { checkId: true }] },
  },
]);
