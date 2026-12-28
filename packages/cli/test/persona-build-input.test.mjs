import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { runPersonaCli } from '../bin/persona.mjs';

test('persona build names a missing persona directory', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-persona-input-'));
  const missingDir = path.join(dir, 'missing-persona');
  await assert.rejects(
    () => runPersonaCli(['build', missingDir]),
    (error) =>
      error.message ===
      `PERSONA_PACK: persona directory ${missingDir} is missing.`
  );
});

test('persona build names the missing consent.json', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-persona-input-'));
  const personaDir = path.join(dir, 'warm-support');
  await import('node:fs/promises').then((fs) => fs.mkdir(personaDir));
  await assert.rejects(
    () => runPersonaCli(['build', personaDir]),
    (error) =>
      error.message ===
      `PERSONA_PACK: ${path.join(personaDir, 'consent.json')} is missing.`
  );
});

test('persona build names the missing persona.json', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-persona-input-'));
  const personaDir = path.join(dir, 'warm-support');
  const fs = await import('node:fs/promises');
  await fs.mkdir(personaDir);
  writeFileSync(
    path.join(personaDir, 'consent.json'),
    JSON.stringify({ sources: [] })
  );
  await assert.rejects(
    () => runPersonaCli(['build', personaDir]),
    (error) =>
      error.message ===
      `PERSONA_PACK: ${path.join(personaDir, 'persona.json')} is missing.`
  );
});
