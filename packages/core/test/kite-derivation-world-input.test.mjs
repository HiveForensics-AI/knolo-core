import assert from 'node:assert/strict';
import test from 'node:test';
import {
  KiteError,
  deriveKiteWorld,
  invarianceRoot,
  labelKiteWorld,
} from '../dist/kite/index.js';

function kiteError(code, message, path) {
  return (error) =>
    error instanceof KiteError &&
    error.code === code &&
    error.message === message &&
    error.path === path;
}

const graphError = (message, path) =>
  kiteError('KITE_GRAPH_INVALID', message, path);

const rules = () => ({
  format: 'knolo-kite-rules-1',
  proposition: 'p',
  support: [],
  oppose: [],
  require: [],
  conflicts: [],
  completeness: [],
});

function world() {
  return {
    format: 'knolo-kite-world-1',
    question: 'q',
    asOf: null,
    stateRoot: 'sha256-' + '0'.repeat(64),
    semanticRoot: null,
    obligations: [
      { id: 'a', kind: 'evidence', met: true, hitIds: ['h1'], sources: ['s1'] },
    ],
    rules: { ...rules(), support: ['a'] },
    completeness: { format: 'knolo-kite-completeness-1', declarations: [] },
    changes: [],
    bounds: {
      maxVariants: 16,
      maxCounterfactualChanges: 2,
      maxGraphNodes: 16,
      maxRetrievals: 16,
    },
  };
}

function without(target, key) {
  const copy = structuredClone(target);
  delete copy[key];
  return copy;
}

test('deriveKiteWorld and labelKiteWorld report an unreadable world with a KiteError', () => {
  const cases = [
    [null, 'world must be an object.', 'world'],
    [undefined, 'world must be an object.', 'world'],
    [[], 'world.obligations must be an array.', 'world.obligations'],
    [{}, 'world.obligations must be an array.', 'world.obligations'],
    [
      { obligations: {}, rules: rules() },
      'world.obligations must be an array.',
      'world.obligations',
    ],
    [{ obligations: [] }, 'world.rules must be an object.', 'world.rules'],
  ];
  for (const [value, message, path] of cases) {
    assert.throws(
      () => deriveKiteWorld(value),
      graphError(message, path),
      JSON.stringify(value)
    );
  }
  for (const value of [null, undefined]) {
    assert.throws(
      () => labelKiteWorld(new Set(), value),
      graphError('world must be an object.', 'world'),
      JSON.stringify(value)
    );
  }
  assert.throws(
    () => labelKiteWorld(new Set(), []),
    graphError('world.rules must be an object.', 'world.rules')
  );
  assert.throws(
    () => labelKiteWorld(new Set(), {}),
    graphError('world.rules must be an object.', 'world.rules')
  );
  const noSupport = without(world(), 'rules');
  noSupport.rules = {};
  assert.throws(
    () => labelKiteWorld(new Set(['a']), noSupport),
    graphError('world.rules.support must be an array.', 'world.rules.support')
  );
});

test('deriveKiteWorld reports missing changes, bounds and completeness declarations', () => {
  assert.throws(
    () => deriveKiteWorld(without(world(), 'changes')),
    graphError('world.changes must be an array.', 'world.changes')
  );
  assert.throws(
    () => deriveKiteWorld(without(world(), 'bounds')),
    graphError('world.bounds must be an object.', 'world.bounds')
  );
  const noCompleteness = world();
  noCompleteness.completeness = {};
  assert.throws(
    () => deriveKiteWorld(noCompleteness),
    graphError(
      'world.completeness.declarations must be an array.',
      'world.completeness.declarations'
    )
  );
  const noRulesCompleteness = world();
  delete noRulesCompleteness.rules.completeness;
  // labelKiteWorld reads rules.completeness before any validator does, so it
  // reports the error that validator already uses.
  assert.throws(
    () => labelKiteWorld(new Set(['a']), noRulesCompleteness),
    kiteError(
      'KITE_RULES_INVALID',
      'Completeness rules must be an array.',
      'rules.completeness'
    )
  );
});

test('worlds that return a result today keep that result', () => {
  // An out-of-bounds world returns BOUND_EXCEEDED before the labeling reads
  // completeness, support, oppose, require or conflicts.
  for (const key of ['support', 'oppose', 'require', 'conflicts']) {
    const bounded = world();
    bounded.bounds.maxVariants = 0;
    delete bounded.rules[key];
    assert.equal(deriveKiteWorld(bounded).verdict, 'BOUND_EXCEEDED', key);
  }
  const boundedNoCompleteness = world();
  boundedNoCompleteness.bounds.maxVariants = 0;
  delete boundedNoCompleteness.completeness;
  assert.equal(
    deriveKiteWorld(boundedNoCompleteness).verdict,
    'BOUND_EXCEEDED'
  );

  // Invalid bounds are reported before changes are read.
  const invalidBounds = without(world(), 'changes');
  invalidBounds.bounds.maxVariants = -1;
  assert.throws(
    () => deriveKiteWorld(invalidBounds),
    kiteError(
      'BOUND_EXCEEDED',
      'KITE bounds maxVariants and maxCounterfactualChanges must be non-negative safe integers.',
      'bounds'
    )
  );

  // labelKiteWorld returns REFUTED or UNDERDETERMINED before it reads
  // rules.conflicts.
  const refuted = world();
  refuted.obligations = [
    { id: 'a', kind: 'evidence', met: false, hitIds: [], sources: [] },
    { id: 'b', kind: 'evidence', met: true, hitIds: [], sources: [] },
  ];
  refuted.rules.support = ['a'];
  refuted.rules.oppose = ['b'];
  delete refuted.rules.conflicts;
  assert.equal(labelKiteWorld(new Set(['b']), refuted), 'REFUTED');

  const underdetermined = world();
  underdetermined.obligations[0].met = false;
  underdetermined.rules.support = [];
  underdetermined.rules.require = ['a'];
  delete underdetermined.rules.conflicts;
  assert.equal(labelKiteWorld(new Set(), underdetermined), 'UNDERDETERMINED');

  // Existing validator errors keep their code and path.
  const noRequire = world();
  delete noRequire.rules.require;
  assert.throws(
    () => deriveKiteWorld(noRequire),
    kiteError(
      'KITE_RULES_INVALID',
      'Require ids must be an array.',
      'rules.require'
    )
  );
  const noRulesCompleteness = world();
  delete noRulesCompleteness.rules.completeness;
  assert.throws(
    () => deriveKiteWorld(noRulesCompleteness),
    kiteError(
      'KITE_RULES_INVALID',
      'Completeness rules must be an array.',
      'rules.completeness'
    )
  );
});

test('a readable world still derives and labels as before', () => {
  const derived = deriveKiteWorld(world());
  assert.equal(derived.verdict, 'WARRANTED_IN_SCOPE');
  assert.equal(labelKiteWorld(new Set(['a']), world()), 'SUPPORTED_CLOSED');
  // labelKiteWorld does not read changes or bounds.
  const partial = world();
  delete partial.changes;
  delete partial.bounds;
  assert.equal(labelKiteWorld(new Set(['a']), partial), 'SUPPORTED_CLOSED');
});

test('labelKiteWorld and deriveKiteWorld read each validated container once per call', () => {
  const base = world();
  const counts = {
    support: 0,
    oppose: 0,
    obligations: 0,
    conflicts: 0,
    rulesCompleteness: 0,
    completeness: 0,
    declarations: 0,
    bounds: 0,
    changes: 0,
  };
  const labelWorld = {
    ...base,
    get obligations() {
      counts.obligations += 1;
      return counts.obligations === 1 ? base.obligations : null;
    },
    get completeness() {
      counts.completeness += 1;
      return counts.completeness === 1
        ? {
            format: base.completeness.format,
            get declarations() {
              counts.declarations += 1;
              return counts.declarations === 1
                ? base.completeness.declarations
                : null;
            },
          }
        : null;
    },
    rules: {
      ...base.rules,
      get support() {
        counts.support += 1;
        return counts.support === 1 ? base.rules.support : null;
      },
      get oppose() {
        counts.oppose += 1;
        return counts.oppose === 1 ? base.rules.oppose : null;
      },
      get conflicts() {
        counts.conflicts += 1;
        return counts.conflicts === 1 ? base.rules.conflicts : null;
      },
      get completeness() {
        counts.rulesCompleteness += 1;
        return counts.rulesCompleteness === 1 ? base.rules.completeness : null;
      },
    },
  };
  assert.equal(labelKiteWorld(new Set(['a']), labelWorld), 'SUPPORTED_CLOSED');
  assert.deepEqual(
    {
      support: counts.support,
      oppose: counts.oppose,
      obligations: counts.obligations,
      conflicts: counts.conflicts,
      rulesCompleteness: counts.rulesCompleteness,
      completeness: counts.completeness,
      declarations: counts.declarations,
    },
    {
      support: 1,
      oppose: 1,
      obligations: 1,
      conflicts: 1,
      rulesCompleteness: 1,
      completeness: 1,
      declarations: 1,
    }
  );

  // deriveKiteWorld reads obligations, bounds and changes once before returning
  // BOUND_EXCEEDED (when invarianceRoot is not called).
  const outOfBounds = {
    ...world(),
    get bounds() {
      counts.bounds += 1;
      return counts.bounds === 1
        ? { maxVariants: 0, maxCounterfactualChanges: 1 }
        : null;
    },
    get changes() {
      counts.changes += 1;
      return counts.changes === 1 ? base.changes : null;
    },
  };
  assert.equal(deriveKiteWorld(outOfBounds).verdict, 'BOUND_EXCEEDED');
  assert.equal(counts.bounds, 1);
  assert.equal(counts.changes, 1);
});

