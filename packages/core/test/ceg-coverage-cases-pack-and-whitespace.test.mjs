import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import * as authoring from '../dist/experimental/kar/authoring/index.js';
import { coverageCasesFromDomainPack } from '../dist/kar/authoring/index.js';
import { loadDomainDirectory } from '../../cli/bin/kar-produce.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

function loadPack() {
  const loaded = loadDomainDirectory(authoring, path.join(repo, 'domains', 'contracts-v4'));
  assert.equal(loaded.ok, true);
  return loaded.pack;
}

test('coverageCasesFromDomainPack rejects whitespace-only propositions and queries', () => {
  const pack = loadPack();
  const blankProp = coverageCasesFromDomainPack({
    pack,
    proposition: '   \t  ',
    templates: ['support-only'],
  });
  assert.equal(blankProp.ok, false);
  assert.equal(blankProp.diagnostics[0].code, 'CEG_DOMAIN_PLAN_INVALID');

  const blankQuery = coverageCasesFromDomainPack({
    pack,
    templates: ['support-only'],
    queries: { 'support-only': '   ' },
  });
  assert.equal(blankQuery.ok, false);
  assert.equal(blankQuery.diagnostics[0].code, 'CEG_DOMAIN_PLAN_INVALID');
});

test('coverageCasesFromDomainPack rejects packs missing own id/version or unhashable roots without throwing', () => {
  const pack = loadPack();

  const missingId = coverageCasesFromDomainPack({
    pack: { ...pack, id: '   ' },
    proposition: 'Valid question?',
    templates: ['support-only'],
  });
  assert.equal(missingId.ok, false);
  assert.equal(missingId.diagnostics[0].path, 'pack.id');

  const inheritedVersion = Object.assign(Object.create({ version: '1.0.0' }), {
    ...pack,
  });
  delete inheritedVersion.version;
  const badVersion = coverageCasesFromDomainPack({
    pack: inheritedVersion,
    proposition: 'Valid question?',
    templates: ['support-only'],
  });
  assert.equal(badVersion.ok, false);
  assert.equal(badVersion.diagnostics[0].path, 'pack.version');

  const unhashablePack = {
    ...pack,
    rules: null,
  };
  const badRoot = coverageCasesFromDomainPack({
    pack: unhashablePack,
    proposition: 'Valid question?',
    templates: ['support-only'],
  });
  assert.equal(badRoot.ok, false);
  assert.equal(badRoot.diagnostics[0].code, 'CEG_DOMAIN_PLAN_INVALID');
});
