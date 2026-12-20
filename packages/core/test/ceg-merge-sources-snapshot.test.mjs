import assert from 'node:assert/strict';
import test from 'node:test';
import { mergeCegSources } from '../dist/experimental/kar/authoring/index.js';

test('mergeCegSources snapshots part and nested fields in a single pass without TOCTOU', () => {
  const counts = {
    concepts: 0,
    evidence: 0,
    relations: 0,
    bindings: 0,
    requirements: 0,
    label: 0,
    meta: 0,
    from: 0,
    bindingReqs: 0,
  };
  let observedPartThis = null;

  const conceptObj = {};
  Object.defineProperty(conceptObj, 'label', {
    enumerable: true,
    get() {
      counts.label += 1;
      if (counts.label > 1) return null;
      return 'Policy';
    },
  });

  const selectorObj = {};
  Object.defineProperty(selectorObj, 'meta', {
    enumerable: true,
    get() {
      counts.meta += 1;
      if (counts.meta > 1) return null;
      return { source: 'policy.md' };
    },
  });

  const relationObj = { type: 'governs', to: 'rule' };
  Object.defineProperty(relationObj, 'from', {
    enumerable: true,
    get() {
      counts.from += 1;
      if (counts.from > 1) throw new Error('second read of relation.from');
      return 'policy';
    },
  });

  const bindingObj = { concept: 'policy', evidence: 'clause', authority: 50 };
  Object.defineProperty(bindingObj, 'requirements', {
    enumerable: true,
    get() {
      counts.bindingReqs += 1;
      if (counts.bindingReqs > 1) return null;
      return ['req-b', 'req-a'];
    },
  });

  const part = {};
  Object.defineProperties(part, {
    concepts: {
      enumerable: true,
      get() {
        observedPartThis = this;
        counts.concepts += 1;
        if (counts.concepts > 1) return null;
        return { policy: conceptObj, rule: { label: 'Rule' } };
      },
    },
    evidence: {
      enumerable: true,
      get() {
        counts.evidence += 1;
        if (counts.evidence > 1) return null;
        return { clause: selectorObj };
      },
    },
    relations: {
      enumerable: true,
      get() {
        counts.relations += 1;
        if (counts.relations > 1) return null;
        return [relationObj];
      },
    },
    bindings: {
      enumerable: true,
      get() {
        counts.bindings += 1;
        if (counts.bindings > 1) return null;
        return [bindingObj];
      },
    },
    requirements: {
      enumerable: true,
      get() {
        counts.requirements += 1;
        if (counts.requirements > 1) return null;
        return ['req-b', 'req-a'];
      },
    },
  });

  const merged = mergeCegSources([part]);
  assert.equal(
    merged.diagnostics.length,
    0,
    JSON.stringify(merged.diagnostics)
  );
  assert.equal(observedPartThis, part);
  assert.deepEqual(counts, {
    concepts: 1,
    evidence: 1,
    relations: 1,
    bindings: 1,
    requirements: 1,
    label: 1,
    meta: 1,
    from: 1,
    bindingReqs: 1,
  });
  assert.deepEqual(merged.source.concepts.policy, { label: 'Policy' });
  assert.deepEqual(merged.source.evidence.clause, {
    meta: { source: 'policy.md' },
  });
  assert.deepEqual(merged.source.relations, [
    { from: 'policy', type: 'governs', to: 'rule' },
  ]);
  assert.deepEqual(merged.source.bindings, [
    {
      concept: 'policy',
      evidence: 'clause',
      requirements: ['req-a', 'req-b'],
      authority: 50,
    },
  ]);
  assert.deepEqual(merged.source.requirements, ['req-a', 'req-b']);
});