test('deriveKiteWorld full derivation with multiple variants reads every world container and element once', () => {
  const base = world();
  base.obligations = [
    { id: 'a', kind: 'evidence', met: true, hitIds: ['h1'], sources: ['s1'] },
    { id: 'b', kind: 'evidence', met: false, hitIds: [], sources: [] },
  ];
  base.rules.support = ['a'];
  base.rules.oppose = [];
  base.rules.require = ['a'];
  base.rules.completeness = [{ id: 'r1', collection: 'c1', obligationId: 'b' }];
  base.completeness = {
    declarations: [{ id: 'r1', collection: 'c1', signed: true }],
  };
  base.changes = [
    { id: 'ch1', kind: 'retract', obligationId: 'a' },
    { id: 'ch2', kind: 'amend', obligationId: 'b' },
  ];
  base.bounds = {
    maxVariants: 16,
    maxCounterfactualChanges: 2,
    maxGraphNodes: 16,
    maxRetrievals: 16,
  };

  const counts = {
    obligations: 0,
    rules: 0,
    bounds: 0,
    changes: 0,
    completeness: 0,
    support: 0,
    oppose: 0,
    require: 0,
    conflicts: 0,
    rulesCompleteness: 0,
    declarations: 0,
    obAId: 0,
    ch1Id: 0,
  };

  const obA = {
    kind: 'evidence',
    met: true,
    hitIds: ['h1'],
    sources: ['s1'],
    get id() {
      counts.obAId += 1;
      return counts.obAId === 1 ? 'a' : 'tampered';
    },
  };
  const ch1 = {
    kind: 'retract',
    obligationId: 'a',
    get id() {
      counts.ch1Id += 1;
      return counts.ch1Id === 1 ? 'ch1' : 'tampered';
    },
  };

  const oneShotWorld = {
    format: base.format,
    question: base.question,
    asOf: base.asOf,
    stateRoot: base.stateRoot,
    semanticRoot: base.semanticRoot,
    get obligations() {
      counts.obligations += 1;
      return counts.obligations === 1 ? [obA, base.obligations[1]] : null;
    },
    get rules() {
      counts.rules += 1;
      return counts.rules === 1
        ? {
            format: base.rules.format,
            proposition: base.rules.proposition,
            get support() {
              counts.support += 1;
              return counts.support === 1 ? base.rules.support : null;
            },
            get oppose() {
              counts.oppose += 1;
              return counts.oppose === 1 ? base.rules.oppose : null;
            },
            get require() {
              counts.require += 1;
              return counts.require === 1 ? base.rules.require : null;
            },
            get conflicts() {
              counts.conflicts += 1;
              return counts.conflicts === 1 ? base.rules.conflicts : null;
            },
            get completeness() {
              counts.rulesCompleteness += 1;
              return counts.rulesCompleteness === 1
                ? base.rules.completeness
                : null;
            },
          }
        : null;
    },
    get bounds() {
      counts.bounds += 1;
      return counts.bounds === 1 ? base.bounds : null;
    },
    get changes() {
      counts.changes += 1;
      return counts.changes === 1 ? [ch1, base.changes[1]] : null;
    },
    get completeness() {
      counts.completeness += 1;
      return counts.completeness === 1
        ? {
            get declarations() {
              counts.declarations += 1;
              return counts.declarations === 1
                ? base.completeness.declarations
                : null;
            },
          }
        : null;
    },
  };

  const derived = deriveKiteWorld(oneShotWorld);
  assert.ok(
    derived.invarianceRoot && derived.invarianceRoot.startsWith('sha256-')
  );
  assert.equal(derived.worldsChecked, 4);
  assert.deepEqual(counts, {
    obligations: 1,
    rules: 1,
    bounds: 1,
    changes: 1,
    completeness: 1,
    support: 1,
    oppose: 1,
    require: 1,
    conflicts: 1,
    rulesCompleteness: 1,
    declarations: 1,
    obAId: 1,
    ch1Id: 1,
  });
});

test('signed completeness copy is immune to own __proto__, constructor and prototype properties', () => {
  const w = world();
  const comp = { declarations: [] };
  Object.defineProperty(comp, '__proto__', {
    value: { polluted: true },
    enumerable: true,
    configurable: true,
  });
  Object.defineProperty(comp, 'constructor', {
    value: 'custom',
    enumerable: true,
    configurable: true,
  });
  Object.defineProperty(comp, 'prototype', {
    value: 'custom',
    enumerable: true,
    configurable: true,
  });
  w.completeness = comp;
  assert.equal(labelKiteWorld(new Set(['a']), w), 'SUPPORTED_CLOSED');
  assert.equal({}.polluted, undefined);
});

test('deriveKiteWorld rejects sparse arrays and ignores redefined array methods', () => {
  const sparseWorld = world();
  sparseWorld.obligations = new Array(1);
  // main throws a TypeError here (new Map on a sparse array); the hole is
  // reported with the sparse-hole wording and dotted path used by invariance.ts.
  assert.throws(
    () => deriveKiteWorld(sparseWorld),
    graphError(
      'world.obligations[0] must not be a sparse hole.',
      'world.obligations.0'
    )
  );

  const w = world();
  let mapCalled = false;
  w.obligations.map = () => {
    mapCalled = true;
    return [];
  };
  const derived = deriveKiteWorld(w);
  assert.equal(mapCalled, false);
  assert.equal(derived.verdict, 'WARRANTED_IN_SCOPE');
});

test('deriveKiteWorld reads completeness.format once and preserves invarianceRoot(world) parity', () => {
  const w = world();
  w.obligations = [
    { id: 'a', kind: 'evidence', met: true, hitIds: ['h1'], sources: ['s1'] },
    { id: 'b', kind: 'evidence', met: false, hitIds: [], sources: [] },
  ];
  w.rules.completeness = [{ id: 'r1', collection: 'c1', obligationId: 'b' }];
  w.completeness = {
    format: 'knolo-kite-completeness-1',
    declarations: [{ id: 'r1', collection: 'c1', signed: true }],
  };
  const expectedRoot = invarianceRoot(w);
  let formatReads = 0;
  const instrumented = {
    ...w,
    completeness: {
      get format() {
        formatReads += 1;
        return 'knolo-kite-completeness-1';
      },
      declarations: w.completeness.declarations,
    },
  };
  const derived = deriveKiteWorld(instrumented);
  assert.equal(derived.invarianceRoot, expectedRoot);
  assert.equal(formatReads, 1);
});

test('labelKiteWorld and deriveKiteWorld honor inherited properties on Object.create / class instances while preserving invarianceRoot own-property enforcement', () => {
  const base = world();
  base.obligations = [
    { id: 'a', kind: 'evidence', met: true, hitIds: ['h1'], sources: ['s1'] },
    { id: 'b', kind: 'evidence', met: true, hitIds: ['h2'], sources: ['s2'] },
  ];
  base.rules.support = ['a'];
  base.rules.conflicts = [Object.create({ left: 'a', right: 'b' })];

  // Inherited conflict pair must be detected instead of silently emptied.
  assert.equal(labelKiteWorld(new Set(['a', 'b']), base), 'CONFLICTED');
  assert.equal(
    labelKiteWorld(new Set(['a', 'b']), Object.create(base)),
    'CONFLICTED'
  );

  // Class instance with prototype getters on changes is honored by counterfactuals,
  // while inherited rules.completeness / declarations keep completeness.ts own-property rejection.
  class ProtoRule {
    get id() {
      return 'r1';
    }
    get collection() {
      return 'c1';
    }
    get obligationId() {
      return 'b';
    }
  }
  const compWorld = world();
  compWorld.obligations = [
    { id: 'a', kind: 'evidence', met: true, hitIds: ['h1'], sources: ['s1'] },
    { id: 'b', kind: 'evidence', met: false, hitIds: [], sources: [] },
  ];
  compWorld.rules.completeness = [new ProtoRule()];
  assert.throws(
    () => labelKiteWorld(new Set(['a']), compWorld),
    kiteError(
      'KITE_RULES_INVALID',
      'Completeness rule must have own string id, collection, and obligationId.',
      'completeness.0'
    )
  );

  class ProtoChange {
    get id() {
      return 'ch1';
    }
    get kind() {
      return 'retract';
    }
    get obligationId() {
      return 'a';
    }
  }
  const changeWorld = world();
  changeWorld.changes = [new ProtoChange()];
  // Reaches invarianceRoot after applying the inherited change; invarianceRoot enforces own id.
  assert.throws(
    () => deriveKiteWorld(changeWorld),
    graphError(
      'world.changes.0.id must be an own property.',
      'world.changes.0.id'
    )
  );

  // Early BOUND_EXCEEDED on Object.create(world()) still succeeds like main.
  const bounded = world();
  bounded.bounds.maxVariants = 0;
  assert.equal(
    deriveKiteWorld(Object.create(bounded)).verdict,
    'BOUND_EXCEEDED'
  );

  // Full deriveKiteWorld on Object.create(world()) still enforces invarianceRoot own-property check.
  assert.throws(
    () => deriveKiteWorld(Object.create(world())),
    graphError('world.bounds must be an own property.', 'world.bounds')
  );
});

