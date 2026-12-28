import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import * as authoring from '../dist/experimental/kar/authoring/index.js';
import { coverageCasesFromDomainPack } from '../dist/kar/authoring/index.js';
import { loadDomainDirectory } from '../../cli/bin/kar-produce.mjs';

const repo = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../..'
);

function reparent(value, proto, props) {
  Object.setPrototypeOf(value, proto);
  return Object.assign(value, props);
}

test('coverageCasesFromDomainPack rejects prototype-stripped exotic built-ins and revoked proxies cleanly', () => {
  const loaded = loadDomainDirectory(
    authoring,
    path.join(repo, 'domains', 'contracts-v4')
  );
  assert.equal(loaded.ok, true);
  const base = {
    pack: loaded.pack,
    proposition: 'May this agreement terminate?',
  };
  const revoked = Proxy.revocable({ ...base }, {});
  revoked.revoke();

  const exotics = [
    reparent(new WeakRef({}), Object.prototype, base),
    reparent(new WeakRef({}), null, base),
    reparent(new FinalizationRegistry(() => {}), null, base),
    reparent(new Map(), Object.prototype, base),
    reparent(new Date(), null, base),
    reparent(Promise.resolve(), null, base),
    reparent(Object(Symbol('s')), null, base),
    Object.assign(
      vm.runInNewContext('Object.setPrototypeOf(new WeakRef({}), null)'),
      base
    ),
    revoked.proxy,
  ];
  for (const exotic of exotics) {
    const res = coverageCasesFromDomainPack(exotic);
    assert.equal(res.ok, false);
    assert.equal(res.diagnostics[0]?.code, 'CEG_DOMAIN_PLAN_INVALID');
  }
});
