// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cli, withReader } from './mcp.mjs';
import { plan } from './plan.mjs';

// Trust the pin shipped with the example, independently of the sender.
export const pin = {
  byteSha256:
    '3c9b3e6881ff59c6f9293d7225044010b70351d65a8584a4278a4306f5b3f03f',
  stateRoot:
    'sha256-a03bb7f22523b62ce5aec234c37fce1b89801d50e94ae38060e46f8f3e0d0f91',
};

async function readPacket(dir, image, { policy, receipt }) {
  assert.equal(receipt.query, 'print regression');
  assert.equal(receipt.imageId, 'files');
  const policyPath = path.join(dir, 'policy.json');
  await writeFile(policyPath, JSON.stringify(policy));
  const config = {
    agentId: 'box',
    auditDir: path.join(dir, 'audit'),
    mounts: [
      {
        id: 'files',
        path: image,
        sha256: pin.byteSha256,
        stateRoot: pin.stateRoot,
        policyPath,
        agents: ['box'],
        principal: 'box:reader',
      },
    ],
  };
  return withReader(config, async (call) => {
    const packet = {};
    // Use only the returned spans. Searching again could silently supply
    // evidence which the sender never saw.
    for (const { objectId, start, end } of receipt.returned) {
      const page = await call('knolo_get', {
        imageId: 'files',
        objectId,
        start,
        end,
        stateRoot: pin.stateRoot,
      });
      assert.deepEqual([page.start, page.end], [0, end]);
      const source = /^source: packet\/(history|runs|costs)\.txt\n/.exec(
        page.content
      );
      assert.ok(source, 'unexpected source');
      const name = source[1];
      assert.ok(!Object.hasOwn(packet, name), 'duplicate source');
      const rows = page.content.split('\n\n').at(-1);
      packet[name] = JSON.parse(rows);
    }
    return packet;
  });
}

export async function replay(file, observations = []) {
  const dir = await mkdtemp(path.join(tmpdir(), 'bisect-reader-'));
  try {
    const bundle = path.join(dir, 'receipt.json');
    const image = path.join(dir, 'files.v5');
    const bytes = await readFile(file);
    await writeFile(bundle, bytes);
    await copyFile(path.join(path.dirname(file), 'files.v5'), image);
    const run = (action) =>
      JSON.parse(
        execFileSync(
          process.execPath,
          [cli, 'receipt', action, bundle, '--pack', image],
          { stdio: 'pipe' }
        )
      );
    const verify = run('verify');
    assert.equal(verify.ok, true);
    assert.equal(verify.decision, 'allow');
    assert.equal(verify.integrity, 'record-and-replay');
    assert.equal(verify.principal, 'box:reader');
    assert.equal(verify.redactedCaller, true);
    assert.equal(verify.byteSha256, pin.byteSha256);
    assert.equal(verify.stateRoot, pin.stateRoot);
    const cite = run('cite');
    assert.equal(cite.version, 'knolo-verified-answer-v1');
    assert.deepEqual(cite.pack, pin);
    assert.equal(
      cite.bundleSha256,
      'sha256-' + createHash('sha256').update(bytes).digest('hex')
    );

    const packet = await readPacket(dir, image, JSON.parse(bytes));
    const missing = ['history', 'costs', 'runs'].filter(
      (name) => !Object.hasOwn(packet, name)
    );
    if (missing.length) return { verify, cite, status: 'incomplete', missing };
    const local = observations.map((arg) => {
      assert.match(
        arg,
        /^[a-z0-9-]+=(pass|fail)$/,
        'expected revision=pass or revision=fail'
      );
      return arg.split('=');
    });
    return { verify, cite, local, ...plan(packet, local) };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [, , file, ...observations] = process.argv;
  if (!file)
    throw new Error('Usage: node replay.mjs RECEIPT [revision=pass|fail ...]');
  console.log(JSON.stringify(await replay(file, observations), null, 2));
}