test('deriveKiteWorld and labelKiteWorld reject null elements, revoked Proxies, and sparse hitIds/sources with KiteError', () => {
  const nullObl = world();
  nullObl.obligations = [null];
  assert.throws(
    () => deriveKiteWorld(nullObl),
    graphError('world.obligations.0 must be an object.', 'world.obligations.0')
  );
  assert.throws(
    () => labelKiteWorld(new Set(), nullObl),
    graphError('world.obligations.0 must be an object.', 'world.obligations.0')
  );

  const nullChange = world();
  nullChange.changes = [null];
  assert.throws(
    () => deriveKiteWorld(nullChange),
    graphError('world.changes.0 must be an object.', 'world.changes.0')
  );

  const nullConflict = world();
  nullConflict.rules.conflicts = [null];
  assert.throws(
    () => labelKiteWorld(new Set(['a']), nullConflict),
    graphError(
      'world.rules.conflicts.0 must be an object.',
      'world.rules.conflicts.0'
    )
  );

  const nullRuleComp = world();
  nullRuleComp.rules.completeness = [null];
  assert.throws(
    () => deriveKiteWorld(nullRuleComp),
    kiteError(
      'KITE_RULES_INVALID',
      'Completeness rule must be an object.',
      'completeness.0'
    )
  );

  const revObj = Proxy.revocable({}, {});
  revObj.revoke();
  assert.throws(
    () => deriveKiteWorld(revObj.proxy),
    graphError('world must be an object.', 'world')
  );

  const revArr = Proxy.revocable([], {});
  revArr.revoke();
  const revOblWorld = world();
  revOblWorld.obligations = revArr.proxy;
  assert.throws(
    () => deriveKiteWorld(revOblWorld),
    graphError('world.obligations must be an array.', 'world.obligations')
  );

  const revReqWorld = world();
  revReqWorld.rules.require = revArr.proxy;
  assert.throws(
    () => deriveKiteWorld(revReqWorld),
    kiteError(
      'KITE_RULES_INVALID',
      'Require ids must be an array.',
      'rules.require'
    )
  );

  const sparseHitIds = world();
  sparseHitIds.obligations[0].hitIds = new Array(1);
  assert.throws(
    () => deriveKiteWorld(sparseHitIds),
    graphError(
      'world.obligations.0.hitIds[0] must not be a sparse hole.',
      'world.obligations.0.hitIds.0'
    )
  );

  const sparseUnmetSources = world();
  sparseUnmetSources.obligations[0].met = false;
  sparseUnmetSources.obligations[0].sources = new Array(1);
  assert.throws(
    () => deriveKiteWorld(sparseUnmetSources),
    graphError(
      'world.obligations.0.sources[0] must not be a sparse hole.',
      'world.obligations.0.sources.0'
    )
  );
});

test('deriveKiteWorld rejects non-boolean obligation.met via invarianceRoot parity and reads met once', () => {
  for (const invalidMet of ['false', 'true', 0, 1, null, undefined, {}, []]) {
    let metReads = 0;
    const w = world();
    w.obligations = [
      {
        id: 'a',
        kind: 'evidence',
        get met() {
          metReads += 1;
          return invalidMet;
        },
        hitIds: ['h1'],
        sources: ['s1'],
      },
    ];
    assert.throws(
      () => deriveKiteWorld(w),
      (error) =>
        error instanceof KiteError && error.code === 'KITE_GRAPH_INVALID'
    );
    assert.equal(metReads, 1);
  }
});

test('deriveKiteWorld checks bounds before reading change elements and preserves rules.require error order', () => {
  // Out-of-bounds world must return BOUND_EXCEEDED without touching change elements.
  let elementRead = false;
  const bounded = world();
  bounded.bounds.maxVariants = 1;
  bounded.bounds.maxCounterfactualChanges = 2;
  const changes = [
    { id: 'c1', kind: 'retract', obligationId: 'a' },
    { id: 'c2', kind: 'retract', obligationId: 'a' },
  ];
  Object.defineProperty(changes, 0, {
    enumerable: true,
    configurable: true,
    get() {
      elementRead = true;
      throw new Error('should not read change element when out of bounds');
    },
  });
  bounded.changes = changes;
  assert.equal(deriveKiteWorld(bounded).verdict, 'BOUND_EXCEEDED');
  assert.equal(elementRead, false);

  // Missing rules.require must take precedence over invalid world.changes[0] (matching main).
  const badRequireAndChange = world();
  badRequireAndChange.rules.require = null;
  badRequireAndChange.changes = [null];
  assert.throws(
    () => deriveKiteWorld(badRequireAndChange),
    kiteError(
      'KITE_RULES_INVALID',
      'Require ids must be an array.',
      'rules.require'
    )
  );
});

test('labelKiteWorld preserves main parity on non-object declarations, short-circuit conflicts, and BOUND_EXCEEDED sources', () => {
  // Non-object declarations (null, 0, 'x') are skipped by labelKiteWorld just like main.
  for (const decl of [null, 0, 'x']) {
    const w = world();
    w.completeness.declarations = [decl];
    assert.equal(labelKiteWorld(new Set(['a']), w), 'SUPPORTED_CLOSED');
  }

  // Satisfied first conflict pair short-circuits before touching trailing invalid entries.
  const wConflict = world();
  wConflict.obligations = [
    { id: 'a', kind: 'evidence', met: true, hitIds: ['h1'], sources: ['s1'] },
    { id: 'b', kind: 'evidence', met: true, hitIds: ['h2'], sources: ['s2'] },
  ];
  wConflict.rules.conflicts = [{ left: 'a', right: 'b' }, null];
  assert.equal(labelKiteWorld(new Set(['a', 'b']), wConflict), 'CONFLICTED');

  // BOUND_EXCEEDED with string sources keeps ['s1'] (matching main flatMap), while revoked Proxy throws KiteError.
  const wStrSrc = world();
  wStrSrc.bounds.maxVariants = 0;
  wStrSrc.obligations[0].sources = 's1';
  const boundedRes = deriveKiteWorld(wStrSrc);
  assert.equal(boundedRes.verdict, 'BOUND_EXCEEDED');
  assert.deepEqual(boundedRes.sourcePartitions, ['s1']);

  const rev = Proxy.revocable([], {});
  rev.revoke();
  const wRevSrc = world();
  wRevSrc.bounds.maxVariants = 0;
  wRevSrc.obligations[0].sources = rev.proxy;
  assert.throws(
    () => deriveKiteWorld(wRevSrc),
    graphError(
      'world.obligations.0.sources must be an array.',
      'world.obligations.0.sources'
    )
  );
});

test('deriveKiteWorld memoizes shared array references by identity so each index is read once', () => {
  let sharedRuleReads = 0;
  const sharedRuleIds = [];
  Object.defineProperty(sharedRuleIds, 0, {
    enumerable: true,
    configurable: true,
    get() {
      sharedRuleReads += 1;
      return sharedRuleReads === 1 ? 'a' : 'b';
    },
  });
  let sharedSourceReads = 0;
  const sharedSources = [];
  Object.defineProperty(sharedSources, 0, {
    enumerable: true,
    configurable: true,
    get() {
      sharedSourceReads += 1;
      return sharedSourceReads === 1 ? 's1' : 's2';
    },
  });
  let sharedHitReads = 0;
  const sharedHits = [];
  Object.defineProperty(sharedHits, 0, {
    enumerable: true,
    configurable: true,
    get() {
      sharedHitReads += 1;
      return sharedHitReads === 1 ? 'h1' : 'h2';
    },
  });

  const w = world();
  w.obligations = [
    {
      id: 'a',
      kind: 'evidence',
      met: true,
      hitIds: sharedHits,
      sources: sharedSources,
    },
    {
      id: 'b',
      kind: 'evidence',
      met: true,
      hitIds: sharedHits,
      sources: sharedSources,
    },
  ];
  w.rules.support = sharedRuleIds;
  w.rules.oppose = sharedRuleIds;
  const derived = deriveKiteWorld(w);
  assert.equal(derived.verdict, 'CONFLICTED');
  assert.equal(sharedRuleReads, 1);
  assert.equal(sharedSourceReads, 1);
  assert.equal(sharedHitReads, 1);
});

test('deriveKiteWorld and labelKiteWorld guard throwing property getters, Symbol length Proxies, and getters throwing revoked Proxies', () => {
  const throwingRulesWorld = world();
  Object.defineProperty(throwingRulesWorld, 'rules', {
    enumerable: true,
    configurable: true,
    get() {
      throw new Error('boom rules');
    },
  });
  assert.throws(
    () => deriveKiteWorld(throwingRulesWorld),
    graphError('world.rules must be an object.', 'world.rules')
  );
  assert.throws(
    () => labelKiteWorld(new Set(['a']), throwingRulesWorld),
    graphError('world.rules must be an object.', 'world.rules')
  );

  const throwingBoundsWorld = world();
  Object.defineProperty(throwingBoundsWorld, 'bounds', {
    enumerable: true,
    configurable: true,
    get() {
      throw new Error('boom bounds');
    },
  });
  assert.throws(
    () => deriveKiteWorld(throwingBoundsWorld),
    graphError('world.bounds must be an object.', 'world.bounds')
  );

  const symLenArr = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return Symbol('len');
      return Reflect.get(target, prop, receiver);
    },
  });
  const symWorld = world();
  symWorld.obligations = symLenArr;
  assert.throws(
    () => deriveKiteWorld(symWorld),
    graphError('world.obligations must be an array.', 'world.obligations')
  );

  const rev = Proxy.revocable({}, {});
  rev.revoke();
  const revThrowArr = [];
  Object.defineProperty(revThrowArr, 0, {
    enumerable: true,
    configurable: true,
    get() {
      throw rev.proxy;
    },
  });
  const revThrowWorld = world();
  revThrowWorld.obligations = revThrowArr;
  assert.throws(
    () => deriveKiteWorld(revThrowWorld),
    graphError('world.obligations must be an array.', 'world.obligations')
  );
});

