import assert from 'node:assert/strict';
import test from 'node:test';
import {
  KnowledgeImageStoreV5,
  applyKnowledgeSyncMergeV5,
  compareKnowledgeSyncImagesV5,
  createKnowledgeImageV5,
  createKnowledgeSyncSummaryV1,
  fastForwardKnowledgeImageV5,
  planKnowledgeSyncMergeV5,
  verifyKnowledgeMergePlanV5,
  verifyKnowledgeSyncSummaryV5,
} from '../dist/index.js';

function imageWith(kind, text, baseImage) {
  return createKnowledgeImageV5({
    baseImage,
    actor: kind,
    objects: [{ kind: 'chunk', bytes: new TextEncoder().encode(text), meta: { branch: kind } }],
  });
}

test('V5 sync summaries and plans distinguish equality, fast-forward, and divergence', () => {
  const base = createKnowledgeImageV5({ objects: [{ kind: 'metadata', bytes: new TextEncoder().encode('base'), meta: {} }] });
  const local = imageWith('local', 'local change', base);
  const remote = imageWith('remote', 'remote change', base);

  const equal = compareKnowledgeSyncImagesV5(base, base);
  assert.equal(equal.relation, 'equal');
  assert.deepEqual(equal.pullObjectIds, []);
  assert.deepEqual(equal.pullEventIds, []);

  const ahead = compareKnowledgeSyncImagesV5(base, local);
  assert.equal(ahead.relation, 'remote-ahead');
  assert.equal(ahead.commonAncestor, base.commitDigest);
  assert.equal(ahead.pullObjectIds.length, 1);
  assert.equal(ahead.pullEventIds.length, 1);

  const behind = compareKnowledgeSyncImagesV5(local, base);
  assert.equal(behind.relation, 'local-ahead');
  assert.deepEqual(behind.pullObjectIds, []);

  const adopted = fastForwardKnowledgeImageV5(base, local, 'sha256-' + 'a'.repeat(64), 'sha256-' + 'a'.repeat(64));
  assert.equal(adopted.image.commitDigest, local.commitDigest);
  assert.equal(adopted.plan.planRoot, compareKnowledgeSyncImagesV5(base, local, 'sha256-' + 'a'.repeat(64), 'sha256-' + 'a'.repeat(64)).planRoot);
  assert.throws(() => fastForwardKnowledgeImageV5(local, remote), /direct remote-ahead|diverged/i);
  assert.throws(() => fastForwardKnowledgeImageV5(base, local, 'sha256-' + 'a'.repeat(64), 'sha256-' + 'b'.repeat(64)), /keyring roots/i);

  const conflict = compareKnowledgeSyncImagesV5(local, remote);
  assert.equal(conflict.relation, 'diverged');
  assert.equal(conflict.commonAncestor, undefined);
  assert.deepEqual(conflict.pullObjectIds, []);
  assert.deepEqual(conflict.pullEventIds, []);
});

test('V5 sync summaries verify roots and stores expose read-only sync plans', () => {
  const base = createKnowledgeImageV5({ objects: [{ kind: 'metadata', bytes: new TextEncoder().encode('base'), meta: {} }] });
  const child = imageWith('child', 'next', base);
  const summary = createKnowledgeSyncSummaryV1(child, 'sha256-' + 'a'.repeat(64));
  verifyKnowledgeSyncSummaryV5(child, summary);
  const tampered = { ...summary, sequence: summary.sequence + 1 };
  assert.throws(() => verifyKnowledgeSyncSummaryV5(child, tampered), /summary root mismatch/i);

  const store = new KnowledgeImageStoreV5(base);
  const plan = store.syncPlan(child, undefined, 'sha256-' + 'a'.repeat(64));
  assert.equal(plan.relation, 'remote-ahead');
  assert.equal(plan.remote.keyringRoot, 'sha256-' + 'a'.repeat(64));
  assert.match(plan.planRoot, /^sha256-[0-9a-f]{64}$/);
  const tx = store.beginTransaction({ actor: 'busy' });
  assert.throws(() => store.fastForward(child), /active writer/i);
  tx.rollback();
  assert.equal(store.fastForward(child).stateRoot, child.stateRoot);
});

