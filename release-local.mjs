import { copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const outDir = join('dist', 'custom-ribbon-toolbar');
mkdirSync(outDir, { recursive: true });

for (const file of ['main.js', 'manifest.json', 'styles.css', 'LICENSE']) {
  copyFileSync(file, join(outDir, file));
}

console.log(`Packaged plugin files to ${outDir}`);
