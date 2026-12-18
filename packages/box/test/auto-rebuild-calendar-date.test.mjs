import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { ensureFresh, loadBoxConfig } from '../dist/index.js';

async function setup() {
  const home = await mkdtemp(path.join(os.tmpdir(), 'knolo-calendar-'));
  const grok = path.join(home, 'grok');
  const memory = path.join(grok, 'memory-v2');
  await mkdir(memory, { recursive: true });
  const configPath = path.join(home, 'box.json');
  await writeFile(
    configPath,
    JSON.stringify({
      output: path.join(home, 'out'),
      grokHome: grok,
      agents: ['box'],
      autoRebuild: true,
      scopes: {
        files: { roots: [] },
        skills: { roots: [] },
        memory: { roots: [memory] },
        transcripts: { roots: [] },
      },
    })
  );
  const config = await loadBoxConfig(configPath, {}, home);
  await mkdir(config.output, { recursive: true });
  return { home, config };
}

async function seed(config, at) {
  await writeFile(
    path.join(config.output, 'auto-rebuild.json'),
    JSON.stringify({ version: 1, at, ok: true })
  );
}

test('auto-rebuild interval rejects impossible calendar dates', async () => {
  const { home, config } = await setup();
  try {
    // Date.parse rolls 2026-02-30 over to 2026-03-02, which would look recent.
    await seed(config, '2026-02-30T00:00:00.000Z');
    const now = new Date('2026-03-02T00:00:01.000Z');
    const result = await ensureFresh(config, now);
    assert.equal(result?.at, now.toISOString());
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('auto-rebuild interval still honors valid recent dates', async () => {
  const { home, config } = await setup();
  try {
    await seed(config, '2026-03-01T00:00:00.000Z');
    const result = await ensureFresh(
      config,
      new Date('2026-03-01T00:00:01.000Z')
    );
    assert.equal(result?.at, '2026-03-01T00:00:00.000Z');
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});