test('mergeCegSources rejects non-plain parts and prototype-inherited properties while accepting null-prototype objects', () => {
  const inheritedPart = Object.create({
    concepts: { leaked: { label: 'Leaked' } },
    evidence: { leakedEv: { source: 'leaked.md' } },
    relations: [{ from: 'a', type: 'rel', to: 'b' }],
    bindings: [{ concept: 'a', evidence: 'e', requirements: [] }],
    requirements: ['leaked-req'],
  });

  const nonPlainRes = mergeCegSources([inheritedPart, new Map()]);
  assert.ok(
    nonPlainRes.diagnostics.some(
      (d) => d.code === 'CEG_SOURCE_INVALID' && d.path === 'parts'
    )
  );
  assert.deepEqual(nonPlainRes.source.concepts, {});
  assert.deepEqual(nonPlainRes.source.evidence, {});
  assert.deepEqual(nonPlainRes.source.relations, []);
  assert.deepEqual(nonPlainRes.source.bindings, []);
  assert.deepEqual(nonPlainRes.source.requirements, []);

  const inheritedConcepts = Object.create({ leaked: { label: 'Leaked' } });
  const badFieldRes = mergeCegSources([
    { concepts: inheritedConcepts, relations: 'not-array' },
  ]);
  assert.ok(
    badFieldRes.diagnostics.some(
      (d) => d.code === 'CEG_SOURCE_INVALID' && d.path === 'concepts'
    )
  );
  assert.ok(
    badFieldRes.diagnostics.some(
      (d) => d.code === 'CEG_SOURCE_INVALID' && d.path === 'relations'
    )
  );

  const nullProtoPart = Object.assign(Object.create(null), {
    concepts: Object.assign(Object.create(null), {
      alpha: Object.assign(Object.create(null), { label: 'Alpha' }),
    }),
    evidence: Object.assign(Object.create(null), {
      doc: Object.assign(Object.create(null), {
        meta: Object.assign(Object.create(null), { source: 'alpha.md' }),
      }),
    }),
    requirements: ['req-1'],
  });
  const okNullProto = mergeCegSources([nullProtoPart]);
  assert.equal(
    okNullProto.diagnostics.length,
    0,
    JSON.stringify(okNullProto.diagnostics)
  );
  assert.deepEqual(okNullProto.source.concepts, { alpha: { label: 'Alpha' } });
  assert.deepEqual(okNullProto.source.evidence, {
    doc: { meta: { source: 'alpha.md' } },
  });
  assert.deepEqual(okNullProto.source.requirements, ['req-1']);
});

test('mergeCegSources fails closed on revoked proxies, throwing getters, and sparse arrays', () => {
  const { proxy: revokedParts, revoke: revokeParts } = Proxy.revocable([], {});
  revokeParts();
  const revokedArrRes = mergeCegSources(revokedParts);
  assert.ok(
    revokedArrRes.diagnostics.some(
      (d) => d.code === 'CEG_SOURCE_INVALID' && d.path === 'parts'
    )
  );

  const { proxy: revokedPart, revoke: revokePart } = Proxy.revocable({}, {});
  revokePart();
  const revokedPartRes = mergeCegSources([revokedPart]);
  assert.ok(
    revokedPartRes.diagnostics.some(
      (d) => d.code === 'CEG_SOURCE_INVALID' && d.path === 'parts'
    )
  );

  const throwingGetterPart = {};
  Object.defineProperty(throwingGetterPart, 'concepts', {
    enumerable: true,
    get() {
      throw new Error('boom');
    },
  });
  const throwingRes = mergeCegSources([throwingGetterPart]);
  assert.ok(
    throwingRes.diagnostics.some(
      (d) => d.code === 'CEG_SOURCE_INVALID' && d.path === 'parts'
    )
  );

  const sparseRelations = new Array(2);
  sparseRelations[1] = { from: 'a', type: 't', to: 'b' };
  const sparseRes = mergeCegSources([{ relations: sparseRelations }]);
  assert.ok(
    sparseRes.diagnostics.some(
      (d) => d.code === 'CEG_SOURCE_INVALID' && d.path === 'relations[0]'
    )
  );
});
