import assert from 'node:assert/strict';
import test from 'node:test';
import { activate } from '../src/activate.mjs';
import { selfTestSemantics } from '../src/selftest.mjs';

function simpleTokenize(text) {
  return String(text)
    .toLowerCase()
    .split(/[^a-z0-9-]+/)
    .filter(Boolean)
    .map((term) => ({ term }));
}

function makeArtifact() {
  return {
    claims: [
      {
        id: 'c1',
        subject: 'holder',
        object: 'license',
        predicate: 'cancel',
        aliases: ['cancel', 'end contract'],
        evidenceIds: ['B-doc', 'a-doc'],
      },
      {
        id: 'c2',
        subject: 'patronage',
        object: 'season',
        predicate: 'forbid',
        aliases: ['forbid'],
        evidenceIds: ['d2'],
      },
    ],
    edges: [{ from: 'c1', to: 'c2', relation: 'prohibits' }],
  };
}

test('activate validates top-level inputs, handles nullish artifact/claims/edges, and preserves tokenize error/cause', () => {
  const artifact = makeArtifact();
  const revokedObj = Proxy.revocable({}, {});
  revokedObj.revoke();
  const revokedFn = Proxy.revocable(() => [], {});
  revokedFn.revoke();

  const emptyExpected = {
    seeds: [],
    frontiers: { support: [], opposition: [], qualifier: [], temporal: [] },
    semanticIds: [],
  };
  assert.deepEqual(
    activate('cancel', undefined, simpleTokenize),
    emptyExpected
  );
  assert.deepEqual(activate('cancel', null, simpleTokenize), emptyExpected);
  assert.deepEqual(
    activate('cancel', { claims: null, edges: null }, simpleTokenize),
    emptyExpected
  );

  assert.throws(() => activate(null, artifact, simpleTokenize), TypeError);
  assert.throws(() => activate(123, artifact, simpleTokenize), TypeError);
  assert.throws(() => activate('cancel', 42, simpleTokenize), TypeError);
  assert.throws(
    () => activate('cancel', revokedObj.proxy, simpleTokenize),
    TypeError
  );
  assert.throws(() => activate('cancel', artifact, null), TypeError);
  assert.throws(
    () => activate('cancel', artifact, revokedFn.proxy),
    (err) => err instanceof TypeError && err.cause instanceof TypeError
  );
  const customRangeError = new RangeError('tokenizer limit');
  assert.throws(
    () =>
      activate('cancel', artifact, () => {
        throw customRangeError;
      }),
    (err) => err === customRangeError
  );
  assert.throws(
    () => activate('cancel', artifact, () => 'not-an-array'),
    TypeError
  );
  assert.throws(
    () => activate('cancel', artifact, simpleTokenize, null),
    TypeError
  );
  assert.throws(
    () => activate('cancel', artifact, simpleTokenize, revokedObj.proxy),
    TypeError
  );
  assert.throws(
    () => activate('cancel', artifact, simpleTokenize, { typed: 'no' }),
    TypeError
  );
  assert.throws(
    () => activate('cancel', { claims: 'bad', edges: [] }, simpleTokenize),
    TypeError
  );
  assert.throws(
    () => activate('cancel', { claims: [], edges: 'bad' }, simpleTokenize),
    TypeError
  );
});

test('activate rejects oversized arrays with RangeError and resists sparse-array amplification DoS', () => {
  assert.throws(
    () =>
      activate(
        'cancel',
        { claims: new Array(1_000_001), edges: [] },
        simpleTokenize
      ),
    RangeError
  );
  assert.throws(
    () =>
      activate(
        'cancel',
        { claims: [], edges: new Array(1_000_001) },
        simpleTokenize
      ),
    RangeError
  );

  // 300 claims with 1,000,000-length and 50,000-length sparse aliases/evidenceIds must finish in milliseconds
  const sparseMillion = new Array(1_000_000);
  const sparseMedium = new Array(50_000);
  const sparseClaims = Array.from({ length: 300 }, (_, i) => ({
    id: `c-${i}`,
    subject: 'holder',
    object: 'license',
    predicate: 'cancel',
    aliases: i % 2 === 0 ? sparseMillion : sparseMedium,
    evidenceIds: i % 2 === 0 ? sparseMedium : sparseMillion,
  }));
  const started = performance.now();
  const out = activate(
    'cancel',
    { claims: sparseClaims, edges: [] },
    simpleTokenize
  );
  const elapsedMs = performance.now() - started;
  assert.equal(out.seeds.length, 300);
  assert.equal(elapsedMs < 2000, true);
});