test('V5 divergent merge planning is deterministic and identifies target conflicts', () => {
  const base = createKnowledgeImageV5({ objects: [{ kind: 'metadata', bytes: new TextEncoder().encode('base'), meta: {} }] });
  const localBytes = new TextEncoder().encode('local');
  const remoteBytes = new TextEncoder().encode('remote');
  const localSeed = createKnowledgeImageV5({ baseImage: base, actor: 'local', objects: [{ kind: 'chunk', bytes: localBytes, meta: { branch: 'local' } }] });
  const remoteSeed = createKnowledgeImageV5({ baseImage: base, actor: 'remote', objects: [{ kind: 'chunk', bytes: remoteBytes, meta: { branch: 'remote' } }] });
  const localObject = localSeed.objects.find((object) => !base.objects.some((baseObject) => baseObject.id === object.id));
  const remoteObject = remoteSeed.objects.find((object) => !base.objects.some((baseObject) => baseObject.id === object.id));
  const local = createKnowledgeImageV5({
    baseImage: base,
    actor: 'local',
    objects: [{ kind: 'chunk', bytes: localBytes, meta: { branch: 'local' } }],
    events: [{ version: 1, parents: [base.commitDigest], actor: 'local', actorCounter: 1, kind: 'object.update', target: base.objects[0].id, payload: localObject.id, provenance: { branch: 'local' } }],
  });
  const remote = createKnowledgeImageV5({
    baseImage: base,
    actor: 'remote',
    objects: [{ kind: 'chunk', bytes: remoteBytes, meta: { branch: 'remote' } }],
    events: [{ version: 1, parents: [base.commitDigest], actor: 'remote', actorCounter: 1, kind: 'object.update', target: base.objects[0].id, payload: remoteObject.id, provenance: { branch: 'remote' } }],
  });
  const keyringRoot = 'sha256-' + 'a'.repeat(64);
  const plan = planKnowledgeSyncMergeV5(local, remote, base, keyringRoot, keyringRoot, keyringRoot);
  assert.equal(plan.relation, 'diverged');
  assert.deepEqual(plan.localOnlyObjectIds, [localObject.id]);
  assert.deepEqual(plan.remoteOnlyObjectIds, [remoteObject.id]);
  assert.equal(plan.localOnlyEventIds.length, 1);
  assert.equal(plan.remoteOnlyEventIds.length, 1);
  assert.deepEqual(plan.conflicts.map((conflict) => conflict.kind), ['event-target', 'view']);
  assert.equal(plan.conflicts[0].key, base.objects[0].id);
  verifyKnowledgeMergePlanV5(plan);
  const repeat = planKnowledgeSyncMergeV5(local.bytes, remote.bytes, base.bytes, keyringRoot, keyringRoot, keyringRoot);
  assert.equal(repeat.planRoot, plan.planRoot);
  assert.throws(() => verifyKnowledgeMergePlanV5({ ...plan, planRoot: 'sha256-' + 'b'.repeat(64) }), /plan root mismatch/i);
  assert.throws(() => planKnowledgeSyncMergeV5(local, remote, base, keyringRoot, 'sha256-' + 'b'.repeat(64), keyringRoot), /keyring roots/i);
  assert.throws(() => planKnowledgeSyncMergeV5(local, remote, remote), /directly descend/i);

  const resolution = { decisions: plan.conflicts.map((conflict) => ({ kind: conflict.kind, key: conflict.key, choice: conflict.kind === 'event-target' ? 'local' : 'remote' })) };
  let authorizationCalls = 0;
  const applied = applyKnowledgeSyncMergeV5(local, remote, base, {
    plan,
    resolution,
    actor: 'merge-authority',
    authorize: (authorizedPlan, authorizedResolution) => {
      authorizationCalls += 1;
      return authorizedPlan.planRoot === plan.planRoot && authorizedResolution.decisions.length === plan.conflicts.length;
    },
  }, keyringRoot, keyringRoot, keyringRoot);
  assert.equal(authorizationCalls, 1);
  assert.deepEqual(applied.image.commit.parents, [local.commitDigest, remote.commitDigest]);
  assert.equal(applied.image.objects.length, 3);
  assert.equal(applied.image.events.length, 2);
  assert.equal(applied.image.events.some((event) => event.id === plan.remoteOnlyEventIds[0]), false);
  assert.deepEqual(applied.resolution.decisions.map((decision) => `${decision.kind}\0${decision.key}`), plan.conflicts.map((conflict) => `${conflict.kind}\0${conflict.key}`));

  const remoteResolution = { decisions: plan.conflicts.map((conflict) => ({ kind: conflict.kind, key: conflict.key, choice: conflict.kind === 'event-target' ? 'remote' : 'local' })) };
  const remoteApplied = applyKnowledgeSyncMergeV5(local, remote, base, {
    plan,
    resolution: remoteResolution,
    authorize: () => true,
  }, keyringRoot, keyringRoot, keyringRoot);
  assert.equal(remoteApplied.image.events.some((event) => event.id === plan.localOnlyEventIds[0]), false);
  assert.equal(remoteApplied.image.events.some((event) => event.id === plan.remoteOnlyEventIds[0]), true);
  assert.deepEqual(remoteApplied.image.commit.parents, [local.commitDigest, remote.commitDigest]);

  const store = new KnowledgeImageStoreV5(local);
  const before = store.stateRoot;
  assert.throws(() => store.merge(remote, base, { plan, resolution, authorize: () => false }, keyringRoot, keyringRoot, keyringRoot), /authorization/i);
  assert.equal(store.stateRoot, before);
  assert.equal(store.merge(remote, base, { plan, resolution, authorize: () => true }, keyringRoot, keyringRoot, keyringRoot).commit.parents.length, 2);
  assert.throws(() => applyKnowledgeSyncMergeV5(local, remote, base, { plan, resolution: { decisions: [] }, authorize: () => true }, keyringRoot, keyringRoot, keyringRoot), /unresolved/i);
});

