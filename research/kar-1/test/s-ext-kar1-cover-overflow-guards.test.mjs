import assert from 'node:assert/strict';
import test from 'node:test';
import { asciiTokens, floorMicros, selectCover } from '../dist/cover.js';

test('floorMicros rejects non-strings and scaled safe-integer overflow while preserving exact decimals', () => {
  assert.equal(floorMicros('0'), 0);
  assert.equal(floorMicros('1'), 1_000_000);
  assert.equal(floorMicros('0.5'), 500_000);
  assert.equal(floorMicros('9007199254.740991'), Number.MAX_SAFE_INTEGER);
  assert.equal(floorMicros('9007199254.740992'), null);
  assert.equal(floorMicros('9007199255'), null);
  assert.equal(floorMicros(1), null);
  assert.equal(floorMicros(null), null);
  assert.equal(floorMicros('-1'), null);
  assert.equal(floorMicros('1.'), null);
});

test('asciiTokens handles non-strings cleanly and selectCover fails closed on invalid or inherited floors', () => {
  assert.deepEqual(asciiTokens(null), []);
  assert.deepEqual(asciiTokens('Hello-World_123'), ['hello', 'world', '123']);

  const basePlan = {
    version: 1,
    anchor: { mode: 'supplied', witness: [] },
    frontierMap: {},
    depth: 1,
    cardinalityBound: 2,
    coverageMode: 'nonempty',
    requirements: { F_S: [], F_O: [], F_Q: [], F_T: [], F_A: [] },
    floors: { F_S: 'not-a-floor', F_O: '0', F_Q: '0', F_T: '0', F_A: '0' },
    profile: 'minimum-cover',
    asOf: '2026-06-01',
    minAuthority: null,
    bounds: {
      maxAnchorNodes: 4,
      maxClosureNodes: 4,
      maxClosureEdges: 4,
      maxFrontierEvidence: 4,
      maxRequirementsPerFrontier: 4,
      maxEvidenceBindings: 4,
      maxCoverVisits: 16,
    },
    lexical: null,
  };

  const invalid = selectCover(basePlan, [], new Map());
  assert.equal(invalid.status, 'PLAN_INVALID');

  const inheritedFloors = Object.create({
    F_S: '0',
    F_O: '0',
    F_Q: '0',
    F_T: '0',
    F_A: '0',
  });
  const inheritedRes = selectCover(
    { ...basePlan, floors: inheritedFloors },
    [],
    new Map()
  );
  assert.equal(inheritedRes.status, 'PLAN_INVALID');

  const badVisits = selectCover(
    {
      ...basePlan,
      floors: { F_S: '0', F_O: '0', F_Q: '0', F_T: '0', F_A: '0' },
      bounds: { ...basePlan.bounds, maxCoverVisits: -1 },
    },
    [],
    new Map()
  );
  assert.equal(badVisits.status, 'PLAN_INVALID');

  const validFloors = { F_S: '0', F_O: '0', F_Q: '0', F_T: '0', F_A: '0' };

  const negZeroCardinality = selectCover(
    { ...basePlan, floors: validFloors, cardinalityBound: -0 },
    [],
    new Map()
  );
  assert.equal(negZeroCardinality.status, 'PLAN_INVALID');

  const negZeroVisits = selectCover(
    {
      ...basePlan,
      floors: validFloors,
      bounds: { ...basePlan.bounds, maxCoverVisits: -0 },
    },
    [],
    new Map()
  );
  assert.equal(negZeroVisits.status, 'PLAN_INVALID');

  const posZeroCardinality = selectCover(
    { ...basePlan, floors: validFloors, cardinalityBound: 0 },
    [],
    new Map()
  );
  assert.notEqual(posZeroCardinality.status, 'PLAN_INVALID');

  const posZeroVisits = selectCover(
    {
      ...basePlan,
      floors: validFloors,
      bounds: { ...basePlan.bounds, maxCoverVisits: 0 },
    },
    [],
    new Map()
  );
  assert.equal(posZeroVisits.status, 'SEARCH_BOUND_EXCEEDED');

  const revokedFloors = Proxy.revocable({}, {});
  revokedFloors.revoke();
  assert.equal(
    selectCover({ ...basePlan, floors: revokedFloors.proxy }, [], new Map()).status,
    'PLAN_INVALID'
  );

  const revokedBounds = Proxy.revocable({}, {});
  revokedBounds.revoke();
  assert.equal(
    selectCover(
      { ...basePlan, floors: validFloors, bounds: revokedBounds.proxy },
      [],
      new Map()
    ).status,
    'PLAN_INVALID'
  );
});