test('activate handles throwing getters and preserves Proxy get traps on artifact, claims, and edges', () => {
  const throwingFlags = {
    get typed() {
      throw new Error('boom flag');
    },
  };
  assert.throws(
    () => activate('cancel', { claims: [], edges: [] }, simpleTokenize, throwingFlags),
    TypeError
  );

  const throwingArtifact = {
    get claims() {
      throw new Error('boom claims');
    },
  };
  assert.throws(
    () => activate('cancel', throwingArtifact, simpleTokenize),
    TypeError
  );

  const throwingEdgesArtifact = {
    claims: [],
    get edges() {
      throw new Error('boom edges');
    },
  };
  assert.throws(
    () => activate('cancel', throwingEdgesArtifact, simpleTokenize),
    TypeError
  );

  const throwingClaim = {
    get id() {
      throw new Error('boom claim id');
    },
  };
  const throwingEdge = {
    get from() {
      throw new Error('boom edge from');
    },
  };
  const throwingTermTokenize = () => [
    {
      get term() {
        throw new Error('boom term');
      },
    },
    { term: 'cancel' },
  ];
  const resThrow = activate(
    'cancel',
    { claims: [throwingClaim], edges: [throwingEdge] },
    throwingTermTokenize
  );
  assert.deepEqual(resThrow.seeds, []);

  // Proxy get traps on artifact, claims, and edges must be honored
  let artifactGets = 0;
  let claimGets = 0;
  let edgeGets = 0;
  const base = makeArtifact();
  const proxiedClaim = new Proxy(base.claims[0], {
    get(t, k, r) {
      claimGets += 1;
      return Reflect.get(t, k, r);
    },
  });
  const proxiedEdge = new Proxy(base.edges[0], {
    get(t, k, r) {
      edgeGets += 1;
      return Reflect.get(t, k, r);
    },
  });
  const proxiedArtifact = new Proxy(
    { claims: [proxiedClaim, base.claims[1]], edges: [proxiedEdge] },
    {
      get(t, k, r) {
        artifactGets += 1;
        return Reflect.get(t, k, r);
      },
    }
  );
  const resProxy = activate('cancel', proxiedArtifact, simpleTokenize, {});
  assert.deepEqual(resProxy.seeds, ['c1']);
  assert.equal(artifactGets > 0, true);
  assert.equal(claimGets > 0, true);
  assert.equal(edgeGets > 0, true);
});

test('activate honors isolated flag-off toggles for aliases, typed, reverse, exceptions, and temporal', () => {
  const artifact = {
    claims: [
      {
        id: 'c-root',
        subject: 'guest',
        object: 'booking',
        predicate: 'cancel',
        aliases: ['terminate'],
        evidenceIds: ['d-root'],
      },
      {
        id: 'c-target',
        subject: 'other',
        object: 'item',
        predicate: 'rule',
        aliases: [],
        evidenceIds: ['d-target'],
      },
      {
        id: 'c-rev',
        subject: 'reverse',
        object: 'clause',
        predicate: 'note',
        aliases: [],
        evidenceIds: ['d-rev'],
      },
      {
        id: 'c-qual',
        subject: 'qual',
        object: 'clause',
        predicate: 'note',
        aliases: [],
        evidenceIds: ['d-qual'],
      },
      {
        id: 'c-temp',
        subject: 'temp',
        object: 'clause',
        predicate: 'note',
        aliases: [],
        evidenceIds: ['d-temp'],
      },
    ],
    edges: [
      { from: 'c-root', to: 'c-target', relation: 'supports' },
      { from: 'c-target', to: 'c-target', relation: 'prohibits' },
      { from: 'c-rev', to: 'c-root', relation: 'supports' },
      { from: 'c-root', to: 'c-qual', relation: 'excepts' },
      { from: 'c-root', to: 'c-temp', relation: 'valid_before' },
    ],
  };

  // aliases: false prevents alias-only match 'terminate'
  const noAliases = activate('terminate', artifact, simpleTokenize, {
    aliases: false,
  });
  assert.deepEqual(noAliases.seeds, []);

  // typed: false prevents walking edges to c-target / c-rev
  const noTyped = activate('cancel', artifact, simpleTokenize, {
    typed: false,
  });
  assert.deepEqual(noTyped.seeds, ['c-root']);
  assert.equal(noTyped.frontiers.opposition.includes('d-target'), false);

  // reverse: false prevents walking incoming edge c-rev -> c-root
  const noReverse = activate('cancel', artifact, simpleTokenize, {
    reverse: false,
  });
  assert.equal(noReverse.frontiers.support.includes('d-rev'), false);
  assert.equal(noReverse.frontiers.opposition.includes('d-target'), true);

  // exceptions: false drops qualifier relations
  const noExceptions = activate('cancel', artifact, simpleTokenize, {
    exceptions: false,
  });
  assert.deepEqual(noExceptions.frontiers.qualifier, []);

  // temporal: false drops temporal relations
  const noTemporal = activate('cancel', artifact, simpleTokenize, {
    temporal: false,
  });
  assert.deepEqual(noTemporal.frontiers.temporal, []);
});