test('deriveKiteWorld guards unvisited conflicts, short-circuited conflicts, maxCounterfactualChanges=0 changes, and aliased changes.length', () => {
  const rev = Proxy.revocable({}, {});
  rev.revoke();
  const revArr = Proxy.revocable([], {});
  revArr.revoke();

  // (a1) REFUTED world where rules.conflicts is a revoked Proxy (!conflictsLoaded path)
  const refutedRevoked = world();
  refutedRevoked.rules.support = [];
  refutedRevoked.rules.oppose = ['a'];
  refutedRevoked.rules.conflicts = revArr.proxy;
  assert.throws(
    () => deriveKiteWorld(refutedRevoked),
    graphError(
      'world.rules.conflicts must be an array.',
      'world.rules.conflicts'
    )
  );

  // (a2) REFUTED world where rules.conflicts is aliased with rules.oppose (single-read via arraySnapshots)
  let sharedReads = 0;
  const shared = [];
  Object.defineProperty(shared, 0, {
    enumerable: true,
    configurable: true,
    get() {
      sharedReads += 1;
      return 'a';
    },
  });
  const refutedAliased = world();
  refutedAliased.rules.support = [];
  refutedAliased.rules.oppose = shared;
  refutedAliased.rules.conflicts = shared;
  assert.throws(
    () => deriveKiteWorld(refutedAliased),
    graphError(
      'world.rules.conflicts.0 must be an object.',
      'world.rules.conflicts.0'
    )
  );
  assert.equal(sharedReads, 1);

  // (b) Short-circuited conflict at index 0 leaves index 1 un-snapshotted -> revoked Proxy / throwing getter must become KiteError
  const shortCircuitRevoked = world();
  shortCircuitRevoked.obligations = [
    { id: 'a', kind: 'evidence', met: true, hitIds: [], sources: [] },
    { id: 'b', kind: 'evidence', met: true, hitIds: [], sources: [] },
  ];
  shortCircuitRevoked.rules.conflicts = [{ left: 'a', right: 'b' }, rev.proxy];
  assert.throws(
    () => deriveKiteWorld(shortCircuitRevoked),
    graphError(
      'world.rules.conflicts.1 must be an object.',
      'world.rules.conflicts.1'
    )
  );

  const throwingConflict = {};
  Object.defineProperty(throwingConflict, 'left', {
    enumerable: true,
    configurable: true,
    get() {
      throw new Error('boom conflict left');
    },
  });
  const shortCircuitThrowing = world();
  shortCircuitThrowing.obligations = [
    { id: 'a', kind: 'evidence', met: true, hitIds: [], sources: [] },
    { id: 'b', kind: 'evidence', met: true, hitIds: [], sources: [] },
  ];
  shortCircuitThrowing.rules.conflicts = [
    { left: 'a', right: 'b' },
    throwingConflict,
  ];
  assert.throws(
    () => deriveKiteWorld(shortCircuitThrowing),
    graphError(
      'world.rules.conflicts.1.left could not be read.',
      'world.rules.conflicts.1.left'
    )
  );

  // (c) maxCounterfactualChanges === 0 with non-empty changes containing revoked Proxy or throwing getter
  const zeroCfRevoked = world();
  zeroCfRevoked.bounds.maxCounterfactualChanges = 0;
  zeroCfRevoked.changes = [rev.proxy];
  assert.throws(
    () => deriveKiteWorld(zeroCfRevoked),
    graphError('world.changes.0 must be an object.', 'world.changes.0')
  );

  const throwingChange = {};
  Object.defineProperty(throwingChange, 'id', {
    enumerable: true,
    configurable: true,
    get() {
      throw new Error('boom change id');
    },
  });
  const zeroCfThrowing = world();
  zeroCfThrowing.bounds.maxCounterfactualChanges = 0;
  zeroCfThrowing.changes = [throwingChange];
  assert.throws(
    () => deriveKiteWorld(zeroCfThrowing),
    graphError('world.changes.0.id could not be read.', 'world.changes.0.id')
  );

  // (d) world.changes aliased with world.obligations must not re-read .length
  let lengthReads = 0;
  const aliasedArr = new Proxy(
    [{ id: 'a', kind: 'evidence', met: true, hitIds: [], sources: [] }],
    {
      get(target, prop, receiver) {
        if (prop === 'length') lengthReads += 1;
        return Reflect.get(target, prop, receiver);
      },
    }
  );
  const aliasedChangesWorld = world();
  aliasedChangesWorld.obligations = aliasedArr;
  aliasedChangesWorld.changes = aliasedArr;
  aliasedChangesWorld.bounds.maxCounterfactualChanges = 0;
  assert.throws(
    () => deriveKiteWorld(aliasedChangesWorld),
    graphError(
      'world.changes.0.obligationId must be an own property.',
      'world.changes.0.obligationId'
    )
  );
  assert.equal(lengthReads, 1);
});

test('labelKiteWorld preserves early-exit short-circuits without reading trailing conflict, unmet right, or unsigned declaration id', () => {
  // 1) Satisfied first conflict pair must not read the second conflict element.
  let secondConflictReads = 0;
  const w1 = world();
  w1.obligations = [
    { id: 'a', kind: 'evidence', met: true, hitIds: ['h1'], sources: ['s1'] },
    { id: 'b', kind: 'evidence', met: true, hitIds: ['h2'], sources: ['s2'] },
  ];
  const conflicts1 = [{ left: 'a', right: 'b' }];
  conflicts1.length = 2;
  Object.defineProperty(conflicts1, 1, {
    enumerable: true,
    configurable: true,
    get() {
      secondConflictReads += 1;
      throw new Error('must not read trailing conflict');
    },
  });
  w1.rules.conflicts = conflicts1;
  assert.equal(labelKiteWorld(new Set(['a', 'b']), w1), 'CONFLICTED');
  assert.equal(secondConflictReads, 0);

  // 2) Unmet left side of a conflict must not read right.
  let rightReads = 0;
  const w2 = world();
  w2.rules.conflicts = [
    {
      left: 'missing',
      get right() {
        rightReads += 1;
        throw new Error('must not read right when left is unmet');
      },
    },
  ];
  assert.equal(labelKiteWorld(new Set(['a']), w2), 'SUPPORTED_CLOSED');
  assert.equal(rightReads, 0);

  // 3) Unsigned declaration must not read id.
  let unsignedIdReads = 0;
  const w3 = world();
  w3.completeness.declarations = [
    {
      signed: false,
      collection: 'c1',
      get id() {
        unsignedIdReads += 1;
        throw new Error('must not read id on unsigned declaration');
      },
    },
  ];
  assert.equal(labelKiteWorld(new Set(['a']), w3), 'SUPPORTED_CLOSED');
  assert.equal(unsignedIdReads, 0);
});

test('deriveKiteWorld reports rules.require error before reading throwing world.changes[0]', () => {
  let change0Reads = 0;
  const w = world();
  w.rules.require = null;
  const changes = [];
  changes.length = 1;
  Object.defineProperty(changes, 0, {
    enumerable: true,
    configurable: true,
    get() {
      change0Reads += 1;
      throw new Error('boom changes[0]');
    },
  });
  w.changes = changes;
  assert.throws(
    () => deriveKiteWorld(w),
    kiteError(
      'KITE_RULES_INVALID',
      'Require ids must be an array.',
      'rules.require'
    )
  );
  assert.equal(change0Reads, 0);
});

test('deriveKiteWorld memoizes repeated obligation object references by identity across indices and invarianceRoot', () => {
  let idReads = 0;
  let metReads = 0;
  let sourcesReads = 0;
  const sharedObligation = {
    kind: 'evidence',
    hitIds: ['h1'],
    get id() {
      idReads += 1;
      return idReads === 1 ? 'a' : 'b';
    },
    get met() {
      metReads += 1;
      return true;
    },
    get sources() {
      sourcesReads += 1;
      return ['s1'];
    },
  };
  const w = world();
  w.obligations = [sharedObligation, sharedObligation];
  const derived = deriveKiteWorld(w);
  assert.equal(idReads, 1);
  assert.equal(metReads, 1);
  assert.equal(sourcesReads, 1);
  assert.deepEqual(derived.obligationIds, ['a', 'a']);
  assert.deepEqual(derived.sourcePartitions, ['s1']);
});

test('deriveKiteWorld converts Symbol sort TypeErrors to KiteError and otherwise reports main invariance.ts id/source errors', () => {
  // Symbol obligation id with >= 2 items makes main's sort throw a TypeError;
  // it is converted to a KiteError.
  const wSymId = world();
  wSymId.obligations = [
    { id: 'a', kind: 'evidence', met: true, hitIds: ['h1'], sources: ['s1'] },
    {
      id: Symbol('bad-id'),
      kind: 'evidence',
      met: true,
      hitIds: ['h2'],
      sources: ['s2'],
    },
  ];
  assert.throws(
    () => deriveKiteWorld(wSymId),
    (error) => error instanceof KiteError && error.code === 'KITE_GRAPH_INVALID'
  );

  // Object obligation id: sorted exactly like main (toString runs as on main),
  // then invarianceRoot reports main's message and path.
  const wObjId = world();
  wObjId.obligations = [
    { id: 'a', kind: 'evidence', met: true, hitIds: ['h1'], sources: ['s1'] },
    {
      id: {
        toString() {
          return 'b';
        },
      },
      kind: 'evidence',
      met: true,
      hitIds: ['h2'],
      sources: ['s2'],
    },
  ];
  assert.throws(
    () => deriveKiteWorld(wObjId),
    graphError(
      'world.obligations.1.id must be a string.',
      'world.obligations.1.id'
    )
  );

  // Symbol source with >= 2 sources makes main's sort throw a TypeError;
  // it is converted to a KiteError.
  const wSymSrc = world();
  wSymSrc.obligations[0].sources = ['s1', Symbol('bad-source')];
  assert.throws(
    () => deriveKiteWorld(wSymSrc),
    (error) => error instanceof KiteError && error.code === 'KITE_GRAPH_INVALID'
  );

  // Object source: invarianceRoot reports main's message and path.
  const wObjSrc = world();
  wObjSrc.obligations[0].sources = [
    's1',
    {
      toString() {
        return 's2';
      },
    },
  ];
  assert.throws(
    () => deriveKiteWorld(wObjSrc),
    graphError(
      'world.obligations.0.sources.1 must be a string.',
      'world.obligations.0.sources.1'
    )
  );
});

