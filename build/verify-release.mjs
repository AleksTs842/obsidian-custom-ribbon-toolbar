import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Script } from 'node:vm';
import { Worker } from 'node:worker_threads';
import ts from 'typescript';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const read = file => readFileSync(join(root, file), 'utf8');
const json = file => JSON.parse(read(file));
const manifest = json('manifest.json');
const pkg = json('package.json');
const lock = json('package-lock.json');
const versions = json('versions.json');
const versionPattern = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

assert.match(manifest.version, versionPattern);
assert.match(manifest.minAppVersion, versionPattern);
assert.equal(pkg.version, manifest.version, 'package.json version must match manifest.json');
assert.equal(lock.version, manifest.version, 'lockfile version must match manifest.json');
assert.equal(lock.packages[''].version, manifest.version);
assert.deepEqual(lock.packages[''].devDependencies, pkg.devDependencies);
assert.deepEqual(lock.packages[''].engines, pkg.engines);
assert.equal(versions[manifest.version], manifest.minAppVersion, 'versions.json must include this release');
for (const [version, minimum] of Object.entries(versions)) {
  assert.match(version, versionPattern);
  assert.match(minimum, versionPattern);
}
assert.match(manifest.id, /^[a-z]+(?:-[a-z]+)*$/);
assert.ok(!/obsidian|plugin$/i.test(manifest.id));
assert.ok(!/obsidian|plugin/i.test(manifest.name));
assert.equal(manifest.isDesktopOnly, true);
assert.ok(manifest.description.length >= 10 && manifest.description.length <= 250);
assert.ok(manifest.description.endsWith('.'));
assert.ok(!/obsidian/i.test(manifest.description));
assert.equal(pkg.description, manifest.description);
assert.ok(read('README.md').trim().length > 0);

const files = ['LICENSE', 'main.js', 'manifest.json', 'styles.css'];
const output = join('dist', manifest.id);
assert.deepEqual(readdirSync(join(root, output)).sort(), files, 'Package contains only plugin files and its license');
for (const file of files) {
  assert.ok(readFileSync(join(root, file)).equals(readFileSync(join(root, output, file))), `${file} must match the packaged copy`);
}

const normalize = value => value.replace(/\r\n/g, '\n');
const digest = value => createHash('sha256').update(normalize(value).trim(), 'utf8').digest('hex');
const noticeSeparator = '\n\n---\n\n';

export function assertNotices(project, notices, css, bundle) {
  assert.equal(
    digest(project),
    '6fb2f19c54ebe0461aa7f54cc0ccee7f2174b203a08ca269baeb67e87cdb2bc7',
    'Incomplete project MIT',
  );

  const noticesText = normalize(notices).trim();
  const blocks = noticesText.split(noticeSeparator);
  assert.equal(blocks.length, 4, 'Expected three original notice blocks and the Awesome Format Bar notice');
  assert.equal(
    digest(blocks.slice(0, 3).join(noticeSeparator)),
    '9c5546dca326d7042a92f0c1d31c58dee4c8a5218e490bebfb8159b434f11544',
    'Incomplete original third-party notices',
  );
  assert.equal(
    digest(blocks[3]),
    '53892f64a9adab2dcd3532223a31f3082c81599c1bff973773fa73152d972f0a',
    'Incomplete Awesome Format Bar notice',
  );

  const cssNotice = normalize(css).match(/^\/\*![\s\S]*?\*\//)?.[0] ?? '';
  assert.equal(
    digest(cssNotice),
    '35a35f4129914816d50c5b491a26a18b53444ee1b082f6075fece80d7168b5f5',
    'Incomplete styles.css notice',
  );

  const projectText = normalize(project).trim();
  const expectedBanner = `/*!\n${projectText}${noticeSeparator}${noticesText}\n*/`;
  assert.ok(
    normalize(bundle).startsWith(expectedBanner),
    'main.js must preserve the full license notice',
  );
}

const bundle = normalize(read('main.js'));
assertNotices(read('LICENSE'), read('THIRD_PARTY_NOTICES.md'), read('styles.css'), bundle);
assert.ok(!bundle.includes('sourceMappingURL='), 'Release build must not include development source maps');
new Script(bundle, { filename: 'main.js' });

const imports = new Set();
const workerSources = [];
const ast = ts.createSourceFile('main.js', bundle, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
const visit = node => {
  if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'require') {
    assert.ok(node.arguments.length === 1 && ts.isStringLiteralLike(node.arguments[0]), 'Runtime imports must be explicit');
    imports.add(node.arguments[0].text);
  }
  if (ts.isStringLiteralLike(node) && node.text.includes('self.onmessage')) workerSources.push(node.text);
  ts.forEachChild(node, visit);
};
visit(ast);
assert.deepEqual([...imports].sort(), ['@codemirror/view', 'obsidian'], 'Use host APIs without bundling a second CodeMirror');
assert.equal(workerSources.length, 1, 'Regex worker must be embedded, without an extra installation asset');
assert.doesNotMatch(workerSources[0], /\brequire\s*\(|\beval\s*\(|new Function|\bdocument\b/);
new Script(workerSources[0], { filename: 'regex-worker.js' });

const bridge = `
import { parentPort } from 'node:worker_threads';
globalThis.self = globalThis;
globalThis.postMessage = data => parentPort.postMessage(data);
${workerSources[0]}
parentPort.on('message', data => self.onmessage({ data }));
`;
const worker = new Worker(new URL(`data:text/javascript,${encodeURIComponent(bridge)}`));
try {
  const result = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Packaged regex worker did not respond')), 5000);
    worker.once('message', data => { clearTimeout(timer); resolve(data); });
    worker.once('error', error => { clearTimeout(timer); reject(error); });
    worker.postMessage({ pattern: '(?<word>a)', flags: 'g', texts: ['ba'] });
  });
  assert.equal(result.ok, true);
  assert.equal(result.matches[0][0].index, 1);
  assert.equal(result.matches[0][0].groups.word, 'a');
} finally {
  await worker.terminate();
}

console.log(`Release files verified: ${manifest.id} ${manifest.version} (Obsidian ${manifest.minAppVersion}+)`);
