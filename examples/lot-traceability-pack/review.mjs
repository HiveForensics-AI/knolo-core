// Recompute the joins from independently verified receipt byte ranges. No MCP,
// publisher home, source files or original audit records are required.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mountKnowledgeImageV5 } from '@knolo/core';
import { traceLot } from './trace.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const dir = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.join(here, 'verification');
const imagePath = path.join(dir, 'skills.v5');
const cli = path.join(root, 'packages/cli/bin/knolo.mjs');
const bytes = await readFile(imagePath);
const pin = JSON.parse(
  await readFile(path.join(dir, 'export-report.json'), 'utf8')
).images.find((image) => image.scope === 'skills');
const image = mountKnowledgeImageV5(bytes);
assert.equal(createHash('sha256').update(bytes).digest('hex'), pin.sha256);
assert.equal(image.stateRoot, pin.stateRoot);
const objects = new Map(image.objects.map((object) => [object.id, object]));
const policy = JSON.parse(
  await readFile(path.join(dir, 'policy.json'), 'utf8')
);
const verification = {};

function receiptCommand(command, bundle) {
  return JSON.parse(
    execFileSync(
      process.execPath,
      [cli, 'receipt', command, bundle, '--pack', imagePath],
      { cwd: root, encoding: 'utf8' }
    )
  );
}

async function lookup(query) {
  const bundle = path.join(dir, query + '.receipt.json');
  const report = receiptCommand('verify', bundle);
  const citation = receiptCommand('cite', bundle);
  assert.equal(report.ok, true);
  assert.equal(report.decision, 'allow');
  assert.equal(report.integrity, 'record-and-replay');
  assert.equal(report.redactedCaller, true);
  assert.equal(citation.version, 'knolo-verified-answer-v1');
  assert.equal(citation.pack.stateRoot, pin.stateRoot);
  assert.equal(citation.pack.byteSha256, pin.sha256);

  const received = JSON.parse(await readFile(bundle, 'utf8'));
  assert.deepEqual(received.policy, policy);
  assert.equal(received.principal, 'box:reader');
  const { receipt } = received;
  const { queryResult, authorization, returned } = receipt;
  const { plan, hits } = queryResult;
  // A valid receipt for a different query or a truncated result is not enough.
  assert.equal(receipt.query, query);
  assert.equal(plan.kind, 'chunk');
  assert.deepEqual(plan.filters, []);
  assert.equal(plan.search, null);
  assert.equal(plan.textQuery.mode, 'all');
  assert.deepEqual(plan.textQuery.terms, [
    { text: query.toLowerCase(), phrase: false },
  ]);
  assert.ok(
    hits.length < plan.limit,
    'Search bound reached: refuse incomplete join'
  );
  assert.equal(authorization.deniedHits.length, 0);
  assert.deepEqual(
    returned.map((row) => row.objectId).sort(),
    hits.map((row) => row.objectId).sort()
  );
  verification[query] = { verify: report, cite: citation };

  return returned.map(({ objectId, start, end }) => {
    const object = objects.get(objectId);
    assert.equal(object.kind, 'chunk');
    // These training records are deliberately short. Refuse to join an excerpt
    // that could omit part of a record rather than guess its missing contents.
    assert.equal(start, 0);
    assert.equal(end, object.bytes.length);
    return new TextDecoder('utf-8', { fatal: true }).decode(
      object.bytes.subarray(start, end)
    );
  });
}

const decisions = [
  await traceLot('LOTNOVA17', lookup),
  await traceLot('LOTNOVA170', lookup),
  await traceLot('LOTUNKNOWN99', lookup),
];
assert.deepEqual(decisions, [
  {
    lot: 'LOTNOVA17',
    status: 'records-found',
    assemblies: [
      {
        assembly: 'ASSEMBLYBLUE44',
        units: 8,
        shipments: [{ shipment: 'DISPATCHWEST9', units: 6 }],
        unaccountedUnits: 2,
      },
      {
        assembly: 'ASSEMBLYRED31',
        units: 12,
        shipments: [{ shipment: 'DISPATCHEAST8', units: 12 }],
        unaccountedUnits: 0,
      },
    ],
  },
  {
    lot: 'LOTNOVA170',
    status: 'records-found',
    assemblies: [
      {
        assembly: 'ASSEMBLYGREEN52',
        units: 20,
        shipments: [{ shipment: 'DISPATCHGREEN2', units: 20 }],
        unaccountedUnits: 0,
      },
    ],
  },
  { lot: 'LOTUNKNOWN99', status: 'no-assembly-records', assemblies: [] },
]);

console.log(JSON.stringify({ decisions, verification }, null, 2));