test('activate ignores prototype-inherited flags/fields and guards malformed/revoked entries', () => {
  const revokedClaim = Proxy.revocable({ id: 'rc' }, {});
  revokedClaim.revoke();
  const revokedEdge = Proxy.revocable(
    { from: 'c1', to: 'c2', relation: 'prohibits' },
    {}
  );
  revokedEdge.revoke();

  const inheritedFlags = Object.create({
    typed: false,
    aliases: false,
    reverse: false,
    exceptions: false,
    temporal: false,
  });
  const artifact = makeArtifact();
  const resInherited = activate(
    'cancel',
    artifact,
    simpleTokenize,
    inheritedFlags
  );
  assert.deepEqual(resInherited.seeds, ['c1']);
  assert.ok(resInherited.frontiers.opposition.includes('B-doc'));
  assert.ok(resInherited.frontiers.opposition.includes('a-doc'));

  // Malformed, duplicate, and revoked claims/edges must not crash
  const mixedClaims = [
    artifact.claims[0],
    { ...artifact.claims[0] }, // duplicate id 'c1'
    revokedClaim.proxy,
    {
      id: 99,
      subject: 'holder',
      aliases: [123, null],
      evidenceIds: [42],
    },
  ];

  const mixedEdges = [
    { from: 'c1', to: 'c1', relation: 'prohibits' },
    revokedEdge.proxy,
    Object.create({
      from: 'c1',
      to: 'c2',
      relation: 'contradicts',
    }),
  ];

  const resMixed = activate(
    'cancel',
    { claims: mixedClaims, edges: mixedEdges },
    simpleTokenize,
    {}
  );
  assert.deepEqual(resMixed.seeds, ['c1']);
  assert.deepEqual(resMixed.frontiers.opposition, ['B-doc', 'a-doc']);
});

test('activate uses deterministic UTF-16 code-unit sorting and passes selfTestSemantics', async () => {
  const artifact = {
    claims: [
      {
        id: 'a-claim',
        subject: 'holder',
        object: 'license',
        predicate: 'cancel',
        aliases: ['cancel'],
        evidenceIds: ['a-doc', 'B-doc'],
      },
      {
        id: 'B-claim',
        subject: 'holder',
        object: 'license',
        predicate: 'cancel',
        aliases: ['cancel'],
        evidenceIds: ['b-doc', 'A-doc'],
      },
    ],
    edges: [
      { from: 'a-claim', to: 'B-claim', relation: 'supports' },
      { from: 'B-claim', to: 'a-claim', relation: 'supports' },
    ],
  };

  const res = activate('cancel', artifact, simpleTokenize, {});
  assert.deepEqual(res.seeds, ['B-claim', 'a-claim']);
  assert.deepEqual(res.frontiers.support, ['A-doc', 'B-doc', 'a-doc', 'b-doc']);

  // Also verify proxy get traps still work when own properties exist
  const proxiedFlags = new Proxy(
    { aliases: true },
    {
      get(t, k, r) {
        return Reflect.get(t, k, r);
      },
    }
  );
  const resProxy = activate('cancel', artifact, simpleTokenize, proxiedFlags);
  assert.deepEqual(resProxy.seeds, ['B-claim', 'a-claim']);

  await selfTestSemantics(simpleTokenize);
});
