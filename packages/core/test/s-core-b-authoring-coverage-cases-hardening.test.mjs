import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import * as authoring from '../dist/experimental/kar/authoring/index.js';
import { coverageCasesFromDomainPack } from '../dist/experimental/kar/authoring/coverage-cases.js';
import { loadDomainDirectory } from '../../cli/bin/kar-produce.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

function loadPack() {
  const loaded = loadDomainDirectory(authoring, path.join(repo, 'domains', 'contracts-v4'));
  assert.equal(loaded.ok, true);
  return loaded.pack;
}

test('coverageCasesFromDomainPack reads pack.planTemplates and queries once without TOCTOU', () => {
  const base = loadPack();
  let planTemplatesReads = 0;
  const packWithGetter = { ...base };
  Object.defineProperty(packWithGetter, 'planTemplates', {
    enumerable: true,
    get() {
      planTemplatesReads += 1;
      return base.planTemplates;
    },
  });

  let queryReads = 0;
  const queries = {};
  Object.defineProperty(queries, 'support-only', {
    enumerable: true,
    get() {
      queryReads += 1;
      return 'May this agreement terminate?';
    },
  });

  const res = coverageCasesFromDomainPack({
    pack: packWithGetter,
    templates: ['support-only'],
    queries,
  });
  assert.equal(res.ok, true);
  assert.equal(planTemplatesReads, 1);
  assert.equal(queryReads, 1);
});

test('coverageCasesFromDomainPack rejects exotic built-ins, prototype-stripped Errors, and arguments', () => {
  const pack = loadPack();

  const strippedError = Object.setPrototypeOf(new Error('x'), null);
  strippedError['support-only'] = 'May this agreement terminate?';

  const tagSpoofedError = Object.setPrototypeOf(new Error('x'), null);
  Object.defineProperty(tagSpoofedError, Symbol.toStringTag, { value: 'Object' });
  tagSpoofedError['support-only'] = 'May this agreement terminate?';

  const argsObj = (function () {
    return arguments;
  })();
  argsObj['support-only'] = 'May this agreement terminate?';

  const exoticList = [
    strippedError,
    tagSpoofedError,
    argsObj,
    new Date(),
    new Map(),
    new Set(),
    new WeakRef({}),
    Promise.resolve(),
  ];

  for (const exotic of exoticList) {
    assert.equal(coverageCasesFromDomainPack(exotic).ok, false);
    assert.equal(
      coverageCasesFromDomainPack({ pack: exotic, proposition: 'Q?' }).ok,
      false
    );
    assert.equal(
      coverageCasesFromDomainPack({
        pack,
        templates: ['support-only'],
        queries: exotic,
      }).ok,
      false
    );
  }
});

test('coverageCasesFromDomainPack fails closed on sparse templates, huge sparse arrays, mutating length, and throwing getters', () => {
  const pack = loadPack();

  // Huge sparse array fails immediately without DoS iteration.
  const hugeSparse = new Array(10_000_000);
  const resHuge = coverageCasesFromDomainPack({
    pack,
    proposition: 'May this agreement terminate?',
    templates: hugeSparse,
  });
  assert.equal(resHuge.ok, false);
  assert.equal(resHuge.diagnostics[0].code, 'CEG_DOMAIN_PLAN_INVALID');

  // Mid-traversal length mutation.
  const mutating = ['support-only'];
  Object.defineProperty(mutating, 0, {
    enumerable: true,
    get() {
      mutating.push('extra');
      return 'support-only';
    },
  });
  const resMut = coverageCasesFromDomainPack({
    pack,
    proposition: 'May this agreement terminate?',
    templates: mutating,
  });
  assert.equal(resMut.ok, false);

  // Throwing getter on input / pack / queries returns diagnostic instead of throwing.
  const throwingInput = {};
  Object.defineProperty(throwingInput, 'pack', {
    enumerable: true,
    get() {
      throw new Error('getter boom');
    },
  });
  assert.equal(coverageCasesFromDomainPack(throwingInput).ok, false);

  const throwingQueries = {};
  Object.defineProperty(throwingQueries, 'support-only', {
    enumerable: true,
    get() {
      throw new Error('query getter boom');
    },
  });
  const resQ = coverageCasesFromDomainPack({
    pack,
    templates: ['support-only'],
    queries: throwingQueries,
  });
  assert.equal(resQ.ok, false);
});
