import test from 'node:test';
import assert from 'node:assert/strict';
import { activate } from '../src/activate.mjs';
import { selfTestGeneralization } from '../src/selftest.mjs';

const simpleTokenize = (text) =>
  String(text)
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((term) => ({ term }));

test('activate rejects invalid mode (including hostile objects), non-string query, non-function tokenize, and revoked proxies', () => {
  const artifact = { claims: [] };
  assert.throws(
    () =>
      activate('lantern end', artifact, simpleTokenize, {
        mode: 'invalid-mode',
      }),
    RangeError
  );
  // Hostile flags.mode values must throw RangeError without invoking coercion hooks
  assert.throws(
    () =>
      activate('lantern end', artifact, simpleTokenize, {
        mode: Object.create(null),
      }),
    RangeError
  );
  const revokedMode = Proxy.revocable({}, {});
  revokedMode.revoke();
  assert.throws(
    () =>
      activate('lantern end', artifact, simpleTokenize, {
        mode: revokedMode.proxy,
      }),
    RangeError
  );
  let toStringCalled = false;
  const throwingMode = {
    [Symbol.toPrimitive]() {
      toStringCalled = true;
      throw new Error('should not coerce');
    },
    toString() {
      toStringCalled = true;
      throw new Error('should not coerce');
    },
  };
  assert.throws(
    () =>
      activate('lantern end', artifact, simpleTokenize, {
        mode: throwingMode,
      }),
    RangeError
  );
  assert.equal(toStringCalled, false);

  assert.throws(() => activate(null, artifact, simpleTokenize, {}), TypeError);
  assert.throws(() => activate('lantern end', artifact, null, {}), TypeError);
  assert.throws(
    () => activate('lantern end', artifact, simpleTokenize, null),
    TypeError
  );
  assert.throws(
    () =>
      activate('lantern end', artifact, simpleTokenize, { paraphrases: 'yes' }),
    TypeError
  );

  const revokedArtifact = Proxy.revocable(artifact, {});
  revokedArtifact.revoke();
  assert.throws(
    () => activate('lantern end', revokedArtifact.proxy, simpleTokenize, {}),
    TypeError
  );

  const revokedFlags = Proxy.revocable({ mode: 'dual' }, {});
  revokedFlags.revoke();
  assert.throws(
    () => activate('lantern end', artifact, simpleTokenize, revokedFlags.proxy),
    TypeError
  );

  const revokedTokenize = Proxy.revocable(simpleTokenize, {});
  revokedTokenize.revoke();
  assert.throws(
    () => activate('lantern end', artifact, revokedTokenize.proxy, {}),
    (err) => err instanceof TypeError && err.cause instanceof TypeError
  );

  assert.throws(
    () => activate('lantern end', artifact, () => 'not-an-array', {}),
    TypeError
  );
});

test('activate handles nullish artifact/claims, bounds sparse/huge arrays, and reads evidenceIds[0] in O(1)', () => {
  const emptyExpected = {
    frontiers: { support: [], opposition: [], qualifier: [], temporal: [] },
  };
  assert.deepEqual(
    activate('lantern end', null, simpleTokenize, {}),
    emptyExpected
  );
  assert.deepEqual(
    activate('lantern end', undefined, simpleTokenize, {}),
    emptyExpected
  );
  assert.deepEqual(
    activate('lantern end', { claims: null }, simpleTokenize, {}),
    emptyExpected
  );

  // Huge sparse claims array must fail fast as sparse (TypeError) before looping
  assert.throws(
    () =>
      activate('lantern end', { claims: new Array(1e9) }, simpleTokenize, {}),
    TypeError
  );

  // Sparse evidenceIds with huge length must still read index 0 in O(1) without OOM
  const sparseEvidence = [];
  sparseEvidence[0] = 'd1';
  sparseEvidence[1e9] = 'd2';
  const out = activate(
    'lantern end',
    {
      claims: [
        {
          id: 'c-o1',
          relation: 'supports',
          evidenceIds: sparseEvidence,
          entityAliases: ['lantern'],
          actionAliases: ['end'],
        },
      ],
    },
    simpleTokenize,
    {}
  );
  assert.deepEqual(out.frontiers.support, ['d1']);
});

test('activate ignores inherited prototype fields (including surfaceEntity/surfaceAction with paraphrases:false) and preserves Proxy get traps', () => {
  const inheritedFlags = Object.create({
    mode: 'action-only',
    paraphrases: false,
  });
  const inheritedClaim = Object.create({
    id: 'c-leaked',
    relation: 'prohibits',
    evidenceIds: ['d-leaked'],
    entityAliases: ['lantern'],
    actionAliases: ['end'],
  });
  const revokedClaim = Proxy.revocable({ id: 'c-dead' }, {});
  revokedClaim.revoke();

  const validClaim = Object.create(null);
  validClaim.id = 'c-ok';
  validClaim.relation = 'prohibits';
  validClaim.evidenceIds = ['d-ok'];
  validClaim.entityAliases = [42, null, '', 'lantern'];
  validClaim.actionAliases = ['end'];

  let proxyGets = 0;
  const proxiedClaim = new Proxy(validClaim, {
    get(target, prop, receiver) {
      proxyGets += 1;
      return Reflect.get(target, prop, receiver);
    },
  });

  const result = activate(
    'lantern end',
    { claims: [null, inheritedClaim, revokedClaim.proxy, proxiedClaim] },
    simpleTokenize,
    inheritedFlags
  );
  assert.deepEqual(result.frontiers.opposition, ['d-ok']);
  assert.equal(proxyGets > 0, true);

  // paraphrases: false must ignore prototype-inherited surfaceEntity/surfaceAction
  const inheritedSurfaceClaim = Object.create({
    surfaceEntity: ['lantern'],
    surfaceAction: ['end'],
  });
  inheritedSurfaceClaim.id = 'c-surf-inherited';
  inheritedSurfaceClaim.relation = 'supports';
  inheritedSurfaceClaim.evidenceIds = ['d-surf-leaked'];
  const ownSurfaceClaim = {
    id: 'c-surf-own',
    relation: 'supports',
    evidenceIds: ['d-surf-own'],
    surfaceEntity: ['lantern'],
    surfaceAction: ['end'],
  };
  const surfRes = activate(
    'lantern end',
    { claims: [inheritedSurfaceClaim, ownSurfaceClaim] },
    simpleTokenize,
    { paraphrases: false }
  );
  assert.deepEqual(surfRes.frontiers.support, ['d-surf-own']);
});

test('activate uses deterministic code-unit ordering independent of localeCompare and passes selfTestGeneralization', () => {
  // Code-unit order places uppercase 'B' (66) before lowercase 'a' (97),
  // whereas en-US localeCompare places 'a' before 'B'.
  const artifact = {
    claims: [
      {
        id: 'c1',
        relation: 'supports',
        evidenceIds: ['a-doc'],
        entityAliases: ['lantern'],
        actionAliases: ['end'],
      },
      {
        id: 'c2',
        relation: 'supports',
        evidenceIds: ['B-doc'],
        entityAliases: ['lantern'],
        actionAliases: ['end'],
      },
    ],
  };
  const out = activate('lantern end', artifact, simpleTokenize, {});
  assert.deepEqual(out.frontiers.support, ['B-doc', 'a-doc']);

  // Existing generalization selftest (including BANNED source check) must pass
  selfTestGeneralization(simpleTokenize);
});
