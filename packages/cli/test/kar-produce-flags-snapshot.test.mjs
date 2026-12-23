import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { runKarProduce } from '../bin/kar-produce.mjs';

function captureConsole(fn) {
  const logs = [];
  const originalLog = console.log;
  console.log = (...args) => logs.push(args.join(' '));
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      console.log = originalLog;
    })
    .then(() => logs.join('\n'));
}

test('runKarProduce rejects non-plain flags, non-array positionals, and prototype-inherited positional entries', async (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'kar-produce-proto-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const domainDir = path.join(dir, 'domain');
  mkdirSync(domainDir, { recursive: true });
  writeFileSync(
    path.join(domainDir, 'domain.yaml'),
    JSON.stringify({
      format: 'ceg-domain-1',
      id: 'demo',
      version: '1',
      conceptKinds: [{ id: 'agreement' }],
      concepts: [{ name: 'agreement', kind: 'agreement' }],
      relations: ['permits'],
    })
  );

  for (const badFlags of [null, undefined, 'bad', 42, [], new Date()]) {
    await assert.rejects(
      () => runKarProduce('domain', ['validate', domainDir], badFlags),
      /plain object/
    );
  }

  const inheritedFlags = Object.create({ domain: domainDir, json: true });
  await assert.rejects(
    () => runKarProduce('domain', ['validate'], inheritedFlags),
    /plain object/
  );

  for (const badPositionals of [
    null,
    undefined,
    'validate',
    { 0: 'validate' },
  ]) {
    await assert.rejects(
      () => runKarProduce('domain', badPositionals, {}),
      /must be an array/
    );
  }

  const sparsePositionals = new Array(2);
  Object.setPrototypeOf(
    sparsePositionals,
    Object.assign(Object.create(Array.prototype), {
      0: 'validate',
      1: domainDir,
    })
  );
  const sparseOutput = await captureConsole(() =>
    runKarProduce('domain', sparsePositionals, {})
  );
  assert.match(sparseOutput, /Usage: knolo kar domain/);

  const nullProtoFlags = Object.assign(Object.create(null), { json: true });
  const validOutput = await captureConsole(() =>
    runKarProduce('domain', ['validate', domainDir], nullProtoFlags)
  );
  const parsed = JSON.parse(validOutput);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.id, 'demo');
});

test('runKarProduce snapshots flags in a single pass so getter toggles cannot split auto or out', async (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'kar-produce-snap-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const ontologyPath = path.join(dir, 'ontology.json');
  const mappingPath = path.join(dir, 'mapping.json');
  writeFileSync(
    ontologyPath,
    JSON.stringify({ nodes: [{ id: 'alpha', label: 'Alpha' }] })
  );
  writeFileSync(
    mappingPath,
    JSON.stringify({
      format: 'ceg-ontology-map-1',
      concepts: { path: 'nodes', name: 'id', label: 'label' },
    })
  );

  let autoReads = 0;
  let outReads = 0;
  const outProposal = path.join(dir, 'proposals.json');
  const flippedOut = path.join(dir, 'flipped.json');
  const togglingFlags = {
    input: ontologyPath,
    mapping: mappingPath,
    get auto() {
      autoReads += 1;
      return autoReads > 1;
    },
    get out() {
      outReads += 1;
      return outReads === 1 ? outProposal : flippedOut;
    },
  };

  const stdout = await captureConsole(() =>
    runKarProduce('produce', ['ontology'], togglingFlags)
  );
  assert.equal(autoReads, 1);
  assert.equal(outReads, 1);
  assert.match(
    stdout,
    new RegExp(outProposal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  );
  assert.equal(existsSync(outProposal), true);
  assert.equal(existsSync(flippedOut), false);
  const runDoc = JSON.parse(readFileSync(outProposal, 'utf8'));
  assert.equal(runDoc.format, 'ceg-producer-run-1');
  assert.equal(runDoc.proposals[0].state, 'NEEDS_REVIEW');

  let autoTrueReads = 0;
  let autoOutReads = 0;
  const autoOut = path.join(dir, 'auto.ceg.yaml');
  const autoFlags = {
    input: ontologyPath,
    mapping: mappingPath,
    get auto() {
      autoTrueReads += 1;
      return autoTrueReads === 1;
    },
    get out() {
      autoOutReads += 1;
      return autoOut;
    },
  };

  await captureConsole(() => runKarProduce('produce', ['ontology'], autoFlags));
  assert.equal(autoTrueReads, 1);
  assert.equal(autoOutReads, 1);
  assert.equal(existsSync(autoOut), true);
  assert.equal(existsSync(path.join(dir, 'auto.ceg.production.json')), true);
  assert.match(readFileSync(autoOut, 'utf8'), /alpha/);
});