test('V5 merges derive the default lexical view in object ID code-unit order', (t) => {
  const chunk = (text) => ({ kind: 'chunk', bytes: new TextEncoder().encode(text), meta: {} });
  const base = createKnowledgeImageV5({ objects: [chunk('Guide')] });
  const local = createKnowledgeImageV5({ baseImage: base, objects: [chunk('Public schedule 148')] });
  const remote = createKnowledgeImageV5({ baseImage: base, objects: [chunk('Public schedule 4')] });
  // Danish collation puts the aa digest after b, regardless of the test host's locale.
  const danish = new Intl.Collator('da');
  t.mock.method(String.prototype, 'localeCompare', function (other) {
    return danish.compare(this, other);
  });
  const expected = createKnowledgeImageV5({ objects: [...local.objects, ...remote.objects] });
  const ids = expected.objects.map((object) => object.id);
  assert.deepEqual(ids, [...ids].sort());
  const plan = planKnowledgeSyncMergeV5(local, remote, base);
  for (const choice of ['local', 'remote']) {
    const merged = applyKnowledgeSyncMergeV5(local, remote, base, {
      plan,
      resolution: { decisions: [{ kind: 'view', key: 'lexical', choice }] },
      authorize: () => true,
    }).image;
    assert.equal(merged.commit.objectRoot, expected.commit.objectRoot);
    assert.equal(merged.commit.views.lexical, expected.commit.views.lexical);
    const next = new KnowledgeImageStoreV5(merged).beginTransaction().commit();
    assert.deepEqual(next.commit.views, merged.commit.views);
  }
});

