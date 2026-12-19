// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { buildBox, exportBox } from '@knolo/box';
import { createKnoloMcp } from '@knolo/mcp';

const here = path.dirname(fileURLToPath(import.meta.url));
const cli = path.resolve(here, '../../packages/cli/bin/knolo.mjs');
export const query = 'Nightlink Quay Depot';

// Keep the pack closed over three public files. Extra local notes, credentials,
// transcripts, and even the publisher's default skill roots are out of scope.
export async function publish(root, edition) {
  assert.ok(edition === 'original' || edition === 'correction');
  const cards = path.join(root, 'cards');
  await mkdir(cards, { recursive: true });
  for (const file of ['service.txt', 'changes.txt', 'trips.txt']) {
    const input =
      edition === 'correction' && file === 'changes.txt'
        ? 'correction.txt'
        : file;
    const data = await readFile(path.join(here, 'cards', input), 'utf8');
    await writeFile(path.join(cards, file), data.replaceAll('\r\n', '\n'));
  }
  const config = {
    agents: ['nightlink'],
    grokHome: path.join(root, 'empty'),
    output: path.join(root, 'publisher'),
    scopes: {
      files: { roots: [cards] },
      skills: { roots: [] },
      memory: { roots: [] },
      transcripts: { roots: [] },
    },
  };
  const pins = await buildBox(config);
  assert.deepEqual(Object.keys(pins.scopes), ['files']);
  assert.deepEqual(pins.skipped, []);
  const out = path.join(root, 'share');
  const staging = path.join(root, 'staging');
  await exportBox({
    config,
    out: staging,
    license: 'Apache-2.0',
    scopes: ['files'],
  });
  // The export report contains absolute publisher paths. Ship only the image
  // and the reader policy, which is a separate output of buildBox.
  await mkdir(out);
  await copyFile(path.join(staging, 'files.v5'), path.join(out, 'files.v5'));
  await copyFile(
    path.join(config.output, 'policy.json'),
    path.join(out, 'policy.json')
  );
  const { sha256, stateRoot } = pins.scopes.files;
  return {
    path: path.join(out, 'files.v5'),
    policyPath: path.join(out, 'policy.json'),
    sha256,
    stateRoot,
  };
}

// Use the actual MCP client, server and audit store. InMemoryTransport
// eliminates a second shell and gives Windows and Unix the same request.
export async function ask(mount, auditDir, limit, maxExcerptBytes = 2048) {
  const { server } = await createKnoloMcp({
    agentId: 'nightlink',
    auditDir,
    maxExcerptBytes,
    mounts: [
      {
        ...mount,
        id: 'timetable',
        agents: ['nightlink'],
        principal: 'box:reader',
      },
    ],
  });
  const client = new Client({ name: 'night-service', version: '1.0.0' });
  const [a, b] = InMemoryTransport.createLinkedPair();
  try {
    await Promise.all([client.connect(a), server.connect(b)]);
    const response = await client.callTool({
      name: 'knolo_search',
      arguments: { query, limit },
    });
    assert.notEqual(response.isError, true);
    const result = response.structuredContent;
    assert.equal(result.receipts.length, 1);
    return result.receipts[0].receiptId;
  } finally {
    await Promise.all([client.close(), server.close()]);
  }
}

export function receipt(...args) {
  return execFileSync(process.execPath, [cli, 'receipt', ...args], {
    encoding: 'utf8',
    windowsHide: true,
    timeout: 20000,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

export async function issue(mount, name, limit, maxExcerptBytes) {
  const share = path.dirname(mount.path);
  const auditDir = path.join(share, '..', 'audit');
  const id = await ask(mount, auditDir, limit, maxExcerptBytes);
  const bundle = path.join(share, name + '.receipt.json');
  receipt(
    'export',
    id,
    '--audit-dir',
    auditDir,
    '--policy',
    mount.policyPath,
    '--principal',
    'box:reader',
    '--redact',
    '--out',
    bundle
  );
  // Keep this citation digest independently at handoff. Recomputing it
  // only at replay time would accept a different file as the original.
  const { bundleSha256 } = JSON.parse(
    receipt('cite', bundle, '--pack', mount.path)
  );
  return { file: bundle, bundleSha256 };
}
