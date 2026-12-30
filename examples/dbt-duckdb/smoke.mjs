import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { collect } from './evidence.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const [dest, option, ...extra] = process.argv.slice(2);
if (!dest || (option && option !== '--evidence-only') || extra.length) {
  throw new Error('Usage: node smoke.mjs <new-directory> [--evidence-only]');
}
const out = resolve(dest);
mkdirSync(out);

const rows = [...(await collect(out, 'old')), ...(await collect(out, 'new'))];
const project = join(out, 'workshop');
mkdirSync(project);
for (const item of [
  'dbt_project.yml',
  'profiles.yml',
  'seeds',
  'models',
  'tests',
]) {
  cpSync(join(here, 'workshop', item), join(project, item), {
    recursive: true,
  });
}
const cells = [Object.keys(rows[0]), ...rows.map((row) => Object.values(row))];
const lines = cells.map((row) => {
  assert.ok(row.every((v) => /^[a-zA-Z0-9_-]+$/.test(String(v))));
  return row.join(',');
});
writeFileSync(join(project, 'seeds/rate_cards.csv'), lines.join('\n') + '\n');

if (option === '--evidence-only') {
  console.log('Verified four rate cards. See workshop/seeds/rate_cards.csv.');
  process.exit(0);
}

execFileSync(
  'dbt',
  [
    '--no-send-anonymous-usage-stats',
    '--no-version-check',
    '--no-use-colors',
    'build',
    '--profiles-dir',
    '.',
    '--project-dir',
    '.',
  ],
  { cwd: project, stdio: 'inherit', timeout: 90000 }
);
const csv = readFileSync(join(project, 'changes.csv'), 'utf8')
  .trim()
  .split(/\r?\n/);
const changes = csv.slice(1).map((line) => line.split(','));
assert.deepEqual(
  changes.map((row) => [row[0], Number(row[5])]),
  [
    ['H-10', 450],
    ['M-10', -450],
  ]
);
for (const [, route, , , , , before, after] of changes) {
  const receipts = rows
    .filter((r) => r.route === route)
    .map((r) => r.receipt_id);
  assert.deepEqual([before, after], receipts);
}
console.log(csv.join('\n'));
