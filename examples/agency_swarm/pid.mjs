import { writeFileSync } from 'node:fs';
writeFileSync(process.argv.at(-1) + '.pid', String(process.pid));