test('deriveKiteWorld does not leak cached views across calls when the same world is mutated between invocations', () => {
  const shared = world();
  shared.obligations[0].hitIds = ['h1'];
  const first = deriveKiteWorld(shared);
  assert.equal(typeof first.invarianceRoot, 'string');

  // Mutate the exact same array in place and re-derive.
  shared.obligations[0].hitIds[0] = 'h2';
  shared.obligations[0].hitIds.push('h3');
  const second = deriveKiteWorld(shared);
  const freshCopy = deriveKiteWorld(structuredClone(shared));
  assert.notEqual(second.invarianceRoot, first.invarianceRoot);
  assert.equal(second.invarianceRoot, freshCopy.invarianceRoot);

  // Replacing an element with a non-string must now fail validation.
  shared.obligations[0].hitIds[0] = 42;
  assert.throws(
    () => deriveKiteWorld(shared),
    graphError(
      'world.obligations.0.hitIds.0 must be a string.',
      'world.obligations.0.hitIds.0'
    )
  );
});

test('deriveKiteWorld accepts deeply frozen and deeply sealed valid worlds', () => {
  const deepFreeze = (value) => {
    if (value && typeof value === 'object') {
      Object.freeze(value);
      for (const k of Object.keys(value)) deepFreeze(value[k]);
    }
    return value;
  };
  const deepSeal = (value) => {
    if (value && typeof value === 'object') {
      Object.seal(value);
      for (const k of Object.keys(value)) deepSeal(value[k]);
    }
    return value;
  };
  const baseline = deriveKiteWorld(world());
  const frozenResult = deriveKiteWorld(deepFreeze(world()));
  const sealedResult = deriveKiteWorld(deepSeal(world()));
  assert.deepEqual(frozenResult, baseline);
  assert.deepEqual(sealedResult, baseline);
});

test('deriveKiteWorld validates late-read hitIds and unmet sources lengths and reports exact element error paths', () => {
  for (const badLength of [-1, 1.5, 'x', Symbol('len'), -0, 2 ** 32]) {
    const forged = new Proxy([], {
      get(target, key, receiver) {
        if (key === 'length') return badLength;
        return Reflect.get(target, key, receiver);
      },
    });
    const wHit = world();
    wHit.obligations[0].hitIds = forged;
    assert.throws(
      () => deriveKiteWorld(wHit),
      graphError(
        'world.obligations.0.hitIds must be an array.',
        'world.obligations.0.hitIds'
      )
    );

    const wSrc = world();
    wSrc.obligations[0].met = false;
    wSrc.obligations[0].sources = forged;
    assert.throws(
      () => deriveKiteWorld(wSrc),
      graphError(
        'world.obligations.0.sources must be an array.',
        'world.obligations.0.sources'
      )
    );
  }

  const rev = Proxy.revocable([], {});
  rev.revoke();
  const wRev = world();
  wRev.obligations[0].hitIds = rev.proxy;
  assert.throws(
    () => deriveKiteWorld(wRev),
    graphError(
      'world.obligations.0.hitIds must be an array.',
      'world.obligations.0.hitIds'
    )
  );

  // Throwing getter on hitIds[0] reports full path world.obligations.0.hitIds.0.
  const wThrow = world();
  const throwingHitIds = ['ok'];
  Object.defineProperty(throwingHitIds, 0, {
    enumerable: true,
    configurable: true,
    get() {
      throw new Error('boom hitIds[0]');
    },
  });
  wThrow.obligations[0].hitIds = throwingHitIds;
  assert.throws(
    () => deriveKiteWorld(wThrow),
    (error) =>
      error instanceof KiteError &&
      error.code === 'KITE_GRAPH_INVALID' &&
      error.path === 'world.obligations.0.hitIds.0'
  );
});

