import { readFileSync } from 'node:fs';

const exported = JSON.parse(
  readFileSync('./case-timeline-demo/timeline-export.json', 'utf8')
);
console.log(`Gap flags: ${exported.gaps.length}`);
for (const gap of exported.gaps) {
  console.log(`- ${gap.code}`);
  console.log(`  ${gap.message}`);
}
