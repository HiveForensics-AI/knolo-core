import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { memoryToClaimOps } from '../dist/memory/graph_adapter.js';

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

const BASE_MEMORY = {
  version: 1,
  id: 'mem_1',
  kind: 'note',
  text: 'Check invariants',
  labels: ['topic.alpha'],
  ts: 10,
  actor: 'alice',
  links: [],
};

const BASE_LINK = {
  version: 1,
  id: 'lnk_1',
  from: 'mem_1',
  to: 'mem_2',
  relation: 'supports',
  ts: 12,
  actor: 'alice',
};

test('memoryToClaimOps rejects exotic built-in objects for memory and links without instanceof Error', () => {
  const rejected = Promise.reject(new Error('ignored'));
  rejected.catch(() => {});

  const exoticMemories = [
    Object.assign(new Date(), BASE_MEMORY),
    Object.assign(new Map(), BASE_MEMORY),
    Object.assign(new Error('boom'), BASE_MEMORY),
    Object.assign(vm.runInNewContext('new Error("cross")'), BASE_MEMORY),
    Object.assign(rejected, BASE_MEMORY),
    makeArgumentsObject(BASE_MEMORY),
    stripProto(new Map(), BASE_MEMORY),
    stripProto(new Error('stripped'), BASE_MEMORY),
    stripProto(vm.runInNewContext('new Error("stripped-cross")'), BASE_MEMORY),
    Object.defineProperty({ ...BASE_MEMORY }, Symbol.toStringTag, {
      value: 'Spoofed',
      configurable: true,
    }),
  ];

  for (const exotic of exoticMemories) {
    assert.throws(() => memoryToClaimOps(exotic), /plain object/i);
  }

  const exoticLinks = [
    makeArgumentsObject(BASE_LINK),
    stripProto(new Map(), BASE_LINK),
    stripProto(new Error('stripped'), BASE_LINK),
    stripProto(vm.runInNewContext('new Error("stripped-cross")'), BASE_LINK),
    Object.defineProperty({ ...BASE_LINK }, Symbol.toStringTag, {
      value: 'Spoofed',
      configurable: true,
    }),
  ];

  for (const exoticLink of exoticLinks) {
    assert.throws(
      () => memoryToClaimOps({ ...BASE_MEMORY, links: [exoticLink] }),
      /plain object/i
    );
  }
});

test('memoryToClaimOps fails closed when labels or links array length mutates during traversal', () => {
  const mutatingLabels = [];
  Object.defineProperty(mutatingLabels, '0', {
    enumerable: true,
    configurable: true,
    get() {
      mutatingLabels.push('topic.beta');
      return 'topic.alpha';
    },
  });
  mutatingLabels.length = 1;
  assert.throws(
    () => memoryToClaimOps({ ...BASE_MEMORY, labels: mutatingLabels }),
    /mutated/i
  );

  const mutatingLinks = [
    {
      ...BASE_LINK,
      get actor() {
        mutatingLinks.push(BASE_LINK);
        return 'alice';
      },
    },
  ];
  assert.throws(
    () => memoryToClaimOps({ ...BASE_MEMORY, links: mutatingLinks }),
    /mutated/i
  );
});