test('deriveKiteWorld preserves invariance error order and stops at the first hole in sparse changes', () => {
  // With maxCounterfactualChanges=0, obligations[0].hitIds[0] error must fire
  // before world.changes[0] is ever touched.
  const wOrder = world();
  wOrder.bounds.maxCounterfactualChanges = 0;
  wOrder.obligations[0].hitIds = [42];
  let changeReads = 0;
  const changesArr = [null];
  Object.defineProperty(changesArr, 0, {
    enumerable: true,
    configurable: true,
    get() {
      changeReads += 1;
      throw new Error('should not be read before hitIds');
    },
  });
  wOrder.changes = changesArr;
  assert.throws(
    () => deriveKiteWorld(wOrder),
    graphError(
      'world.obligations.0.hitIds.0 must be a string.',
      'world.obligations.0.hitIds.0'
    )
  );
  assert.equal(changeReads, 0);

  // Sparse changes array stops at index 0 with O(1) descriptor probes both when
  // maxCounterfactualChanges=0 (invarianceRoot) and when =1 (lazy combinations).
  for (const maxChanges of [0, 1]) {
    const wSparse = world();
    wSparse.bounds.maxCounterfactualChanges = maxChanges;
    wSparse.bounds.maxVariants = 5000;
    let probes = 0;
    wSparse.changes = new Proxy(new Array(1000), {
      getOwnPropertyDescriptor(target, key) {
        if (typeof key === 'string' && /^(0|[1-9][0-9]*)$/.test(key)) {
          probes += 1;
          if (Number(key) > 0) {
            throw new Error(`Forbidden sparse probe at ${key}`);
          }
        }
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
      has(target, key) {
        if (typeof key === 'string' && /^(0|[1-9][0-9]*)$/.test(key)) {
          probes += 1;
          if (Number(key) > 0) {
            throw new Error(`Forbidden sparse has-probe at ${key}`);
          }
        }
        return Reflect.has(target, key);
      },
    });
    assert.throws(
      () => deriveKiteWorld(wSparse),
      (error) =>
        error instanceof KiteError &&
        error.code === 'KITE_GRAPH_INVALID' &&
        error.path === 'world.changes.0'
    );
    assert.ok(probes >= 1 && probes <= 2);
  }
});

test('labelKiteWorld preserves inherited array index semantics and skips true holes, while deriveKiteWorld still rejects inherited indices in invarianceRoot', () => {
  const inheritedSupport = new Array(1);
  Object.setPrototypeOf(
    inheritedSupport,
    Object.assign(Object.create(Array.prototype), { 0: 'a' })
  );
  const wInherited = world();
  wInherited.obligations = [
    { id: 'a', kind: 'evidence', met: true, hitIds: [], sources: [] },
    { id: 'b', kind: 'evidence', met: true, hitIds: [], sources: [] },
  ];
  wInherited.rules.support = inheritedSupport;
  wInherited.rules.oppose = ['b'];
  wInherited.rules.require = [];
  wInherited.rules.conflicts = [];
  assert.equal(labelKiteWorld(new Set(['a', 'b']), wInherited), 'CONFLICTED');
  assert.throws(
    () => deriveKiteWorld(wInherited),
    graphError(
      'world.rules.support[0] must not be a sparse hole.',
      'world.rules.support.0'
    )
  );

  // A true hole in support must be skipped rather than querying met.has(undefined).
  const wHole = world();
  wHole.obligations = [
    { id: 'b', kind: 'evidence', met: true, hitIds: [], sources: [] },
  ];
  const sparseSupport = new Array(1);
  wHole.rules.support = sparseSupport;
  wHole.rules.oppose = [];
  wHole.rules.require = [];
  wHole.rules.conflicts = [];
  assert.equal(labelKiteWorld(new Set([undefined]), wHole), 'UNDERDETERMINED');
});

test('deriveKiteWorld rejects revoked function Proxies with KiteError instead of native TypeError', () => {
  const revFn = Proxy.revocable(() => {}, {});
  revFn.revoke();

  // hitIds (only read inside invarianceRoot)
  const wHitIds = world();
  wHitIds.obligations[0].hitIds = revFn.proxy;
  assert.throws(
    () => deriveKiteWorld(wHitIds),
    graphError(
      'world.obligations.0.hitIds must be an array.',
      'world.obligations.0.hitIds'
    )
  );

  // sources on unmet obligation (only read inside invarianceRoot)
  const wUnmetSources = world();
  wUnmetSources.obligations[0].met = false;
  wUnmetSources.obligations[0].sources = revFn.proxy;
  assert.throws(
    () => deriveKiteWorld(wUnmetSources),
    graphError(
      'world.obligations.0.sources must be an array.',
      'world.obligations.0.sources'
    )
  );

  // short-circuited conflict at index 1 (only read inside invarianceRoot)
  const wShortConflict = world();
  wShortConflict.obligations = [
    { id: 'a', kind: 'evidence', met: true, hitIds: [], sources: [] },
    { id: 'b', kind: 'evidence', met: true, hitIds: [], sources: [] },
  ];
  wShortConflict.rules.support = ['a'];
  wShortConflict.rules.oppose = [];
  wShortConflict.rules.require = [];
  wShortConflict.rules.conflicts = [{ left: 'a', right: 'b' }, revFn.proxy];
  assert.throws(
    () => deriveKiteWorld(wShortConflict),
    graphError(
      'world.rules.conflicts.1 must be an object.',
      'world.rules.conflicts.1'
    )
  );

  // Non-revoked function on hitIds still fails with KiteError.
  const wPlainFn = world();
  wPlainFn.obligations[0].hitIds = () => {};
  assert.throws(
    () => deriveKiteWorld(wPlainFn),
    graphError(
      'world.obligations.0.hitIds must be an array.',
      'world.obligations.0.hitIds'
    )
  );
});

test('deriveKiteWorld enforces unified own-presence cache so Proxy has traps cannot desynchronize verdict and invarianceRoot', () => {
  const hideIndexZero = (arr) =>
    new Proxy(arr, {
      has(target, prop) {
        return prop === '0' ? false : Reflect.has(target, prop);
      },
    });

  // 1. rules.support lying has trap
  const wSupport = world();
  const expectedSupport = deriveKiteWorld(world());
  wSupport.rules.support = hideIndexZero([...wSupport.rules.support]);
  const derivedSupport = deriveKiteWorld(wSupport);
  assert.equal(derivedSupport.verdict, expectedSupport.verdict);
  assert.equal(derivedSupport.invarianceRoot, expectedSupport.invarianceRoot);

  // 2. rules.conflicts lying has trap
  const makeConflictWorld = () => {
    const w = world();
    w.obligations = [
      { id: 'a', kind: 'evidence', met: true, hitIds: ['h1'], sources: ['s1'] },
      { id: 'b', kind: 'evidence', met: true, hitIds: ['h2'], sources: ['s2'] },
    ];
    w.rules.support = ['a'];
    w.rules.oppose = [];
    w.rules.require = [];
    w.rules.completeness = [];
    w.completeness.declarations = [];
    w.rules.conflicts = [{ left: 'a', right: 'b' }];
    return w;
  };
  const expectedConflict = deriveKiteWorld(makeConflictWorld());
  assert.equal(expectedConflict.verdict, 'CONFLICTED');
  const wConflict = makeConflictWorld();
  wConflict.rules.conflicts = hideIndexZero(wConflict.rules.conflicts);
  const derivedConflict = deriveKiteWorld(wConflict);
  assert.equal(derivedConflict.verdict, 'CONFLICTED');
  assert.equal(derivedConflict.invarianceRoot, expectedConflict.invarianceRoot);

  // 3. rules.oppose lying has trap
  const makeOpposeWorld = () => {
    const w = world();
    w.obligations = [
      { id: 'a', kind: 'evidence', met: true, hitIds: ['h1'], sources: ['s1'] },
    ];
    w.rules.support = [];
    w.rules.oppose = ['a'];
    w.rules.require = [];
    w.rules.completeness = [];
    w.completeness.declarations = [];
    w.rules.conflicts = [];
    return w;
  };
  const expectedOppose = deriveKiteWorld(makeOpposeWorld());
  assert.equal(expectedOppose.verdict, 'REFUTED_IN_SCOPE');
  const wOppose = makeOpposeWorld();
  wOppose.rules.oppose = hideIndexZero(wOppose.rules.oppose);
  const derivedOppose = deriveKiteWorld(wOppose);
  assert.equal(derivedOppose.verdict, 'REFUTED_IN_SCOPE');
  assert.equal(derivedOppose.invarianceRoot, expectedOppose.invarianceRoot);

  // 4. completeness.declarations & obligations[0].sources lying has trap
  const wDeclAndSrc = world();
  wDeclAndSrc.completeness.declarations = hideIndexZero(
    wDeclAndSrc.completeness.declarations
  );
  wDeclAndSrc.obligations[0].sources = hideIndexZero(
    wDeclAndSrc.obligations[0].sources
  );
  const derivedDecl = deriveKiteWorld(wDeclAndSrc);
  assert.equal(derivedDecl.verdict, expectedSupport.verdict);
  assert.deepEqual(
    derivedDecl.sourcePartitions,
    expectedSupport.sourcePartitions
  );
  assert.equal(derivedDecl.invarianceRoot, expectedSupport.invarianceRoot);
});

test('deriveKiteWorld and labelKiteWorld handle huge sparse arrays (20_000_000) without RangeError or OOM', () => {
  const huge = new Array(20_000_000);

  // obligations
  const wObl = world();
  wObl.obligations = huge;
  assert.equal(labelKiteWorld(new Set(), wObl), 'UNDERDETERMINED');
  assert.throws(
    () => deriveKiteWorld(wObl),
    graphError(
      'world.obligations[0] must not be a sparse hole.',
      'world.obligations.0'
    )
  );

  // rules.support
  const wSup = world();
  wSup.rules.support = huge;
  assert.equal(labelKiteWorld(new Set(['a']), wSup), 'UNDERDETERMINED');
  assert.throws(
    () => deriveKiteWorld(wSup),
    graphError(
      'world.rules.support[0] must not be a sparse hole.',
      'world.rules.support.0'
    )
  );

  // rules.oppose
  const wOpp = world();
  wOpp.rules.oppose = huge;
  assert.equal(labelKiteWorld(new Set(['a']), wOpp), 'SUPPORTED_CLOSED');
  assert.throws(
    () => deriveKiteWorld(wOpp),
    graphError(
      'world.rules.oppose[0] must not be a sparse hole.',
      'world.rules.oppose.0'
    )
  );

  // obligations[0].sources
  const wSrc = world();
  wSrc.obligations[0].sources = huge;
  assert.throws(
    () => deriveKiteWorld(wSrc),
    graphError(
      'world.obligations.0.sources[0] must not be a sparse hole.',
      'world.obligations.0.sources.0'
    )
  );

  // completeness.declarations
  const wDecl = world();
  wDecl.completeness.declarations = huge;
  assert.equal(labelKiteWorld(new Set(['a']), wDecl), 'SUPPORTED_CLOSED');
  assert.throws(
    () => deriveKiteWorld(wDecl),
    graphError(
      'world.completeness.declarations[0] must not be a sparse hole.',
      'world.completeness.declarations.0'
    )
  );

  // rules.conflicts
  const wConf = world();
  wConf.rules.conflicts = huge;
  assert.equal(labelKiteWorld(new Set(['a']), wConf), 'SUPPORTED_CLOSED');
  assert.throws(
    () => deriveKiteWorld(wConf),
    graphError(
      'world.rules.conflicts[0] must not be a sparse hole.',
      'world.rules.conflicts.0'
    )
  );
});

test('copyDenseArray rejects sparse rules.require and rules.completeness of length 0xffffffff at index 0 without pre-allocation', () => {
  const wReq = world();
  wReq.rules.require = new Array(0xffffffff);
  assert.throws(
    () => deriveKiteWorld(wReq),
    (error) =>
      error instanceof KiteError &&
      error.code === 'KITE_RULES_INVALID' &&
      error.path === 'rules.require[0]'
  );

  const wComp = world();
  wComp.rules.completeness = new Array(0xffffffff);
  assert.throws(
    () => deriveKiteWorld(wComp),
    (error) =>
      error instanceof KiteError &&
      error.code === 'KITE_RULES_INVALID' &&
      error.path === 'rules.completeness[0]'
  );
});

test('deriveKiteWorld matches main error order on multi-defect obligations (null at index 1 before sources at index 0)', () => {
  const revArr = Proxy.revocable([], {});
  revArr.revoke();
  const w = world();
  w.obligations = [
    { id: 'a', kind: 'evidence', met: true, hitIds: [], sources: revArr.proxy },
    null,
  ];
  assert.throws(
    () => deriveKiteWorld(w),
    graphError('world.obligations.1 must be an object.', 'world.obligations.1')
  );
});

function makeGhostDenseArray(len, elem) {
  return new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return len;
      if (
        typeof prop === 'string' &&
        /^(0|[1-9][0-9]*)$/.test(prop) &&
        Number(prop) < len
      ) {
        return elem;
      }
      return Reflect.get(target, prop, receiver);
    },
    has(target, prop) {
      if (prop === 'length') return true;
      if (
        typeof prop === 'string' &&
        /^(0|[1-9][0-9]*)$/.test(prop) &&
        Number(prop) < len
      ) {
        return true;
      }
      return Reflect.has(target, prop);
    },
    getOwnPropertyDescriptor(target, prop) {
      if (prop === 'length') {
        return Reflect.getOwnPropertyDescriptor(target, prop);
      }
      if (
        typeof prop === 'string' &&
        /^(0|[1-9][0-9]*)$/.test(prop) &&
        Number(prop) < len
      ) {
        return {
          value: elem,
          writable: true,
          enumerable: true,
          configurable: true,
        };
      }
      return undefined;
    },
    ownKeys() {
      return ['length'];
    },
  });
}

test('labelKiteWorld and deriveKiteWorld agree with main on >4096 dense arrays and Proxy ownKeys fixtures (R1)', () => {
  const makeConflictWorld = (oppose) => {
    const w = world();
    w.rules.support = ['a'];
    w.rules.oppose = oppose;
    return w;
  };
  const denseOppose = Array(4097).fill('a');
  const denseWorld = makeConflictWorld(denseOppose);
  const ghostOppose = makeGhostDenseArray(4097, 'a');
  const ghostWorld = makeConflictWorld(ghostOppose);

  // Ordinary dense array control (> 4096): both public functions return CONFLICTED.
  assert.equal(labelKiteWorld(new Set(['a']), denseWorld), 'CONFLICTED');
  const real = deriveKiteWorld(denseWorld);
  assert.equal(real.verdict, 'CONFLICTED');

  // Ghost dense Proxy (all 4097 own indices present, ownKeys returns ['length']):
  // linear scan with hole budget never triggers ownKeys, so both public functions
  // match main's CONFLICTED verdict and produce the same invarianceRoot.
  assert.equal(labelKiteWorld(new Set(['a']), ghostWorld), 'CONFLICTED');
  const ghostDerived = deriveKiteWorld(ghostWorld);
  assert.equal(ghostDerived.verdict, 'CONFLICTED');
  assert.equal(ghostDerived.invarianceRoot, real.invarianceRoot);
});

