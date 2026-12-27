import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyKnowledgeSyncMergeV5,
  canonicalCbor,
  createKnowledgeImageV5,
  digestDomain,
  planKnowledgeSyncMergeV5,
} from '../dist/index.js';

const digest = (digit) => `sha256-${digit.repeat(64)}`;
const image = (text, options = {}) =>
  createKnowledgeImageV5({
    objects: [
      { kind: 'chunk', bytes: new TextEncoder().encode(text), meta: {} },
    ],
    ...options,
  });
const base = image('base', { views: { lexical: digest('1') } });
const child = (text, baseImage, view) =>
  image(text, { baseImage, views: { lexical: digest(view) } });
const local = child('local', base, '2');
const remote = child('remote', base, '3');
const remoteLater = child('remote again', remote, '4');

test('merge planning says which image does not fit the ancestor', () => {
  const descend =
    'V5 merge planning requires both images to directly descend from the supplied ancestor. ';
  for (const [images, message] of [
    [
      [local, remoteLater, base],
      `${descend}The ancestor is not a parent of the remote image. Only the first commit of each side after the ancestor can be merged.`,
    ],
    [
      [base, remote, base],
      `${descend}The local image is the ancestor itself, so there is nothing to merge.`,
    ],
    [
      [local, remote, base, digest('a'), digest('a')],
      'V5 merge planning requires matching keyring roots. Pass the same keyring root for the local, the remote and the ancestor image, or none.',
    ],
  ])
    assert.throws(() => planKnowledgeSyncMergeV5(...images), { message });
});

test('a merge resolution says which decision is wrong or missing', () => {
  const plan = planKnowledgeSyncMergeV5(local, remote, base);
  assert.deepEqual(
    plan.conflicts.map(({ kind, key }) => [kind, key]),
    [['view', 'lexical']]
  );
  const good = { kind: 'view', key: 'lexical', choice: 'remote' };
  const apply = (decisions, images = [local, remote, base], ...roots) =>
    applyKnowledgeSyncMergeV5(
      ...images,
      { plan, resolution: { decisions }, authorize: () => true },
      ...roots
    );
  const once =
    'V5 merge resolution must decide every conflict exactly once. decisions';
  for (const [decisions, message] of [
    [
      [{ ...good, choice: 'theirs' }],
      `${once}[0] must have the choice "local" or "remote".`,
    ],
    [
      [good, { ...good, choice: 'local' }],
      `${once}[1] is about the same conflict as an earlier decision.`,
    ],
    [
      [good, { ...good, key: 'Lexical' }],
      `${once}[1] is not about a conflict of the plan. Take kind and key from plan.conflicts.`,
    ],
    [
      [null],
      `${once}[0] is not about a conflict of the plan. Take kind and key from plan.conflicts.`,
    ],
    [
      [],
      'V5 merge resolution has unresolved conflicts. 1 of 1 has no decision, the first is plan.conflicts[0] with the kind "view".',
    ],
    [
      { lexical: 'remote' },
      'Malformed V5 merge resolution. decisions must be an array.',
    ],
  ])
    assert.throws(() => apply(decisions), { message });

  // The local store has another commit than the one that was planned.
  const stale = 'V5 merge plan does not match the supplied images. ';
  assert.throws(
    () => apply([good], [child('newer', base, '5'), remote, base]),
    {
      message: `${stale}The local image is not the one that was planned: make a new plan.`,
    }
  );
  const root = digest('a');
  assert.throws(() => apply([good], undefined, root, root, root), {
    message: `${stale}The ancestor keyring root is not the one that was planned.`,
  });

  // A plan whose field throws if read a second time still works with single-read snapshotting.
  const fading = (field) => {
    let count = 0;
    const copy = { ...plan };
    Object.defineProperty(copy, field, {
      enumerable: true,
      configurable: true,
      get() {
        if (++count > 1) throw new RangeError('gone');
        return plan[field];
      },
    });
    return copy;
  };
  const applyFading = (field, side, decisions) =>
    applyKnowledgeSyncMergeV5(side, remote, base, {
      plan: fading(field),
      resolution: { decisions },
      authorize: () => true,
    });
  assert.throws(() => applyFading('conflicts', local, []), {
    message: /^V5 merge resolution has unresolved conflicts\. /,
  });
  assert.throws(
    () => applyFading('ancestor', child('newer', base, '5'), [good]),
    {
      message: `${stale}The local image is not the one that was planned: make a new plan.`,
    }
  );
  // A valid-root plan with identical side summaries but altered body falls back to the generic hint.
  const alteredBody = {
    version: 1,
    relation: 'diverged',
    ancestor: plan.ancestor,
    local: plan.local,
    remote: plan.remote,
    localOnlyObjectIds: [],
    remoteOnlyObjectIds: plan.remoteOnlyObjectIds,
    localOnlyEventIds: plan.localOnlyEventIds,
    remoteOnlyEventIds: plan.remoteOnlyEventIds,
    conflicts: plan.conflicts,
  };
  const alteredPlan = {
    ...alteredBody,
    planRoot: digestDomain('merge-plan', canonicalCbor(alteredBody)),
  };
  assert.throws(
    () =>
      applyKnowledgeSyncMergeV5(local, remote, base, {
        plan: alteredPlan,
        resolution: { decisions: [good] },
        authorize: () => true,
      }),
    { message: `${stale}Make a new plan with planKnowledgeSyncMergeV5().` }
  );

  const merged = apply([good]);
  assert.equal(merged.image.commit.views.lexical, digest('3'));
});
