import { readFileSync, writeFileSync } from 'node:fs';

const path = './case-timeline-demo/timeline-export.json';
const exported = JSON.parse(readFileSync(path, 'utf8'));
const row = exported.timeline[0];
const before = row.amountCents;
row.amountCents = before + 1;
writeFileSync(path, `${JSON.stringify(exported, null, 2)}\n`);
console.log(
  `Tampered ${row.payee}: amountCents ${before} -> ${row.amountCents}`
);
