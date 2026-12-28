import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createKnowledgeImageV5 } from '@knolo/core';
import { KnoloOpenClawService } from '@knolo/tools';
import { verifiedRanking } from './ranking.mjs';

// Only the first two cards describe how to carry out the duplex check.
const cards = [
  ['duplex.md', 'Duplex roller check\nFeed the striped card twice.'],
  [
    'duplex-setup.md',
    'Duplex check\nRead the roller trace after the second pass.',
  ],
  [
    'roller.md',
    'Roller inventory\nStock counts cannot replace a duplex check.',
  ],
];
const imageId = 'workshop';
const principal = 'box:reader';
const caller = { agentId: 'bench', sessionId: 'rewrite' };
const policy = {
  version: 1,
  default: 'deny',
  rules: ['query', 'read'].map((action) => ({
    effect: 'allow',
    action,
    principal,
    kind: 'chunk',
  })),
};

async function evaluate(dir) {
  const image = createKnowledgeImageV5({
    policy,
    objects: cards.map(([path, text]) => ({
      kind: 'chunk',
      meta: { path },
      bytes: new TextEncoder().encode(text),
    })),
  });
  const target = { imageId, stateRoot: image.stateRoot };
  const path = join(dir, 'workshop.v5');
  const policyPath = join(dir, 'policy.json');
  await writeFile(path, image.bytes);
  await writeFile(policyPath, JSON.stringify(policy));
  const service = await KnoloOpenClawService.create({
    auditDir: join(dir, 'audit'),
    mounts: [
      {
        id: imageId,
        path,
        policyPath,
        principal,
        agents: [caller.agentId],
        stateRoot: image.stateRoot,
        sha256: createHash('sha256').update(image.bytes).digest('hex'),
      },
    ],
  });

  // Map the editorial labels before searching. V5 object order is not
  // input order, and relevance must not be inferred from the first hits.
  const byPath = new Map(image.objects.map((o) => [o.meta.path, o.id]));
  const [feed, trace, stock] = cards.map(([name]) => byPath.get(name));
  assert.ok(feed && trace && stock);
  const gold = { ...target, reference_context_ids: [feed, trace] };
  const rank = (query, k) => verifiedRanking(service, caller, target, query, k);
  const runs = { gold };
  for (const [name, query, match, order] of [
    ['baseline', 'duplex roller check', 'all', [feed, trace, stock]],
    ['shorter', 'roller', 'all', [stock, feed, trace]],
    ['partial', 'roller ultrasonic', 'partial', [stock, feed, trace]],
    ['empty', 'ultrasonic', 'none', []],
  ]) {
    // Check that each prefix is also what a host requesting k would see.
    for (const k of [1, 2, 3]) {
      const result = await rank(query, k);
      assert.equal(result.match, match);
      assert.deepEqual(result.retrieved_context_ids, order.slice(0, k));
      if (k === 3) runs[name] = result;
    }
  }

  // A real replay failure must propagate even if search returned hits.
  await writeFile(path, 'not the mounted image');
  await assert.rejects(
    rank('roller', 3),
    (error) => error.code === 'IMAGE_INVALID'
  );
  return runs;
}

const dir = await mkdtemp(join(tmpdir(), 'knolo-ragas-'));
try {
  console.log(JSON.stringify(await evaluate(dir)));
} finally {
  await rm(dir, { recursive: true, force: true });
}
