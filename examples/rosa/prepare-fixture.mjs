import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createKnowledgeImageV5 } from '@knolo/core';

const [out, input] = process.argv.slice(2);
if (!out) throw new Error('Usage: node prepare-fixture.mjs OUT [samples.json]');

// Two simulation runs, with overlapping stamps. Intentionally out of order.
// Columns: run, nanoseconds within second 13, lens gap (m), control gap (m).
const demo = [
  ['short', 350000000, 0.07100996, 0.26509441],
  ['long', 200000000, 2.79843739, 2.97688467],
  ['short', 200000000, 0.0719555, 0.26567065],
  ['long', 350000000, 2.7832893, 2.95990592],
].flatMap(([run, nanosec, lens, control]) =>
  Object.entries({ lens, control }).map(([frame, value]) => ({
    run,
    clock: 'sim',
    topic: `/evaluation/${frame}_gap`,
    sec: 13,
    nanosec,
    value,
    unit: 'm',
  }))
);

const rows = input ? JSON.parse(await readFile(input, 'utf8')) : demo;
if (!Array.isArray(rows) || !rows.length) throw new Error('Expected samples');
const encoder = new TextEncoder();
const image = createKnowledgeImageV5({
  objects: rows.map((row) => ({
    kind: 'chunk',
    meta: { namespace: 'rosa.scalar.v1' },
    bytes: encoder.encode(JSON.stringify(row)),
  })),
});

const pins = {
  sha256: createHash('sha256').update(image.bytes).digest('hex'),
  stateRoot: image.stateRoot,
};
await mkdir(out, { recursive: true });
await writeFile(path.join(out, 'telemetry.v5'), image.bytes);
await writeFile(path.join(out, 'pins.json'), JSON.stringify(pins) + '\n');
console.log(JSON.stringify(pins));
