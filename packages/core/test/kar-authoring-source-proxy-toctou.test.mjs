import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addCegBinding,
  addCegConcept,
  addCegEvidence,
  addCegRelation,
  createCegSource,
  emitCegSourceYaml,
  mergeCegSources,
  parseAuthoringDocument,
  parseCegSource,
} from '../dist/experimental/kar/authoring/index.js';

test('mergeCegSources fails closed on revoked Proxies, throwing getters, sparse arrays, and invalid lengths', () => {
  const revokedParts = Proxy.revocable([], {});
  revokedParts.revoke();
  const resRevParts = mergeCegSources(revokedParts.proxy);
  assert.ok(resRevParts.diagnostics.some((d) => d.severity === 'error'));

  const revokedPart = Proxy.revocable({ concepts: { a: {} } }, {});
  revokedPart.revoke();
  const resRevPart = mergeCegSources([revokedPart.proxy]);
  assert.ok(resRevPart.diagnostics.some((d) => d.severity === 'error'));

  const revokedConcepts = Proxy.revocable({ a: {} }, {});
  revokedConcepts.revoke();
  const resRevConcepts = mergeCegSources([{ concepts: revokedConcepts.proxy }]);
  assert.ok(resRevConcepts.diagnostics.some((d) => d.severity === 'error'));

  const throwingPart = {};
  Object.defineProperty(throwingPart, 'concepts', {
    enumerable: true,
    get() {
      throw new Error('boom concepts');
    },
  });
  const resThrow = mergeCegSources([throwingPart]);
  assert.ok(resThrow.diagnostics.some((d) => d.severity === 'error'));

  const throwingEntry = {};
  Object.defineProperty(throwingEntry, 'a', {
    enumerable: true,
    get() {
      throw new Error('boom entry');
    },
  });
  const resThrowEntry = mergeCegSources([{ concepts: throwingEntry }]);
  assert.ok(resThrowEntry.diagnostics.some((d) => d.severity === 'error'));

  const sparse = [];
  sparse[1] = { concepts: { a: {} } };
  const resSparse = mergeCegSources(sparse);
  assert.ok(resSparse.diagnostics.some((d) => d.severity === 'error'));

  for (const badLen of [-0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
    const badLenProxy = new Proxy([], {
      getOwnPropertyDescriptor(target, prop) {
        if (prop === 'length') {
          return {
            value: badLen,
            writable: true,
            enumerable: false,
            configurable: false,
          };
        }
        return Reflect.getOwnPropertyDescriptor(target, prop);
      },
      get(target, prop, receiver) {
        if (prop === 'length') return badLen;
        return Reflect.get(target, prop, receiver);
      },
    });
    const resBadLen = mergeCegSources(badLenProxy);
    assert.ok(resBadLen.diagnostics.some((d) => d.severity === 'error'));
  }
});

test('mergeCegSources reads part getters once (no TOCTOU) and ignores inherited properties', () => {
  let conceptReads = 0;
  let evidenceReads = 0;
  let relReads = 0;
  const part = {};
  Object.defineProperty(part, 'concepts', {
    enumerable: true,
    get() {
      conceptReads += 1;
      return conceptReads === 1 ? { c1: { label: 'One' } } : null;
    },
  });
  Object.defineProperty(part, 'evidence', {
    enumerable: true,
    get() {
      evidenceReads += 1;
      return evidenceReads === 1 ? { e1: { source: 'doc.md' } } : null;
    },
  });
  Object.defineProperty(part, 'relations', {
    enumerable: true,
    get() {
      relReads += 1;
      return relReads === 1 ? [] : null;
    },
  });
  const merged = mergeCegSources([part]);
  assert.equal(merged.diagnostics.length, 0);
  assert.equal(conceptReads, 1);
  assert.equal(evidenceReads, 1);
  assert.equal(relReads, 1);
  assert.equal(merged.source.concepts.c1.label, 'One');

  const inherited = Object.create({
    concepts: { leaked: { label: 'bad' } },
    evidence: { evLeaked: { source: 'bad.md' } },
    requirements: ['leaked-req'],
  });
  const mergedInherited = mergeCegSources([inherited]);
  assert.equal(mergedInherited.diagnostics.length, 0);
  assert.equal(Object.keys(mergedInherited.source.concepts).length, 0);
  assert.equal(Object.keys(mergedInherited.source.evidence).length, 0);
  assert.equal(mergedInherited.source.requirements.length, 0);
});

test('CegSourceBuilder reads fields once from own properties only and ignores inherited selector meta', () => {
  let labelReads = 0;
  const fields = {};
  Object.defineProperty(fields, 'label', {
    enumerable: true,
    get() {
      labelReads += 1;
      return labelReads === 1 ? 'Valid' : 'Tampered';
    },
  });
  let metaReads = 0;
  const selector = {};
  Object.defineProperty(selector, 'meta', {
    enumerable: true,
    get() {
      metaReads += 1;
      return metaReads === 1 ? { source: 'a.md' } : null;
    },
  });
  const built = createCegSource()
    .concept('c1', fields)
    .evidence('e1', selector)
    .build();
  assert.equal(built.diagnostics.length, 0);
  assert.equal(labelReads, 1);
  assert.equal(metaReads, 1);
  assert.equal(built.source.concepts.c1.label, 'Valid');
  assert.equal(built.source.evidence.e1.meta.source, 'a.md');

  const inheritedSelector = Object.assign(
    Object.create({ meta: { leaked: 'yes' } }),
    { source: 'own.md' }
  );
  const built2 = createCegSource().evidence('e2', inheritedSelector).build();
  assert.equal(built2.diagnostics.length, 0);
  assert.equal(built2.source.evidence.e2.source, 'own.md');
  assert.equal('meta' in built2.source.evidence.e2, false);
});

test('CegSourceBuilder fails closed on unreadable or invalid concept, evidence, and bind inputs', () => {
  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();

  // concept() with revoked Proxy or throwing label/note getter
  const badConceptRevoked = createCegSource().concept('c1', revoked).build();
  assert.ok(
    badConceptRevoked.diagnostics.some((d) => d.code === 'CEG_SOURCE_INVALID')
  );
  assert.equal('c1' in badConceptRevoked.source.concepts, false);

  const throwingLabel = {};
  Object.defineProperty(throwingLabel, 'label', {
    enumerable: true,
    get() {
      throw new Error('boom-label');
    },
  });
  const badConceptGetter = createCegSource()
    .concept('c1', throwingLabel)
    .build();
  assert.ok(
    badConceptGetter.diagnostics.some((d) => d.code === 'CEG_SOURCE_INVALID')
  );
  assert.equal('c1' in badConceptGetter.source.concepts, false);

  // evidence() with revoked Proxy or throwing meta getter
  const badEvRevoked = createCegSource().evidence('e1', revoked).build();
  assert.ok(
    badEvRevoked.diagnostics.some((d) => d.code === 'CEG_SOURCE_INVALID')
  );
  assert.equal('e1' in badEvRevoked.source.evidence, false);

  const throwingMeta = {};
  Object.defineProperty(throwingMeta, 'meta', {
    enumerable: true,
    get() {
      throw new Error('boom-meta');
    },
  });
  const badEvMeta = createCegSource().evidence('e1', throwingMeta).build();
  assert.ok(badEvMeta.diagnostics.some((d) => d.code === 'CEG_SOURCE_INVALID'));
  assert.equal('e1' in badEvMeta.source.evidence, false);

  // bind() with sparse requirements array
  const sparseReqs = ['r1', , 'r3'];
  const badBindSparse = createCegSource()
    .bind('c1', { evidence: 'e1', requirements: sparseReqs })
    .build();
  assert.ok(
    badBindSparse.diagnostics.some((d) => d.code === 'CEG_SOURCE_INVALID')
  );
  assert.equal(badBindSparse.source.bindings.length, 0);

  // bind() with revoked Proxy requirements
  const { proxy: revokedArr, revoke: revokeArr } = Proxy.revocable([], {});
  revokeArr();
  const badBindRevokedReqs = createCegSource()
    .bind('c1', { evidence: 'e1', requirements: revokedArr })
    .build();
  assert.ok(
    badBindRevokedReqs.diagnostics.some((d) => d.code === 'CEG_SOURCE_INVALID')
  );
  assert.equal(badBindRevokedReqs.source.bindings.length, 0);

  // bind() with mutating requirements length during iteration
  const mutReqs = ['r1', 'r2'];
  Object.defineProperty(mutReqs, 0, {
    enumerable: true,
    configurable: true,
    get() {
      mutReqs.push('r3');
      return 'r1';
    },
  });
  const badBindMut = createCegSource()
    .bind('c1', { evidence: 'e1', requirements: mutReqs })
    .build();
  assert.ok(
    badBindMut.diagnostics.some((d) => d.code === 'CEG_SOURCE_INVALID')
  );
  assert.equal(badBindMut.source.bindings.length, 0);

  // bind() with throwing unauthorized getter (never fail-open!)
  const throwingUnauth = { evidence: 'e1' };
  Object.defineProperty(throwingUnauth, 'unauthorized', {
    enumerable: true,
    get() {
      throw new Error('boom-unauth');
    },
  });
  const badBindUnauth = createCegSource().bind('c1', throwingUnauth).build();
  assert.ok(
    badBindUnauth.diagnostics.some((d) => d.code === 'CEG_SOURCE_INVALID')
  );
  assert.equal(badBindUnauth.source.bindings.length, 0);

  // bind() with throwing validFrom / provenance getter
  const throwingValidFrom = { evidence: 'e1' };
  Object.defineProperty(throwingValidFrom, 'validFrom', {
    enumerable: true,
    get() {
      throw new Error('boom-validFrom');
    },
  });
  const badBindValidFrom = createCegSource()
    .bind('c1', throwingValidFrom)
    .build();
  assert.ok(
    badBindValidFrom.diagnostics.some((d) => d.code === 'CEG_SOURCE_INVALID')
  );
  assert.equal(badBindValidFrom.source.bindings.length, 0);
});

test('addCegEvidence uses single-pass snapshot without TOCTOU spreads and guards Proxy traps', () => {
  let evidenceGetterReads = 0;
  let existingAliasReads = 0;
  const evObj = {};
  Object.defineProperty(evObj, 'e0', {
    enumerable: true,
    get() {
      existingAliasReads += 1;
      return existingAliasReads === 1
        ? { source: 'a.md' }
        : { source: 'tampered.md' };
    },
  });
  const base = {
    format: 'ceg-source-v1',
    concepts: {},
    relations: [],
    bindings: [],
    requirements: [],
  };
  Object.defineProperty(base, 'evidence', {
    enumerable: true,
    get() {
      evidenceGetterReads += 1;
      return evObj;
    },
  });
  const added = addCegEvidence(base, 'e1', { source: 'b.md' });
  assert.equal(added.diagnostics.length, 0);
  assert.equal(evidenceGetterReads, 1);
  assert.equal(existingAliasReads, 1);
  assert.equal(added.source.evidence.e0.source, 'a.md');
  assert.equal(added.source.evidence.e1.source, 'b.md');

  // Proxy whose getOwnPropertyDescriptor trap throws on evidence inspection
  const hostileEvProxy = new Proxy(
    {},
    {
      ownKeys() {
        return ['e0'];
      },
      getOwnPropertyDescriptor() {
        throw new Error('trap-boom');
      },
    }
  );
  const hostileBase = {
    format: 'ceg-source-v1',
    concepts: {},
    evidence: hostileEvProxy,
    relations: [],
    bindings: [],
    requirements: [],
  };
  const resHostile = addCegEvidence(hostileBase, 'e1', { source: 'b.md' });
  assert.ok(
    resHostile.diagnostics.some((d) => d.code === 'CEG_SOURCE_INVALID')
  );
});

test('buildFrom, addCegRelation, addCegBinding, and mergeCegSources fail closed on nested revoked Proxies and throwing getters', () => {
  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();

  // buildFrom with revoked base
  const bfRevoked = createCegSource()
    .concept('c1', { label: 'Ok' })
    .buildFrom(revoked);
  assert.ok(bfRevoked.diagnostics.some((d) => d.code === 'CEG_SOURCE_INVALID'));

  // addCegConcept / addCegRelation / addCegBinding with revoked base or binding
  const acRevoked = addCegConcept(revoked, 'c1', { label: 'Ok' });
  assert.ok(acRevoked.diagnostics.some((d) => d.code === 'CEG_SOURCE_INVALID'));

  const arRevoked = addCegRelation(revoked, 'c1', 'requires', 'c2');
  assert.ok(arRevoked.diagnostics.some((d) => d.code === 'CEG_SOURCE_INVALID'));

  const abRevokedBase = addCegBinding(revoked, {
    concept: 'c1',
    evidence: 'e1',
    requirements: [],
  });
  assert.ok(
    abRevokedBase.diagnostics.some((d) => d.code === 'CEG_SOURCE_INVALID')
  );

  const validBase = createCegSource().build().source;
  const abRevokedBinding = addCegBinding(validBase, revoked);
  assert.ok(
    abRevokedBinding.diagnostics.some((d) => d.code === 'CEG_SOURCE_INVALID')
  );

  // mergeCegSources with nested revoked Proxy in concepts, evidence, relations, bindings
  const mergedNested = mergeCegSources([
    {
      concepts: { c1: revoked },
      evidence: { e1: revoked },
      relations: [revoked],
      bindings: [revoked],
    },
  ]);
  assert.ok(mergedNested.diagnostics.some((d) => d.path === 'concepts.c1'));
  assert.ok(mergedNested.diagnostics.some((d) => d.path === 'evidence.e1'));
  assert.ok(mergedNested.diagnostics.some((d) => d.path === 'relations[0]'));
  assert.ok(mergedNested.diagnostics.some((d) => d.path === 'bindings[0]'));
  assert.equal(Object.keys(mergedNested.source.concepts).length, 0);
  assert.equal(Object.keys(mergedNested.source.evidence).length, 0);
  assert.equal(mergedNested.source.relations.length, 0);
  assert.equal(mergedNested.source.bindings.length, 0);
});

test('emitCegSourceYaml quotes leading "- foo" scalars verbatim for safe YAML round-trip', () => {
  const built = createCegSource()
    .concept('policy', { label: '- foo', note: '-s' })
    .build();
  assert.equal(built.diagnostics.length, 0);
  const yaml = emitCegSourceYaml(built.source);
  assert.match(yaml, /label: "- foo"/);
  assert.match(yaml, /note: "-s"/);
  const parsed = parseCegSource(yaml);
  assert.equal(parsed.ok, true, JSON.stringify(parsed.diagnostics));
  assert.equal(parsed.source.concepts.policy.label, '- foo');
  assert.equal(parsed.source.concepts.policy.note, '-s');

  const reqBuilt = createCegSource().requirement('- foo').build();
  const reqYaml = emitCegSourceYaml(reqBuilt.source);
  assert.match(reqYaml, /- "- foo"/);
  const parsedDoc = parseAuthoringDocument(reqYaml);
  assert.equal(parsedDoc.ok, true, JSON.stringify(parsedDoc.diagnostics));
  assert.deepEqual(parsedDoc.value.requirements, ['- foo']);
});

test('cloneSelector skips meta in the generic key loop (no TOCTOU double read)', () => {
  let calls = 0;
  const selector = { objectId: 'o1' };
  Object.defineProperty(selector, 'meta', {
    enumerable: true,
    configurable: true,
    get() {
      calls += 1;
      return calls === 1 ? undefined : 'evil';
    },
  });
  const base = createCegSource().build().source;
  const res = addCegEvidence(base, 'e1', selector);
  const e1 = res.source.evidence && res.source.evidence.e1;
  if (e1) {
    assert.notEqual(e1.meta, 'evil');
  }
  assert.equal(calls, 1);
});

test('addCegEvidence rejects non-string aliases without coercing them', () => {
  const base = createCegSource().build().source;
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  for (const alias of [revoked.proxy, Object.create(null)]) {
    const res = addCegEvidence(base, alias, {});
    assert.equal(res.diagnostics.length, 1);
    assert.equal(res.diagnostics[0].path, 'evidence');
    assert.equal(
      res.diagnostics[0].message,
      'Evidence alias must be a string.'
    );
    assert.equal(res.source, base);
  }
});

test('CegSourceBuilder.bind rejects a non-string concept instead of falling back to binding.concept', () => {
  const built = createCegSource()
    .bind(undefined, { concept: 'hijacked', evidence: 'e1' })
    .build();
  assert.ok(
    built.diagnostics.some(
      (d) => d.code === 'CEG_SOURCE_INVALID' && d.path === 'bindings'
    )
  );
  assert.equal(built.source.bindings.length, 0);
});

test('mergeCegSources fails closed when a Proxy key vanishes between enumeration and read', () => {
  const vanishing = () => {
    const seen = new Set();
    return new Proxy(
      {},
      {
        ownKeys: () => ['k1'],
        getOwnPropertyDescriptor(_t, key) {
          if (key !== 'k1' || seen.has(key)) return undefined;
          seen.add(key);
          return {
            value: {},
            enumerable: true,
            configurable: true,
            writable: true,
          };
        },
      }
    );
  };
  const res = mergeCegSources([
    { concepts: vanishing(), evidence: vanishing() },
  ]);
  assert.ok(
    res.diagnostics.some(
      (d) => d.severity === 'error' && d.path === 'concepts.k1'
    )
  );
  assert.ok(
    res.diagnostics.some(
      (d) => d.severity === 'error' && d.path === 'evidence.k1'
    )
  );
  assert.equal(Object.keys(res.source.concepts).length, 0);
  assert.equal(Object.keys(res.source.evidence).length, 0);
});
