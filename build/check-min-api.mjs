import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
const version = manifest.minAppVersion;
const declarationUrl = `https://unpkg.com/obsidian@${version}/obsidian.d.ts`;

async function main() {
  let declaration;
  try {
    const response = await fetch(declarationUrl);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} ${response.statusText}`.trim());
    }
    declaration = await response.text();
    if (!declaration.trim()) throw new Error('empty declarations response');
  } catch (error) {
    console.error(`Minimum API check failed: cannot download ${declarationUrl}: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
    return;
  }

  const configResult = ts.readConfigFile(join(root, 'tsconfig.json'), ts.sys.readFile);
  if (configResult.error) {
    console.error(ts.flattenDiagnosticMessageText(configResult.error.messageText, '\n'));
    process.exitCode = 1;
    return;
  }
  const parsed = ts.parseJsonConfigFileContent(configResult.config, ts.sys, root);
  const formatHost = {
    getCanonicalFileName: fileName => fileName,
    getCurrentDirectory: () => root,
    getNewLine: () => ts.sys.newLine,
  };
  if (parsed.errors.length) {
    console.error(ts.formatDiagnosticsWithColorAndContext(parsed.errors, formatHost));
    process.exitCode = 1;
    return;
  }

  const options = { ...parsed.options, noEmit: true, incremental: false };
  const host = ts.createCompilerHost(options);
  const originalReadFile = host.readFile.bind(host);
  let substituted = false;
  host.readFile = file => {
    if (file.replaceAll('\\', '/').endsWith('/node_modules/obsidian/obsidian.d.ts')) {
      substituted = true;
      return declaration;
    }
    return originalReadFile(file);
  };

  const program = ts.createProgram({ rootNames: parsed.fileNames, options, host });
  const diagnostics = ts.getPreEmitDiagnostics(program);
  if (diagnostics.length) {
    console.error(ts.formatDiagnosticsWithColorAndContext(diagnostics, formatHost));
    process.exitCode = 1;
  }
  if (!substituted) {
    console.error('Minimum API check failed: downloaded Obsidian declarations were not used.');
    process.exitCode = 1;
  }
  if (!diagnostics.length && substituted) {
    console.log(`Minimum API check passed: ${parsed.fileNames.length} files against Obsidian ${version} declarations`);
  }
}

await main();
