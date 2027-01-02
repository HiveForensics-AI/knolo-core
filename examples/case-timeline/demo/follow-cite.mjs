import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const exported = JSON.parse(
  readFileSync('./case-timeline-demo/timeline-export.json', 'utf8')
);
const row = exported.timeline.find((entry) => entry.payee === 'ACME PHARMACY');
const loc = row.locator;
console.log(`Following citation for ${row.payee}  ${row.amountText}`);
console.log(`  file sha256  ${loc.fileSha256}`);
console.log(
  `  page ${loc.page}  lines ${loc.lineStart}-${loc.lineEnd}  chars ${loc.charStart}-${loc.charEnd}`
);
const pdf = spawnSync(
  'pdftotext',
  [
    '-layout',
    '-f',
    String(loc.page),
    '-l',
    String(loc.page),
    './case-timeline-demo/fixtures/riverbend-january.pdf',
    '-',
  ],
  { encoding: 'utf8' }
);
const lines = pdf.stdout.replace(/\f/g, '').split('\n');
console.log(`Source PDF text, page ${loc.page}:`);
for (let i = 0; i < lines.length; i += 1) {
  const n = i + 1;
  if (lines[i].trim() === '' && n !== loc.lineStart) continue;
  const mark = n === loc.lineStart ? '>' : ' ';
  console.log(`${mark} ${String(n).padStart(2)} | ${lines[i]}`);
}
const cited = lines[loc.lineStart - 1] ?? '';
if (!cited.includes(row.amountText) || !cited.includes(row.payee)) {
  console.error('CITATION CHECK FAILED');
  process.exit(1);
}
console.log(
  `Cited page ${loc.page} line ${loc.lineStart} contains ${row.payee} and ${row.amountText}.`
);
