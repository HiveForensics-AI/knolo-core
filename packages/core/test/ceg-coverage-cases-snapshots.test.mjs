import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { coverageCasesFromDomainPack } from '../dist/kar/authoring/index.js';

function makeDomainPack() {
  return {
    format: 'ceg-domain-1',
    id: 'test-pack',
    version: '1',
    conceptKinds: [],
    concepts: [{ name: 'contract' }],
    relations: ['supports'],
    rules: [],
    planTemplates: {
      'support-only': {
        version: 1,
        anchor: { mode: 'supplied', concept: 'contract' },
        frontierMap: { supports: 'F_S' },
        depth: 1,
        cardinalityBound: 4,
        coverageMode: 'requirements',
        requirements: {
          F_S: ['req-1'],
          F_O: [],
          F_Q: [],
          F_T: [],
          F_A: [],
        },
        floors: { F_S: '1', F_O: '0', F_Q: '0', F_T: '0', F_A: '0' },
        profile: 'minimum-cover',
        asOf: '2026-06-01',
        minAuthority: null,
        bounds: {
          maxAnchorNodes: 8,
          maxClosureNodes: 32,
          maxClosureEdges: 64,
          maxFrontierEvidence: 16,
          maxRequirementsPerFrontier: 8,
          maxEvidenceBindings: 32,
          maxCoverVisits: 256,
        },
        lexical: null,
      },
    },
  };
}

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

test('coverageCasesFromDomainPack reads pack.planTemplates once to prevent getter TOCTOU', () => {
  const pack = makeDomainPack();
  let planTemplatesReads = 0;
  const oneShotPack = {};
  for (const [key, value] of Object.entries(pack)) {
    if (key === 'planTemplates') {
      Object.defineProperty(oneShotPack, key, {
        enumerable: true,
        configurable: true,
        get() {
          planTemplatesReads += 1;
          if (planTemplatesReads > 1) {
            throw new Error('pack.planTemplates must only be read once');
          }
          return value;
        },
      });
    } else {
      oneShotPack[key] = value;
    }
  }

  const res = coverageCasesFromDomainPack({
    pack: oneShotPack,
    templates: ['support-only'],
    proposition: 'May this agreement terminate?',
  });
  assert.equal(res.ok, true);
  assert.equal(planTemplatesReads, 1);
});

test('coverageCasesFromDomainPack rejects exotic built-in objects and mutating templates arrays without instanceof Error', () => {
  const pack = makeDomainPack();
  const baseInput = {
    pack,
    templates: ['support-only'],
    proposition: 'May this agreement terminate?',
  };
  const rejected = Promise.reject(new Error('ignored'));
  rejected.catch(() => {});

  const exoticInputs = [
    Object.assign(new Date(), baseInput),
    Object.assign(new Map(), baseInput),
    Object.assign(new Error('boom'), baseInput),
    Object.assign(vm.runInNewContext('new Error("cross")'), baseInput),
    Object.assign(rejected, baseInput),
    makeArgumentsObject(baseInput),
    stripProto(new Map(), baseInput),
    stripProto(new Error('stripped'), baseInput),
    stripProto(vm.runInNewContext('new Error("stripped-cross")'), baseInput),
    Object.defineProperty({ ...baseInput }, Symbol.toStringTag, {
      value: 'Spoofed',
      configurable: true,
    }),
  ];

  for (const exotic of exoticInputs) {
    const res = coverageCasesFromDomainPack(exotic);
    assert.equal(res.ok, false);
    assert.equal(res.diagnostics[0].code, 'CEG_DOMAIN_PLAN_INVALID');
  }

  // Exotic queries record must fail closed with structured diagnostic.
  const exoticQueries = stripProto(new Map(), {
    'support-only': 'May this agreement terminate?',
  });
  const qRes = coverageCasesFromDomainPack({
    pack,
    templates: ['support-only'],
    queries: exoticQueries,
  });
  assert.equal(qRes.ok, false);
  assert.equal(qRes.diagnostics[0].code, 'CEG_DOMAIN_PLAN_INVALID');

  // Mutating templates array length during traversal must fail closed.
  const mutatingTemplates = ['support-only'];
  Object.defineProperty(mutatingTemplates, 0, {
    enumerable: true,
    configurable: true,
    get() {
      mutatingTemplates.push('other');
      return 'support-only';
    },
  });
  const mRes = coverageCasesFromDomainPack({
    pack,
    templates: mutatingTemplates,
    proposition: 'May this agreement terminate?',
  });
  assert.equal(mRes.ok, false);
  assert.equal(mRes.diagnostics[0].code, 'CEG_DOMAIN_PLAN_INVALID');
});

test('coverageCasesFromDomainPack fails closed on revoked proxies and stripped weak built-ins', () => {
  const base = {
    pack: makeDomainPack(),
    templates: ['support-only'],
    proposition: 'May this agreement terminate?',
  };
  const revoked = (target) => {
    const { proxy, revoke } = Proxy.revocable(target, {});
    revoke();
    return proxy;
  };
  const stripped = (value, extra) => {
    Object.setPrototypeOf(value, Object.prototype);
    return Object.assign(value, extra);
  };
  const inputs = [
    revoked({ ...base }),
    revoked([]),
    { ...base, pack: revoked(makeDomainPack()) },
    { ...base, templates: revoked(['support-only']) },
    { ...base, queries: revoked({}) },
    stripped(new WeakRef({}), base),
    stripped(new FinalizationRegistry(() => {}), base),
  ];
  for (const input of inputs) {
    const res = coverageCasesFromDomainPack(input);
    assert.equal(res.ok, false);
    assert.equal(res.diagnostics[0].code, 'CEG_DOMAIN_PLAN_INVALID');
  }
});
