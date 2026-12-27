import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild-wasm';

const dir = fileURLToPath(new URL('./', import.meta.url));
const read = (name) =>
  readFileSync(join(dir, name), 'utf8').replace(/\r\n/g, '\n');
const result = await build({
  absWorkingDir: dir,
  entryPoints: ['worker.mjs'],
  write: false,
  bundle: true,
  minify: true,
  platform: 'browser',
  target: 'es2022',
  format: 'iife',
  legalComments: 'inline',
  metafile: true,
});
for (const name of Object.keys(result.metafile.inputs)) {
  if (name !== 'worker.mjs' && !name.startsWith('../../../packages/core/dist/'))
    throw new Error('Unexpected build input ' + name);
}
const js = result.outputFiles[0].text;
if (/<\/script\b/i.test(js)) throw new Error('Cannot embed worker.');
const notices = [
  '../../../NOTICE',
  '../../../LICENSE',
  'node_modules/esbuild-wasm/LICENSE.md',
]
  .map(read)
  .join('\n\n')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;');
const template = read('page.html');
const app = template.match(/<script>([\s\S]+?)<\/script>/)[1];
const page = template
  .replace('KNOLO_APP_HASH', createHash('sha256').update(app).digest('base64'))
  .replace('KNOLO_WORKER', () => js)
  .replace('KNOLO_LICENSE', () => notices);
mkdirSync(join(dir, 'dist'), { recursive: true });
writeFileSync(join(dir, 'dist/check.html'), page);
console.log(
  'dist/check.html  SHA-256',
  createHash('sha256').update(page).digest('hex')
);
