import { readFileSync } from 'node:fs';

const exported = JSON.parse(
  readFileSync('./case-timeline-demo/timeline-export.json', 'utf8')
);
const header = [
  'DATE'.padEnd(12),
  'DIR'.padEnd(7),
  'AMOUNT'.padStart(8),
  'PAYEE'.padEnd(18),
  'ACCOUNT'.padEnd(10),
  'CITATION',
].join(' ');
console.log(header);
console.log('-'.repeat(header.length));
for (const row of exported.timeline) {
  const loc = row.locator;
  const cite = `${loc.fileSha256.slice(0, 8)}  p${loc.page}  L${loc.lineStart}`;
  console.log(
    [
      row.date.padEnd(12),
      row.direction.padEnd(7),
      row.amountText.padStart(8),
      row.payee.padEnd(18),
      row.account.padEnd(10),
      cite,
    ].join(' ')
  );
}
console.log(`\n${exported.timeline.length} cited transactions`);
