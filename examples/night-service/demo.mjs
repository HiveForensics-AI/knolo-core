// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openKnowledgeImageV5 } from '@knolo/core';
import { issue, publish, query, receipt } from './pack.mjs';
import { decide, explain } from './journey.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const pins = JSON.parse(await readFile(path.join(here, 'pins.json'), 'utf8'));
export const ready = Date.parse('2027-02-06T00:07:00Z');
export const cutoff = Date.parse('2027-02-06T00:14:00Z');
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

export async function replay(edition, file, { file: bundle, bundleSha256 }) {
  const bytes = await readFile(file);
  const raw = await readFile(bundle);
  assert.equal(
    'sha256-' + sha256(raw),
    bundleSha256,
    'Unexpected bundle digest'
  );
  const pin = pins[edition];
  // The caller specifies which bulletin applies. File order, receipt
  // creation time and the answer itself do not select the edition.
  assert.equal(sha256(bytes), pin.sha256, 'Wrong timetable edition');
  const verify = JSON.parse(receipt('verify', bundle, '--pack', file));
  assert.equal(verify.ok, true);
  assert.equal(verify.integrity, 'record-and-replay');
  assert.equal(verify.decision, 'allow');
  assert.equal(verify.principal, 'box:reader');
  assert.equal(verify.redactedCaller, true);
  assert.equal(verify.byteSha256, pin.sha256);
  assert.equal(verify.stateRoot, pin.stateRoot);
  const cite = JSON.parse(receipt('cite', bundle, '--pack', file));
  assert.equal(cite.bundleSha256, bundleSha256);
  assert.equal(cite.pack.byteSha256, pin.sha256);
  assert.equal(cite.pack.stateRoot, pin.stateRoot);
  const record = JSON.parse(raw.toString('utf8')).receipt;
  assert.equal(record.receiptId, verify.receiptId);
  assert.equal(record.query, query);
  assert.deepEqual(
    record.returned.map((r) => r.objectId),
    record.queryResult.hits.map((r) => r.objectId)
  );
  const image = openKnowledgeImageV5(bytes);
  assert.equal(image.stateRoot, pin.stateRoot);
  const answer = decide(image, record.returned, ready, cutoff);
  return { verify, cite, answer: { ...answer, edition } };
}

export async function buildAndAsk(root, edition) {
  const mount = await publish(path.join(root, edition), edition);
  assert.deepEqual(
    { sha256: mount.sha256, stateRoot: mount.stateRoot },
    pins[edition]
  );
  const bundle = await issue(mount, 'search', 3);
  return { mount, bundle };
}

export async function temporary(run) {
  const parent = os.tmpdir();
  const dir = await mkdtemp(path.join(parent, 'knolo-night-'));
  try {
    return await run(dir);
  } finally {
    assert.equal(path.dirname(dir), path.resolve(parent));
    assert.ok(path.basename(dir).startsWith('knolo-night-'));
    await rm(dir, { recursive: true, force: true });
  }
}

async function main(root, out) {
  const answers = {};
  if (out) await mkdir(out);
  for (const edition of ['original', 'correction']) {
    const { mount, bundle } = await buildAndAsk(root, edition);
    const result = await replay(edition, mount.path, bundle);
    const { answer, verify, cite } = result;
    answers[edition] = answer;
    console.log(
      JSON.stringify({ edition, verify, cite, first: answer.first }, null, 2)
    );
    if (out) {
      const to = path.join(out, edition);
      await mkdir(to);
      await copyFile(mount.path, path.join(to, 'files.v5'));
      await copyFile(mount.policyPath, path.join(to, 'policy.json'));
      await copyFile(bundle.file, path.join(to, 'search.receipt.json'));
      for (const [name, data] of Object.entries(result)) {
        await writeFile(
          path.join(to, name + '.json'),
          JSON.stringify(data, null, 2) + '\n'
        );
      }
    }
  }
  console.log(
    JSON.stringify(explain(answers.original, answers.correction), null, 2)
  );
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  if (process.argv.length > 3 || process.argv[2]?.startsWith('-'))
    throw Error('Usage: node examples/night-service/demo.mjs [new-directory]');
  await temporary((root) => main(root, process.argv[2]));
}
