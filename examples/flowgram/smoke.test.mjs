import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { createKnowledgeImageV5 } from '@knolo/core';
import { KnoloOpenClawService } from '@knolo/tools';
import { reviewCitation } from './review.mjs';

const caller = { agentId: 'flowgram' };
const query = 'crate label';
const prefix = 'Crate label: 📦 ';
const label = prefix + '蓝纸';
const principal = 'handbook:reviewer';

async function fixture(t, candidate, allowCandidateRead = true) {
  const dir = await mkdtemp(join(tmpdir(), 'flowgram-review-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  async function mount(id, lines) {
    const actions =
      id === 'candidate' && !allowCandidateRead ? ['query'] : ['query', 'read'];
    const policy = {
      version: 1,
      default: 'deny',
      rules: actions.map((action) => ({
        action,
        effect: 'allow',
        principal,
        kind: 'chunk',
      })),
    };
    const policyPath = join(dir, id + '.json');
    await writeFile(policyPath, JSON.stringify(policy));
    const objects = lines.map((line) => ({
      kind: 'chunk',
      bytes: new TextEncoder().encode(line),
      meta: {},
    }));
    const image = createKnowledgeImageV5({ policy, objects });
    const path = join(dir, id + '.v5');
    await writeFile(path, image.bytes);
    return {
      id,
      path,
      policyPath,
      principal,
      agents: [caller.agentId],
      sha256: createHash('sha256').update(image.bytes).digest('hex'),
      stateRoot: image.stateRoot,
    };
  }

  const mounts = [
    await mount('candidate', candidate),
    await mount('previous', [label, 'Attach the crate label.']),
  ];
  const auditDir = join(dir, 'audit');
  const service = await KnoloOpenClawService.create({
    mounts,
    auditDir,
    maxExcerptBytes: 12,
  });
  async function receipt(id) {
    await service.verifyReceipt(id);
    return JSON.parse(await readFile(join(auditDir, id + '.json'), 'utf8'));
  }
  // One of two earlier results was selected by a reviewer, beyond the preview.
  const { hits } = await service.search(
    { imageIds: ['previous'], query },
    caller
  );
  assert.equal(hits.length, 2);
  const { imageId, objectId, stateRoot } = hits.find(
    (hit) => hit.excerpt === 'Crate label:'
  );
  const saved = {
    imageId,
    objectId,
    stateRoot,
    start: Buffer.byteLength(prefix),
    end: Buffer.byteLength(label),
  };
  return { service, receipt, saved, mounts };
}

test('carry the selected UTF-8 byte range to the new root', async (t) => {
  const { service, receipt, saved, mounts } = await fixture(t, [
    label,
    'Tape is white.',
  ]);
  const result = await reviewCitation(service, caller, saved, query);
  assert.equal(result.action, 'carry');
  assert.notEqual(mounts[0].stateRoot, saved.stateRoot);
  const next = await receipt(result.receiptId);
  assert.equal(next.imageId, 'candidate');
  assert.equal(next.returned[0].objectId, saved.objectId);
  assert.deepEqual(result.citation, {
    ...saved,
    imageId: 'candidate',
    stateRoot: mounts[0].stateRoot,
  });
  assert.equal((await service.get(result.citation, caller)).content, '蓝纸');
});

test('identical excerpts can hide a changed instruction', async (t) => {
  const { service, saved } = await fixture(t, [prefix + '黄纸']);
  const { hits } = await service.search(
    { imageIds: ['candidate'], query },
    caller
  );
  assert.equal(hits[0].excerpt, 'Crate label:');
  assert.notEqual(hits[0].objectId, saved.objectId);
  const result = await reviewCitation(service, caller, saved, query);
  assert.equal(result.action, 'changed');
  assert.equal(result.citation, undefined);
});

for (const [reason, candidate, search = query] of [
  ['missing candidate', ['Tape is white.']],
  ['only a partial match', ['Crate paint is blue.']],
  [
    'two candidates including the original',
    [label, 'Crate label: apply twice.'],
  ],
  ['explicit OR even for the same object', [label], 'crate OR label'],
]) {
  test('request review for ' + reason, async (t) => {
    const { service, receipt, saved } = await fixture(t, candidate);
    const result = await reviewCitation(service, caller, saved, search);
    assert.equal(result.action, 'review');
    assert.equal(result.citation, undefined);
    await receipt(result.receiptId);
  });
}

test('never silently shorten a saved quote to fit the host excerpt limit', async (t) => {
  const { service, saved } = await fixture(t, [label]);
  await assert.rejects(
    reviewCitation(service, caller, { ...saved, start: 0 }, query),
    /range/i
  );
});

test('a stale root and denied caller are errors, not review decisions', async (t) => {
  const { service, saved, mounts } = await fixture(t, [label]);
  const stale = { ...saved, stateRoot: mounts[0].stateRoot };
  await assert.rejects(reviewCitation(service, caller, stale, query), {
    code: 'STATE_ROOT_MISMATCH',
  });
  await assert.rejects(
    reviewCitation(service, { agentId: 'other' }, saved, query),
    { code: 'ACCESS_DENIED' }
  );
});

test('the candidate must still allow reading the same object', async (t) => {
  const { service, saved } = await fixture(t, [label], false);
  await assert.rejects(reviewCitation(service, caller, saved, query), {
    code: 'ACCESS_DENIED',
  });
});

test('simultaneous workflows return the receipt for their own selection', async (t) => {
  const { service, saved, receipt } = await fixture(t, [label]);
  const [keep, miss] = await Promise.all(
    [query, 'tape'].map((text) => reviewCitation(service, caller, saved, text))
  );
  assert.equal(keep.action, 'carry');
  assert.equal(miss.action, 'review');
  assert.equal((await receipt(keep.receiptId)).query, query);
  assert.equal((await receipt(miss.receiptId)).query, 'tape');
});