test('V5 merges preserve an explicit lexical view choice', () => {
  const base = imageWith('base', 'Guide');
  const local = imageWith('local', 'Spring timetable', base);
  const views = { lexical: 'sha256-' + 'a'.repeat(64) };
  const remote = createKnowledgeImageV5({ baseImage: base, objects: [], views });
  const plan = planKnowledgeSyncMergeV5(local, remote, base);
  const merged = applyKnowledgeSyncMergeV5(local, remote, base, {
    plan,
    resolution: { decisions: [{ kind: 'view', key: 'lexical', choice: 'remote' }] },
    authorize: () => true,
  }).image;
  assert.equal(merged.commit.views.lexical, views.lexical);
});

test('V5 merge commits advance sequence past both parents and deduplicate shared objects', () => {
  const base = createKnowledgeImageV5({ objects: [{ kind: 'metadata', bytes: new TextEncoder().encode('base'), meta: {} }] });
  const shared = { kind: 'chunk', bytes: new TextEncoder().encode('shared addition'), meta: { tag: 'same' } };
  const local = createKnowledgeImageV5({
    baseImage: base,
    sequence: 5,
    actor: 'local',
    objects: [shared, { kind: 'chunk', bytes: new TextEncoder().encode('local only'), meta: { branch: 'local' } }],
  });
  const remote = createKnowledgeImageV5({
    baseImage: base,
    sequence: 3,
    actor: 'remote',
    objects: [shared, { kind: 'chunk', bytes: new TextEncoder().encode('remote only'), meta: { branch: 'remote' } }],
  });
  const plan = planKnowledgeSyncMergeV5(local, remote, base);
  const resolution = {
    decisions: plan.conflicts.map((conflict) => ({ kind: conflict.kind, key: conflict.key, choice: 'local' })),
  };
  const merged = applyKnowledgeSyncMergeV5(local, remote, base, {
    plan,
    resolution,
    actor: 'merge-authority',
    authorize: () => true,
  });
  assert.equal(merged.image.commit.sequence, 6);
  assert.equal(merged.image.objects.length, 4);

  // Both parent branches must see the merge commit as remote-ahead and fast-forward cleanly.
  assert.equal(compareKnowledgeSyncImagesV5(local, merged.image).relation, 'remote-ahead');
  assert.equal(compareKnowledgeSyncImagesV5(remote, merged.image).relation, 'remote-ahead');
  assert.equal(fastForwardKnowledgeImageV5(local, merged.image).image.stateRoot, merged.image.stateRoot);
  assert.equal(fastForwardKnowledgeImageV5(remote, merged.image).image.stateRoot, merged.image.stateRoot);
});

test('V5 merge planning and resolution use own view keys for Object.prototype names and __proto__', () => {
  const digestA = 'sha256-' + '1'.repeat(64);
  const digestB = 'sha256-' + '2'.repeat(64);
  const digestC = 'sha256-' + '3'.repeat(64);
  const digestD = 'sha256-' + '4'.repeat(64);

  // 1. Conflicting prototype-named view added on both branches with no ancestor entry,
  //    plus an own __proto__ view added on local and a constructor view removed on local.
  const baseViews = { lexical: digestA, constructor: digestC };
  const localViews = { lexical: digestA, toString: digestA };
  Object.defineProperty(localViews, '__proto__', {
    configurable: true,
    enumerable: true,
    value: digestD,
    writable: true,
  });
  const remoteViews = { lexical: digestA, constructor: digestC, toString: digestB };

  const base = createKnowledgeImageV5({
    objects: [{ kind: 'metadata', bytes: new TextEncoder().encode('proto-base'), meta: {} }],
    views: baseViews,
  });
  const local = createKnowledgeImageV5({
    baseImage: base,
    actor: 'local',
    objects: [{ kind: 'chunk', bytes: new TextEncoder().encode('proto-local'), meta: {} }],
    views: localViews,
  });
  const remote = createKnowledgeImageV5({
    baseImage: base,
    actor: 'remote',
    objects: [{ kind: 'chunk', bytes: new TextEncoder().encode('proto-remote'), meta: {} }],
    views: remoteViews,
  });

  const plan = planKnowledgeSyncMergeV5(local, remote, base);
  verifyKnowledgeMergePlanV5(plan);
  assert.deepEqual(plan.conflicts, [
    {
      kind: 'view',
      key: 'toString',
      ancestor: null,
      local: [digestA],
      remote: [digestB],
    },
  ]);

  const applied = applyKnowledgeSyncMergeV5(local, remote, base, {
    plan,
    resolution: {
      decisions: [{ kind: 'view', key: 'toString', choice: 'remote' }],
    },
    actor: 'merge-authority',
    authorize: () => true,
  });
  assert.equal(Object.hasOwn(applied.image.commit.views, 'toString'), true);
  assert.equal(applied.image.commit.views.toString, digestB);
  assert.equal(Object.hasOwn(applied.image.commit.views, 'constructor'), false);
  assert.equal(Object.hasOwn(applied.image.commit.views, '__proto__'), true);
  assert.equal(
    Object.getOwnPropertyDescriptor(applied.image.commit.views, '__proto__')?.value,
    digestD
  );
});