test('normalizeCompletenessRule never invokes inherited getters on completeness rules', () => {
  for (const key of ['id', 'collection', 'obligationId']) {
    const w = world();
    let hits = 0;
    const proto = {};
    Object.defineProperty(proto, key, {
      get() {
        hits += 1;
        throw new Error('inherited getter ' + key);
      },
      enumerable: true,
    });
    const rule = Object.create(proto);
    if (key !== 'id') rule.id = 'r0';
    if (key !== 'collection') rule.collection = 'c1';
    w.rules.completeness = [rule];
    assert.throws(
      () => deriveKiteWorld(w),
      kiteError(
        'KITE_RULES_INVALID',
        'Completeness rule must have own string id, collection, and obligationId.',
        'completeness.0'
      )
    );
    assert.equal(hits, 0);
  }
});

test('deriveKiteWorld BOUND_EXCEEDED preserves sparse obligationIds length for 4097 and huge sparse arrays without DoS', () => {
  // Sparse array of 4097 obligations with a single entry at index 4096:
  // matches main's world.obligations.map(item => item.id).sort() exactly.
  const w4097 = world();
  w4097.bounds.maxVariants = 0;
  const sparse4097 = new Array(4097);
  sparse4097[4096] = { id: 'o1', met: true, sources: ['s1'] };
  w4097.obligations = sparse4097;

  const res4097 = deriveKiteWorld(w4097);
  assert.equal(res4097.verdict, 'BOUND_EXCEEDED');
  assert.equal(res4097.obligationIds.length, 4097);
  assert.equal(res4097.obligationIds[0], 'o1');
  assert.equal(0 in res4097.obligationIds, true);
  assert.equal(1 in res4097.obligationIds, false);
  assert.equal(4096 in res4097.obligationIds, false);

  // Sparse array of 4097 obligations with both string id and own undefined id:
  const wMixed = world();
  wMixed.bounds.maxVariants = 0;
  const sparseMixed = new Array(4097);
  sparseMixed[10] = { id: undefined, met: false, sources: [] };
  sparseMixed[4096] = { id: 'alpha', met: true, sources: [] };
  wMixed.obligations = sparseMixed;

  const resMixed = deriveKiteWorld(wMixed);
  assert.equal(resMixed.verdict, 'BOUND_EXCEEDED');
  assert.equal(resMixed.obligationIds.length, 4097);
  assert.equal(resMixed.obligationIds[0], 'alpha');
  assert.equal(resMixed.obligationIds[1], undefined);
  assert.equal(1 in resMixed.obligationIds, true);
  assert.equal(2 in resMixed.obligationIds, false);

  // Anti-DoS: huge sparse obligations array (20_000_000) completes quickly with
  // O(present) memory while keeping exact sparse length on BOUND_EXCEEDED.
  const wHuge = world();
  wHuge.bounds.maxVariants = 0;
  const sparseHuge = new Array(20_000_000);
  sparseHuge[19_999_999] = { id: 'tail', met: true, sources: ['s1'] };
  wHuge.obligations = sparseHuge;

  let slotReads = 0;
  const countedSparseHuge = new Proxy(sparseHuge, {
    get(target, prop, receiver) {
      if (typeof prop === 'string' && /^(0|[1-9][0-9]*)$/.test(prop)) {
        slotReads += 1;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  wHuge.obligations = countedSparseHuge;
  const resHuge = deriveKiteWorld(wHuge);
  assert.equal(resHuge.verdict, 'BOUND_EXCEEDED');
  assert.equal(resHuge.obligationIds.length, 20_000_000);
  assert.equal(resHuge.obligationIds[0], 'tail');
  assert.equal(0 in resHuge.obligationIds, true);
  assert.equal(1 in resHuge.obligationIds, false);
  // Only the single present element at index 19_999_999 is read via get().
  assert.equal(slotReads, 1);
});

test('labelKiteWorld evaluates primitive conflicts identically to main (Majeur 1)', () => {
  const w = world();
  w.rules.support = ['a'];
  w.rules.conflicts = [0];
  assert.equal(labelKiteWorld(new Set(['a', undefined]), w), 'CONFLICTED');
  assert.equal(labelKiteWorld(new Set(['a']), w), 'SUPPORTED_CLOSED');
});

test('labelKiteWorld and deriveKiteWorld reject matching malformed signed declarations carried by array or function (R2)', () => {
  for (const kind of ['array', 'function']) {
    const decl = kind === 'array' ? [] : function fnDecl() {};
    decl.id = 'r0';
    decl.collection = 'c1';
    decl.signed = true;
    const w = world();
    w.rules.completeness = [{ id: 'r0', collection: 'c1', obligationId: 'a' }];
    w.completeness.declarations = [decl];
    assert.throws(
      () => labelKiteWorld(new Set(['a']), w),
      kiteError(
        'KITE_RULES_INVALID',
        'Completeness declaration must be an object.',
        'completeness.declarations.0'
      ),
      `labelKiteWorld ${kind}`
    );
    assert.throws(
      () => deriveKiteWorld(w),
      kiteError(
        'KITE_RULES_INVALID',
        'Completeness declaration must be an object.',
        'completeness.declarations.0'
      ),
      `deriveKiteWorld ${kind}`
    );
  }
});

test('labelKiteWorld and deriveKiteWorld validate each obligation before reading later slots (R3)', () => {
  let slot1Reads = 0;
  const obs = [
    null,
    { id: 'b', kind: 'evidence', met: true, hitIds: [], sources: [] },
  ];
  Object.defineProperty(obs, 1, {
    enumerable: true,
    configurable: true,
    get() {
      slot1Reads += 1;
      throw new Error('slot 1 must not be read before slot 0 fails');
    },
  });
  const w1 = world();
  w1.obligations = obs;
  assert.throws(
    () => labelKiteWorld(new Set(['a']), w1),
    graphError('world.obligations.0 must be an object.', 'world.obligations.0')
  );
  assert.equal(slot1Reads, 0);

  const w2 = world();
  w2.obligations = obs;
  assert.throws(
    () => deriveKiteWorld(w2),
    graphError('world.obligations.0 must be an object.', 'world.obligations.0')
  );
  assert.equal(slot1Reads, 0);
});

test('deriveKiteWorld preserves main parity on completeness error order, non-array changes with NaN limit, and revoked Proxy scalar fields (Mineurs 1-3)', () => {
  // Mineur 2a: completeness rule [{id: 1, ...}, null] reports completeness.0 before completeness.1
  const wComp = world();
  wComp.rules.completeness = [
    { id: 1, collection: 'c1', obligationId: 'a' },
    null,
  ];
  assert.throws(
    () => deriveKiteWorld(wComp),
    kiteError(
      'KITE_RULES_INVALID',
      'Completeness rule must have own string id, collection, and obligationId.',
      'completeness.0'
    )
  );

  // Mineur 2b: changes: {} with hitIds: [42] reports hitIds.0 before changes (limit is NaN)
  const wChanges = world();
  wChanges.obligations[0].hitIds = [42];
  wChanges.changes = {};
  assert.throws(
    () => deriveKiteWorld(wChanges),
    graphError(
      'world.obligations.0.hitIds.0 must be a string.',
      'world.obligations.0.hitIds.0'
    )
  );

  // Mineur 1: changes with { length: 8 } on BOUND_EXCEEDED returns BOUND_EXCEEDED like main
  const wBoundChanges = world();
  wBoundChanges.changes = { length: 8 };
  wBoundChanges.bounds.maxVariants = 1;
  wBoundChanges.bounds.maxCounterfactualChanges = 2;
  assert.equal(deriveKiteWorld(wBoundChanges).verdict, 'BOUND_EXCEEDED');

  // Mineur 3: revoked Proxy in scalar asOf keeps main's scalar error message
  const rev = Proxy.revocable({}, {});
  rev.revoke();
  const wScalar = world();
  wScalar.asOf = rev.proxy;
  assert.throws(
    () => deriveKiteWorld(wScalar),
    graphError('world.asOf must be a string or null.', 'world.asOf')
  );
});

test('labelKiteWorld dense array fast path scales linearly without per-index Map overhead (Majeur 2)', () => {
  const n = 200_000;
  const support = new Array(n).fill('a');
  const w = world();
  w.rules.support = support;
  const t0 = performance.now();
  const label = labelKiteWorld(new Set(['a']), w);
  const dt = performance.now() - t0;
  assert.equal(label, 'SUPPORTED_CLOSED');
  // Baseline linear scan of 200k elements takes ~10-20ms; assert well under 1000ms.
  assert.ok(dt < 1000, `dense 200k labelKiteWorld took ${dt.toFixed(1)}ms`);
});

test('aliased dense-prefix-plus-hole array does not duplicate prefix on repeated collectArrayForIteration (v17 Major)', () => {
  // Sparse-tailed array with a 2-element dense prefix followed by a trailing hole: ['miss0', 'miss1', <empty>]
  const shared = ['miss0', 'miss1'];
  shared.length = 3;

  let hasCalls = 0;
  const met = new Set(['a']);
  const origHas = met.has.bind(met);
  met.has = (id) => {
    if (id === 'miss0' || id === 'miss1' || id === 'miss2') hasCalls += 1;
    return origHas(id);
  };

  const wRules = world();
  wRules.rules.support = shared;
  wRules.rules.oppose = shared;
  assert.equal(labelKiteWorld(met, wRules), 'UNDERDETERMINED');
  // 2 entries checked in support + 2 entries checked in oppose = 4 (would be 6 if dense prefix duplicated)
  assert.equal(hasCalls, 4);

  // Also test dense prefix + hole + trailing element: ['miss0', <empty>, 'miss2']
  const sharedMidHole = ['miss0'];
  sharedMidHole.length = 3;
  sharedMidHole[2] = 'miss2';
  hasCalls = 0;
  const wMid = world();
  wMid.rules.support = sharedMidHole;
  wMid.rules.oppose = sharedMidHole;
  assert.equal(labelKiteWorld(met, wMid), 'UNDERDETERMINED');
  // 2 present entries in support + 2 present entries in oppose = 4 (would be 5 if dense prefix duplicated)
  assert.equal(hasCalls, 4);

  // Verify exact single-read behavior via an aliased dense-prefix-plus-hole Proxy on rules.support and rules.oppose
  let get0Count = 0;
  const trackedTarget = ['missing'];
  trackedTarget.length = 2;
  const tracked = new Proxy(trackedTarget, {
    get(target, prop, receiver) {
      if (prop === '0') get0Count += 1;
      return Reflect.get(target, prop, receiver);
    },
  });
  const wTracked = world();
  wTracked.rules.support = tracked;
  wTracked.rules.oppose = tracked;
  assert.equal(labelKiteWorld(new Set(['a']), wTracked), 'UNDERDETERMINED');
  assert.equal(get0Count, 1);

  // Verify obligations[*].sources aliasing actually exercises sources reads in deriveKiteWorld
  let source0Reads = 0;
  const sharedSources = [];
  Object.defineProperty(sharedSources, '0', {
    enumerable: true,
    configurable: true,
    get() {
      source0Reads += 1;
      return 'src-a';
    },
  });
  sharedSources.length = 2;
  const wSources = world();
  wSources.obligations = [
    {
      id: 'a',
      kind: 'evidence',
      met: true,
      hitIds: [],
      sources: sharedSources,
    },
    {
      id: 'b',
      kind: 'evidence',
      met: true,
      hitIds: [],
      sources: sharedSources,
    },
  ];
  assert.throws(
    () => deriveKiteWorld(wSources),
    graphError(
      'world.obligations.0.sources[1] must not be a sparse hole.',
      'world.obligations.0.sources.1'
    )
  );
  assert.equal(source0Reads, 1);
});

test('copyDenseArray rejects huge sparse rules.require and rules.completeness at index 0 without pre-allocating (v17 Minor 1)', () => {
  const hugeSparse = new Array(16_000_000);
  const wReq = world();
  wReq.rules.require = hugeSparse;
  assert.throws(
    () => labelKiteWorld(new Set(['a']), wReq),
    kiteError(
      'KITE_RULES_INVALID',
      'Sparse array element at rules.require[0] is not allowed.',
      'rules.require[0]'
    )
  );

  const wComp = world();
  wComp.rules.completeness = hugeSparse;
  assert.throws(
    () => deriveKiteWorld(wComp),
    kiteError(
      'KITE_RULES_INVALID',
      'Sparse array element at rules.completeness[0] is not allowed.',
      'rules.completeness[0]'
    )
  );
});

test('deriveKiteWorld wraps Symbol, BigInt, throwing, and single-eval valueOf on non-array world.changes.length (v17 Minor 2)', () => {
  for (const badLen of [Symbol('len'), 2n]) {
    const w = world();
    w.changes = { length: badLen };
    assert.throws(
      () => deriveKiteWorld(w),
      graphError('world.changes must be an array.', 'world.changes')
    );
  }

  const wThrow = world();
  wThrow.changes = {
    length: {
      valueOf() {
        throw new Error('custom length boom');
      },
    },
  };
  assert.throws(
    () => deriveKiteWorld(wThrow),
    graphError('world.changes must be an array.', 'world.changes')
  );

  // Stateful valueOf returning a number must only be evaluated once
  let valueOfCalls = 0;
  const wOnce = world();
  wOnce.changes = {
    length: {
      valueOf() {
        valueOfCalls += 1;
        return 1;
      },
    },
  };
  assert.throws(
    () => deriveKiteWorld(wOnce),
    graphError('world.changes must be an array.', 'world.changes')
  );
  assert.equal(valueOfCalls, 1);
});

test('deriveKiteWorld reads change properties in main order (obligationId -> kind -> id) (v18 Major 1)', () => {
  const readOrder = [];
  let sawId = false;
  const ch1 = {};
  Object.defineProperty(ch1, 'obligationId', {
    enumerable: true,
    get() {
      readOrder.push('c1.obligationId');
      return 'a';
    },
  });
  Object.defineProperty(ch1, 'kind', {
    enumerable: true,
    get() {
      readOrder.push('c1.kind');
      // If id were read before kind, this would return 'amend' instead of 'retract'
      return sawId ? 'amend' : 'retract';
    },
  });
  Object.defineProperty(ch1, 'id', {
    enumerable: true,
    get() {
      readOrder.push('c1.id');
      sawId = true;
      return 'c1';
    },
  });

  const w = world();
  w.changes = [ch1];
  const res = deriveKiteWorld(w);
  assert.deepEqual(readOrder, ['c1.obligationId', 'c1.kind', 'c1.id']);
  assert.deepEqual(res.witness, ['c1']);
  assert.equal(res.verdict, 'SUPPORTED_OPEN_WORLD');

  // Multi-change subset: applyChanges reads all (obligationId, kind) before subset.map reads ids
  const multiOrder = [];
  const makeTrackedChange = (label, obId, kind) => {
    const obj = {};
    Object.defineProperty(obj, 'obligationId', {
      enumerable: true,
      get() {
        multiOrder.push(`${label}.obligationId`);
        return obId;
      },
    });
    Object.defineProperty(obj, 'kind', {
      enumerable: true,
      get() {
        multiOrder.push(`${label}.kind`);
        return kind;
      },
    });
    Object.defineProperty(obj, 'id', {
      enumerable: true,
      get() {
        multiOrder.push(`${label}.id`);
        return label;
      },
    });
    return obj;
  };
  const w2 = world();
  w2.obligations = [
    { id: 'a', kind: 'evidence', met: true, hitIds: [], sources: ['s1'] },
    { id: 'b', kind: 'evidence', met: false, hitIds: [], sources: ['s2'] },
  ];
  w2.changes = [
    makeTrackedChange('c1', 'a', 'amend'),
    makeTrackedChange('c2', 'b', 'amend'),
  ];
  w2.bounds.maxCounterfactualChanges = 2;
  deriveKiteWorld(w2);
  // Size 1 visits c1 then c2 (caching each property once); verify order of first reads
  assert.deepEqual(multiOrder, [
    'c1.obligationId',
    'c1.kind',
    'c1.id',
    'c2.obligationId',
    'c2.kind',
    'c2.id',
  ]);
});

test('labelKiteWorld sparse fallback (>4096 holes) scales in O(k log k) with single ownKeys call (v19 Major 1)', () => {
  const holes = 4097;
  const presentCount = 20_000;
  const raw = new Array(holes + presentCount);
  for (let j = 0; j < presentCount - 1; j += 1) {
    raw[holes + j] = 'miss';
  }
  raw[holes + presentCount - 1] = 'b';

  let ownKeysCalls = 0;
  const oppose = new Proxy(raw, {
    ownKeys(target) {
      ownKeysCalls += 1;
      return Reflect.ownKeys(target);
    },
  });

  const w = world();
  w.obligations = [
    { id: 'a', kind: 'evidence', met: true, hitIds: [], sources: ['s1'] },
    { id: 'b', kind: 'evidence', met: true, hitIds: [], sources: ['s2'] },
  ];
  w.rules.support = ['a'];
  w.rules.oppose = oppose;

  const t0 = performance.now();
  const label = labelKiteWorld(new Set(['a', 'b']), w);
  const dt = performance.now() - t0;
  assert.equal(label, 'CONFLICTED');
  assert.equal(ownKeysCalls, 1);
  assert.ok(
    dt < 1000,
    `sparse 4097-hole + 20k-present labelKiteWorld took ${dt.toFixed(1)}ms`
  );
});

test('aliased and re-iterated sparse arrays (>4096 holes) invoke ownKeys strictly once (v19 Major 2)', () => {
  const makeOneShotSparse = (index, value) => {
    const raw = new Array(5000);
    raw[index] = value;
    let ownKeysCalls = 0;
    const proxy = new Proxy(raw, {
      ownKeys(target) {
        ownKeysCalls += 1;
        if (ownKeysCalls > 1) {
          throw new Error('ownKeys must not be invoked more than once');
        }
        return Reflect.ownKeys(target);
      },
    });
    return { proxy, getCalls: () => ownKeysCalls };
  };

  // Aliased rules.support === rules.oppose across labelKiteWorld
  const aliased = makeOneShotSparse(4500, 'missing');
  const wLabel = world();
  wLabel.rules.support = aliased.proxy;
  wLabel.rules.oppose = aliased.proxy;
  assert.equal(labelKiteWorld(new Set(['a']), wLabel), 'UNDERDETERMINED');
  assert.equal(aliased.getCalls(), 1);

  // Re-iterated sparse rules.conflicts across counterfactual worlds in deriveKiteWorld
  const conflicts = makeOneShotSparse(4500, { left: 'x', right: 'y' });
  const wDerive = world();
  wDerive.obligations = [
    { id: 'a', kind: 'evidence', met: true, hitIds: [], sources: ['s1'] },
    { id: 'b', kind: 'evidence', met: false, hitIds: [], sources: ['s2'] },
  ];
  wDerive.rules.conflicts = conflicts.proxy;
  wDerive.changes = [
    { id: 'c1', obligationId: 'a', kind: 'retract' },
    { id: 'c2', obligationId: 'b', kind: 'amend' },
  ];
  wDerive.bounds.maxCounterfactualChanges = 2;
  assert.throws(
    () => deriveKiteWorld(wDerive),
    graphError(
      'world.rules.conflicts[0] must not be a sparse hole.',
      'world.rules.conflicts.0'
    )
  );
  assert.equal(conflicts.getCalls(), 1);
});

test('deriveKiteWorld rejects indirect BigInt conversion on non-array world.changes.length (v18 Minor 1)', () => {
  for (const badLen of [{ valueOf: () => 2n }, Object(2n)]) {
    const w = world();
    w.changes = { length: badLen };
    assert.throws(
      () => deriveKiteWorld(w),
      graphError('world.changes must be an array.', 'world.changes')
    );
  }
});
