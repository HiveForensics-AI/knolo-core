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

test('coverageCasesFromDomainPack rejects non-array templates (including falsy and string values)', () => {
  const pack = loadPack();
  for (const templates of [null, false, 0, '', 'support-only', {}]) {
    const res = coverageCasesFromDomainPack({
      pack,
      proposition: 'May this agreement terminate?',
      templates,
    });
    assert.equal(res.ok, false);
    assert.equal(res.diagnostics[0].code, 'CEG_DOMAIN_PLAN_INVALID');
  }
});

test('coverageCasesFromDomainPack requires own query keys and validates input object', () => {
  const pack = loadPack();
  const inheritedQueries = Object.create({ 'support-only': 'May this agreement terminate?' });
  const res = coverageCasesFromDomainPack({
    pack,
    templates: ['support-only'],
    queries: inheritedQueries,
  });
  assert.equal(res.ok, false);
  assert.equal(res.diagnostics[0].code, 'CEG_DOMAIN_PLAN_INVALID');

  const badInput = coverageCasesFromDomainPack(null);
  assert.equal(badInput.ok, false);

  const ok = coverageCasesFromDomainPack({
    pack,
    templates: ['support-only'],
    queries: { 'support-only': 'May this agreement terminate?' },
  });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.cases.length, 1);
    assert.equal(ok.cases[0].proposition, 'May this agreement terminate?');
  }
});