test('V5 merge preserves clean view deletions and flags delete-vs-modify conflicts', () => {
  const dL = `sha256-${'1'.repeat(64)}`;
  const dA = `sha256-${'a'.repeat(64)}`;
  const dB = `sha256-${'b'.repeat(64)}`;
  const base = createKnowledgeImageV5({
    objects: [{ kind: 'metadata', bytes: new TextEncoder().encode('base'), meta: {} }],
    views: { lexical: dL, extra: dA, toString: dA },
  });
  const localDel = createKnowledgeImageV5({
    baseImage: base,
    actor: 'local',
    objects: [{ kind: 'chunk', bytes: new TextEncoder().encode('local'), meta: {} }],
    views: { lexical: dL },
  });
  const remoteSame = createKnowledgeImageV5({
    baseImage: base,
    actor: 'remote',
    objects: [{ kind: 'chunk', bytes: new TextEncoder().encode('remote'), meta: {} }],
    views: { lexical: dL, extra: dA, toString: dA },
  });

  const cleanPlan = planKnowledgeSyncMergeV5(localDel, remoteSame, base);
  assert.deepEqual(cleanPlan.conflicts, []);
  const cleanMerged = applyKnowledgeSyncMergeV5(localDel, remoteSame, base, {
    plan: cleanPlan,
    resolution: { decisions: [] },
    authorize: () => true,
  });
  assert.equal(Object.hasOwn(cleanMerged.image.commit.views, 'extra'), false);
  assert.equal(Object.hasOwn(cleanMerged.image.commit.views, 'toString'), false);

  const remoteMod = createKnowledgeImageV5({
    baseImage: base,
    actor: 'remote',
    objects: [{ kind: 'chunk', bytes: new TextEncoder().encode('remote-mod'), meta: {} }],
    views: { lexical: dL, extra: dB, toString: dA },
  });
  const conflictPlan = planKnowledgeSyncMergeV5(localDel, remoteMod, base);
  verifyKnowledgeMergePlanV5(conflictPlan);
  assert.deepEqual(conflictPlan.conflicts, [
    { kind: 'view', key: 'extra', ancestor: dA, local: [], remote: [dB] },
  ]);

  const choseLocal = applyKnowledgeSyncMergeV5(localDel, remoteMod, base, {
    plan: conflictPlan,
    resolution: { decisions: [{ kind: 'view', key: 'extra', choice: 'local' }] },
    authorize: () => true,
  });
  assert.equal(Object.hasOwn(choseLocal.image.commit.views, 'extra'), false);

  const choseRemote = applyKnowledgeSyncMergeV5(localDel, remoteMod, base, {
    plan: conflictPlan,
    resolution: { decisions: [{ kind: 'view', key: 'extra', choice: 'remote' }] },
    authorize: () => true,
  });
  assert.equal(choseRemote.image.commit.views.extra, dB);
});
