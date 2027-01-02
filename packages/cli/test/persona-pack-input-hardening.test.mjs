import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { buildPersonaPack } from '../bin/persona.mjs';

test('buildPersonaPack rejects malformed/invalid-UTF8 consent.json and persona.json with PERSONA_PACK errors', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'knolo-persona-input-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  await writeFile(path.join(dir, 'consent.json'), Buffer.from([0xff, 0xfe]));
  await writeFile(
    path.join(dir, 'persona.json'),
    JSON.stringify({ name: 'demo' })
  );
  await assert.rejects(
    () => buildPersonaPack(dir),
    /PERSONA_PACK: invalid UTF-8 in consent\.json/
  );

  await writeFile(path.join(dir, 'consent.json'), '[]');
  await assert.rejects(
    () => buildPersonaPack(dir),
    /PERSONA_PACK: invalid consent\.json/
  );

  await writeFile(
    path.join(dir, 'consent.json'),
    JSON.stringify({ format: 'knolo-persona-consent-1' })
  );
  await writeFile(path.join(dir, 'persona.json'), '{not-json');
  await assert.rejects(
    () => buildPersonaPack(dir),
    /PERSONA_PACK: invalid persona\.json/
  );
});
