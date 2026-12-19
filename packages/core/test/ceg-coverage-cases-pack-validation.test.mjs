import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import * as authoring from '../dist/experimental/kar/authoring/index.js';
import { coverageCasesFromDomainPack, domainPackRoot } from '../dist/kar/authoring/index.js';
import { loadDomainDirectory } from '../../cli/bin/kar-produce.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

function loadPack() {
  const loaded = loadDomainDirectory(authoring, path.join(repo, 'domains', 'contracts-v4'));
  assert.equal(loaded.ok, true);
  return loaded.pack;
}

test('coverageCasesFromDomainPack returns structured diagnostics instead of throwing on incomplete or inherited packs', () => {
  const pack = loadPack();
  const validTpl = pack.planTemplates['support-only'];

  // Minimal pack missing conceptKinds/concepts/relations/rules previously threw TypeError in domainPackRoot.
  const minimal = coverageCasesFromDomainPack({
    pack: { planTemplates: { 'support-only': validTpl } },
    proposition: 'May this agreement terminate?',
  });
  assert.equal(minimal.ok, false);
  assert.ok(minimal.diagnostics.length > 0);

  // Pack with missing id/version previously returned ok: true with undefined domainPack metadata.
  const noMeta = coverageCasesFromDomainPack({
    pack: {
      conceptKinds: [],
      concepts: [],
      relations: [],
      rules: [],
      planTemplates: { 'support-only': validTpl },
    },
    proposition: 'May this agreement terminate?',
  });
  assert.equal(noMeta.ok, false);
  assert.ok(noMeta.diagnostics.length > 0);

  // Inherited pack fields must not pass validation.
  const inherited = Object.create(pack);
  inherited.planTemplates = pack.planTemplates;
  const fromInherited = coverageCasesFromDomainPack({
    pack: inherited,
    proposition: 'May this agreement terminate?',
  });
  assert.equal(fromInherited.ok, false);
});

test('coverageCasesFromDomainPack rejects whitespace-only propositions/queries and reserved template names while preserving valid packs', () => {
  const pack = loadPack();

  const blankProp = coverageCasesFromDomainPack({
    pack,
    templates: ['support-only'],
    proposition: '   ',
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

  const reservedTpl = coverageCasesFromDomainPack({
    pack,
    templates: ['__proto__'],
    proposition: 'May this agreement terminate?',
  });
  assert.equal(reservedTpl.ok, false);
  assert.equal(reservedTpl.diagnostics[0].code, 'CEG_DOMAIN_PLAN_INVALID');
  assert.match(reservedTpl.diagnostics[0].message, /invalid/i);

  // Valid contracts-v4 pack still expands and matches domainPackRoot.
  const ok = coverageCasesFromDomainPack({
    pack,
    templates: ['support-only'],
    proposition: 'May this agreement terminate?',
  });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.domainPack.id, pack.id);
    assert.equal(ok.domainPack.version, pack.version);
    assert.equal(ok.domainPack.root, domainPackRoot(pack));
    assert.equal(ok.cases.length, 1);
  }
});
