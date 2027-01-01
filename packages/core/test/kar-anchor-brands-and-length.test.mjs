import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { anchorRoot, resolveAnchor } from '../dist/experimental/kar/anchor.js';
import { KarError } from '../dist/experimental/kar/types.js';

function makeArgumentsObject(extra) {
  const args = (function () {
    return arguments;
  })();
  Object.assign(args, extra);
  return args;
}

function stripProto(value, extra) {
  Object.setPrototypeOf(value, Object.prototype);
  if (extra) Object.assign(value, extra);
  return value;
}

test('anchorRoot and resolveAnchor reject exotic built-in records without instanceof Error', () => {
  const validCommitment = {
    mode: 'recompute',
    procedure: 'member-id-v1',
    witness: null,
    nodes: ['n1'],
  };
  const validAnchor = { mode: 'recompute', procedure: 'member-id-v1' };
  const validWitness = { nodeId: 'n1' };
  const nodeIds = new Set(['n1']);
  const rejected = Promise.reject(new Error('ignored'));
  rejected.catch(() => {});

  const makeExotics = (base) => [
    Object.assign(new Date(), base),
    Object.assign(new Map(), base),
    Object.assign(new Error('boom'), base),
    Object.assign(vm.runInNewContext('new Error("cross")'), base),
    Object.assign(rejected, base),
    makeArgumentsObject(base),
    stripProto(new Map(), base),
    stripProto(new Error('stripped'), base),
    stripProto(vm.runInNewContext('new Error("stripped-cross")'), base),
    Object.defineProperty({ ...base }, Symbol.toStringTag, {
      value: 'Spoofed',
      configurable: true,
    }),
  ];

  for (const exotic of makeExotics(validCommitment)) {
    assert.throws(
      () => anchorRoot(exotic),
      (err) => err instanceof KarError && err.code === 'KAR_PLAN_INVALID'
    );
  }
  for (const exotic of makeExotics(validAnchor)) {
    assert.throws(
      () => resolveAnchor('n1', nodeIds, exotic),
      (err) => err instanceof KarError && err.code === 'KAR_PLAN_INVALID'
    );
  }
  for (const exotic of makeExotics(validWitness)) {
    assert.throws(
      () =>
        resolveAnchor('n1', nodeIds, {
          mode: 'supplied',
          witness: [exotic],
        }),
      (err) => err instanceof KarError && err.code === 'KAR_PLAN_INVALID'
    );
  }

  // Null-prototype records stay accepted.
  const nullCommitment = Object.assign(Object.create(null), validCommitment);
  assert.equal(anchorRoot(nullCommitment), anchorRoot(validCommitment));
});

test('anchorRoot and resolveAnchor fail immediately if witness or nodes length mutates mid-loop', () => {
  const nodeIds = new Set(['n1', 'n2']);
  const shrinkThenRestore = [
    {
      get nodeId() {
        shrinkThenRestore.pop();
        return 'n1';
      },
    },
    { nodeId: 'n2' },
  ];
  assert.throws(
    () =>
      resolveAnchor('n1', nodeIds, {
        mode: 'supplied',
        witness: shrinkThenRestore,
      }),
    (err) => err instanceof KarError && err.code === 'KAR_PLAN_INVALID'
  );

  const mutatingNodes = [];
  Object.defineProperty(mutatingNodes, '0', {
    enumerable: true,
    configurable: true,
    get() {
      mutatingNodes.push('n2');
      return 'n1';
    },
  });
  mutatingNodes.length = 1;
  assert.throws(
    () =>
      anchorRoot({
        mode: 'recompute',
        procedure: 'member-id-v1',
        witness: null,
        nodes: mutatingNodes,
      }),
    (err) => err instanceof KarError && err.code === 'KAR_PLAN_INVALID'
  );
});
