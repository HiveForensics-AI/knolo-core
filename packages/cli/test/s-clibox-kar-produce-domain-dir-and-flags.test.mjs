import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { loadDomainDirectory, runKarProduce } from '../bin/kar-produce.mjs';

test('loadDomainDirectory rejects prototype-stripped errors, non-array rules, and reserved plan template names', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-kar-produce-'));
  try {
    writeFileSync(path.join(dir, 'domain.yaml'), 'id: test\n', 'utf8');

    const strippedErr = Object.setPrototypeOf(new Error('x'), null);
    const fakeAuthoring = {
      parseAuthoringDocument: () => ({ ok: true, value: strippedErr }),
      interpretDomainPack: (v) => ({ ok: true, pack: v, diagnostics: [] }),
    };
    const errRes = loadDomainDirectory(fakeAuthoring, dir);
    assert.equal(errRes.ok, false);
    assert.equal(errRes.diagnostics[0].code, 'CEG_DOMAIN_INVALID');

    // Revoked Proxy and prototype-stripped WeakRef/FinalizationRegistry/Promise fail closed.
    const { proxy: revokedDoc, revoke } = Proxy.revocable({ id: 'test' }, {});
    revoke();
    const strippedWeakRef = Object.setPrototypeOf(new WeakRef({}), null);
    const strippedRegistry = Object.setPrototypeOf(
      new FinalizationRegistry(() => {}),
      null
    );
    const strippedPromise = Object.setPrototypeOf(Promise.resolve(1), null);
    const strippedRejected = Object.setPrototypeOf(
      Promise.reject(new Error('silent')),
      null
    );
    Promise.prototype.then.call(
      strippedRejected,
      () => {},
      () => {}
    );
    for (const exotic of [
      revokedDoc,
      strippedWeakRef,
      strippedRegistry,
      strippedPromise,
      strippedRejected,
    ]) {
      const res = loadDomainDirectory(
        {
          parseAuthoringDocument: () => ({ ok: true, value: exotic }),
          interpretDomainPack: (v) => ({ ok: true, pack: v, diagnostics: [] }),
        },
        dir
      );
      assert.equal(res.ok, false);
      assert.equal(res.diagnostics[0].code, 'CEG_DOMAIN_INVALID');
    }

    // Revoked Proxy in rules field fails closed as non-array.
    const { proxy: revokedRules, revoke: revokeRules } = Proxy.revocable([], {});
    revokeRules();
    const revokedRulesRes = loadDomainDirectory(
      {
        parseAuthoringDocument: () => ({ ok: true, value: { id: 'test', rules: revokedRules } }),
        interpretDomainPack: (v) => ({ ok: true, pack: v, diagnostics: [] }),
      },
      dir
    );
    assert.equal(revokedRulesRes.ok, false);
    assert.match(revokedRulesRes.diagnostics[0].message, /must be an array/);

    // Non-array rules field must fail cleanly instead of ignoring rules/
    const badRulesRes = loadDomainDirectory(
      {
        parseAuthoringDocument: () => ({ ok: true, value: { id: 'test', rules: 'not-an-array' } }),
        interpretDomainPack: (v) => ({ ok: true, pack: v, diagnostics: [] }),
      },
      dir
    );
    assert.equal(badRulesRes.ok, false);
    assert.match(badRulesRes.diagnostics[0].message, /must be an array/);

    // Inline planTemplates with __proto__ or reserved key must fail cleanly
    const protoPlans = JSON.parse('{"__proto__":{"x":1}}');
    const badProtoRes = loadDomainDirectory(
      {
        parseAuthoringDocument: () => ({ ok: true, value: { id: 'test', planTemplates: protoPlans } }),
        interpretDomainPack: (v) => ({ ok: true, pack: v, diagnostics: [] }),
      },
      dir
    );
    assert.equal(badProtoRes.ok, false);
    assert.match(badProtoRes.diagnostics[0].message, /__proto__/);

    // File named constructor.json inside plans/ must be rejected
    mkdirSync(path.join(dir, 'plans'));
    writeFileSync(path.join(dir, 'plans', 'constructor.json'), '{}', 'utf8');
    const badFileRes = loadDomainDirectory(
      {
        parseAuthoringDocument: () => ({ ok: true, value: { id: 'test' } }),
        interpretDomainPack: (v) => ({ ok: true, pack: v, diagnostics: [] }),
      },
      dir
    );
    assert.equal(badFileRes.ok, false);
    assert.match(badFileRes.diagnostics[0].message, /Invalid plan template name/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('runKarProduce rejects inherited flags via prototype chain and whitespace-only required flags', async () => {
  const inheritedFlags = Object.create({ image: 'x.knolo', domain: 'd', out: 'o.json' });
  await assert.rejects(
    () => runKarProduce('produce', ['rules'], inheritedFlags),
    /Missing --image/
  );
  await assert.rejects(
    () => runKarProduce('produce', ['rules'], { image: '   ', domain: 'd', out: 'o.json' }),
    /Missing --image/
  );
});
