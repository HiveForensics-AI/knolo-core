// SPDX-License-Identifier: Apache-2.0
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { prepare, audit } from './review.mjs';

const [command, dir, file, ...extra] = process.argv.slice(2);
if (command === 'prepare' && dir && !file) {
  const rows = await prepare(resolve(dir));
  console.log(
    join(dir, 'tasks.json'),
    rows.length,
    'tasks,',
    rows.filter((row) => row.predictions.length).length,
    'predictions'
  );
} else if (command === 'audit' && dir && file && !extra.length) {
  const exported = JSON.parse(await readFile(file, 'utf8'));
  console.log(JSON.stringify(await audit(resolve(dir), exported), null, 2));
} else {
  throw new Error(
    'Usage: node demo.mjs prepare NEW_DIR | audit DIR EXPORT.json'
  );
}
