// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  copyFile,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cli, withReader } from './mcp.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const box = path.resolve(here, '../../packages/box/bin/knolo-box.mjs');

async function exportSearches(dir, out) {
  const configFile = path.join(dir, 'knolo-mcp-shared.json');
  const config = JSON.parse(await readFile(configFile, 'utf8'));
  await withReader(config, async (call) => {
    for (const [name, limit] of [
      ['full', 3],
      ['short', 2],
    ]) {
      const { hits, receipts } = await call('knolo_search', {
        query: 'print regression',
        limit,
      });
      assert.equal(hits.length, limit);
      assert.equal(receipts.length, 1);
      execFileSync(process.execPath, [
        cli,
        'receipt',
        'export',
        receipts[0].receiptId,
        '--config',
        configFile,
        '--redact',
        '--out',
        path.join(out, name + '.json'),
      ]);
    }
  });
}

export async function pack(out) {
  await mkdir(out); // A handoff must have a fresh destination.
  const temp = await mkdtemp(path.join(tmpdir(), 'bisect-source-'));
  try {
    const cfg = path.join(temp, 'box.json');
    const output = path.join(temp, 'image');
    // Stage only the three public inputs, even if a checkout contains
    // unrelated notes or generated files alongside them.
    const packet = path.join(temp, 'packet');
    await mkdir(packet);
    for (const name of ['history.txt', 'costs.txt', 'runs.txt']) {
      const input = path.join(here, 'packet', name);
      assert.ok((await lstat(input)).isFile(), 'expected a regular file');
      await copyFile(input, path.join(packet, name));
    }
    await writeFile(
      cfg,
      JSON.stringify({
        grokHome: temp,
        output,
        agentId: 'box',
        autoRebuild: false,
        scopes: {
          files: { roots: [packet] },
          skills: { roots: [] },
          memory: { roots: [] },
          transcripts: { roots: [] },
        },
      })
    );
    execFileSync(process.execPath, [box, 'build', '--config', cfg], {
      cwd: temp,
      env: { ...process.env, HOME: temp, USERPROFILE: temp, GROK_HOME: temp },
    });
    await exportSearches(output, out);
    await copyFile(path.join(output, 'files.v5'), path.join(out, 'files.v5'));
    const { scopes } = JSON.parse(
      await readFile(path.join(output, 'pins.json'), 'utf8')
    );
    assert.deepEqual(Object.keys(scopes), ['files']);
    return {
      byteSha256: scopes.files.sha256,
      stateRoot: scopes.files.stateRoot,
    };
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!process.argv[2]) throw new Error('Usage: node pack.mjs NEW_DIRECTORY');
  console.log(await pack(path.resolve(process.argv[2])));
}
