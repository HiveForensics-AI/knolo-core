import { types } from 'node:util';

export const BOUNDS = Object.freeze({
  maxAnchorNodes: 8,
  maxClosureNodes: 32,
  maxClosureEdges: 64,
  maxFrontierEvidence: 16,
  maxRequirementsPerFrontier: 8,
  maxEvidenceBindings: 32,
  maxCoverVisits: 10000,
});

const FRONTIERS = ['F_S', 'F_O', 'F_Q', 'F_T', 'F_A'];
const ZERO_FLOORS = Object.freeze({
  F_S: '0',
  F_O: '0',
  F_Q: '0',
  F_T: '0',
  F_A: '0',
});

function requirements(patch = {}) {
  const out = {};
  for (const frontier of FRONTIERS) {
    out[frontier] = Array.isArray(patch[frontier]) ? [...patch[frontier]] : [];
  }
  return out;
}

function floors(patch = {}) {
  return { ...ZERO_FLOORS, ...patch };
}

function supplied(nodeId, queryTerm) {
  return { mode: 'supplied', witness: [{ nodeId, queryTerm }] };
}

function deepFreeze(value, seen = new Set()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  Object.freeze(value);
  for (const key of Object.keys(value)) {
    deepFreeze(value[key], seen);
  }
  return value;
}

export const SCENARIOS = [
  {
    id: 'support-opposition',
    query: 'Can the customer cancel the room?',
    documents: [
      {
        label: 'general-policy',
        source: 'front-desk/cancellation-policy',
        text: 'A guest may cancel a lodging reservation before the day of arrival and receive the deposit back.',
      },
      {
        label: 'enterprise-clause',
        source: 'contracts/enterprise-lodging',
        text: 'An enterprise lodging commitment cannot be cancelled after the agreement is signed.',
      },
    ],
    nodes: ['lodging', 'general-policy', 'enterprise-clause'],
    relations: [
      {
        id: 'r-permit',
        from: 'lodging',
        relation: 'permits',
        to: 'general-policy',
      },
      {
        id: 'r-prohibit',
        from: 'lodging',
        relation: 'prohibits',
        to: 'enterprise-clause',
      },
    ],
    bindings: [
      {
        id: 'b-policy',
        nodeId: 'general-policy',
        evidence: 'general-policy',
        requirements: ['cancel-allowed'],
        provenance: 'hand:general-policy',
      },
      {
        id: 'b-enterprise',
        nodeId: 'enterprise-clause',
        evidence: 'enterprise-clause',
        requirements: ['commitment-bars-cancel'],
        provenance: 'hand:enterprise-clause',
      },
    ],
    frontierMap: { permits: 'F_S', prohibits: 'F_O' },
    requirements: requirements({
      F_S: ['cancel-allowed'],
      F_O: ['commitment-bars-cancel'],
    }),
    floors: floors({ F_S: '1', F_O: '1' }),
    cases: [
      {
        name: 'support-opposition',
        patch: {},
        status: 'SATISFIED',
        selection: {
          kind: 'labels',
          labels: ['general-policy', 'enterprise-clause'],
        },
        frontiers: {
          F_S: ['general-policy'],
          F_O: ['enterprise-clause'],
          F_Q: [],
          F_T: [],
          F_A: [],
        },
      },
      {
        name: 'supplied-suite',
        patch: { anchor: supplied('lodging', 'suite') },
        status: 'SATISFIED',
        selection: {
          kind: 'labels',
          labels: ['general-policy', 'enterprise-clause'],
        },
        frontiers: {
          F_S: ['general-policy'],
          F_O: ['enterprise-clause'],
          F_Q: [],
          F_T: [],
          F_A: [],
        },
      },
      {
        name: 'recompute-misses-room',
        patch: { anchor: { mode: 'recompute', procedure: 'member-id-v1' } },
        status: 'UNSATISFIED_EVIDENCE_REQUIREMENTS',
        selection: { kind: 'labels', labels: [] },
        frontiers: { F_S: [], F_O: [], F_Q: [], F_T: [], F_A: [] },
      },
    ],
  },
  {
    id: 'support-opposition-qualifier',
    query: 'Can the customer cancel the room?',
    documents: [
      {
        label: 'general-policy',
        source: 'front-desk/standard-policy',
        text: 'The standard lodging policy permits the customer to cancel before the arrival date.',
      },
      {
        label: 'contradicting-agreement',
        source: 'contracts/group-agreement',
        text: 'The signed group agreement prohibits cancellation once the room block is confirmed.',
      },
      {
        label: 'grandfathered-amendment',
        source: 'contracts/grandfathered-amendment',
        text: 'Bookings made before the amendment keep the former cancellation window.',
      },
    ],
    nodes: [
      'lodging',
      'general-policy',
      'contradicting-agreement',
      'grandfathered-amendment',
    ],
    relations: [
      {
        id: 'r-permit',
        from: 'lodging',
        relation: 'permits',
        to: 'general-policy',
      },
      {
        id: 'r-prohibit',
        from: 'lodging',
        relation: 'prohibits',
        to: 'contradicting-agreement',
      },
      {
        id: 'r-qualify',
        from: 'lodging',
        relation: 'qualifies',
        to: 'grandfathered-amendment',
      },
    ],
    bindings: [
      {
        id: 'b-general',
        nodeId: 'general-policy',
        evidence: 'general-policy',
        requirements: ['standard-cancel'],
        provenance: 'hand:general-policy',
      },
      {
        id: 'b-agreement',
        nodeId: 'contradicting-agreement',
        evidence: 'contradicting-agreement',
        requirements: ['agreement-bars'],
        provenance: 'hand:agreement',
      },
      {
        id: 'b-amendment',
        nodeId: 'grandfathered-amendment',
        evidence: 'grandfathered-amendment',
        requirements: ['grandfather-window'],
        provenance: 'hand:amendment',
      },
    ],
    frontierMap: { permits: 'F_S', prohibits: 'F_O', qualifies: 'F_Q' },
    requirements: requirements({
      F_S: ['standard-cancel'],
      F_O: ['agreement-bars'],
      F_Q: ['grandfather-window'],
    }),
    floors: floors({ F_S: '1', F_O: '1', F_Q: '1' }),
    cases: [
      {
        name: 'support-opposition-qualifier',
        patch: {},
        status: 'SATISFIED',
        selection: {
          kind: 'labels',
          labels: [
            'general-policy',
            'contradicting-agreement',
            'grandfathered-amendment',
          ],
        },
        frontiers: {
          F_S: ['general-policy'],
          F_O: ['contradicting-agreement'],
          F_Q: ['grandfathered-amendment'],
          F_T: [],
          F_A: [],
        },
      },
    ],
  },
  {
    id: 'temporal-applicability',
    query: 'Which cancellation rule applies to the lodging?',
    documents: [
      {
        label: 'old-rule',
        source: 'policy/cancellation-2020',
        text: 'Until 2024 a customer could cancel a lodging reservation on the day of arrival.',
      },
      {
        label: 'current-rule',
        source: 'policy/cancellation-2024',
        text: 'From 2024 through 2026 a customer may cancel a lodging reservation until the day before arrival.',
      },
      {
        label: 'future-rule',
        source: 'policy/cancellation-2027',
        text: 'Beginning in 2027 a lodging cancellation requires fourteen days of notice.',
      },
    ],
    nodes: ['lodging', 'old-rule', 'current-rule', 'future-rule'],
    relations: [
      { id: 'r-old', from: 'lodging', relation: 'permits', to: 'old-rule' },
      {
        id: 'r-current',
        from: 'lodging',
        relation: 'permits',
        to: 'current-rule',
      },
      {
        id: 'r-future',
        from: 'lodging',
        relation: 'permits',
        to: 'future-rule',
      },
    ],
    bindings: [
      {
        id: 'b-old',
        nodeId: 'old-rule',
        evidence: 'old-rule',
        requirements: ['rule'],
        validFrom: '2020-01-01',
        validUntil: '2024-01-01',
        provenance: 'hand:old-rule',
      },
      {
        id: 'b-current',
        nodeId: 'current-rule',
        evidence: 'current-rule',
        requirements: ['rule'],
        validFrom: '2024-01-01',
        validUntil: '2027-01-01',
        provenance: 'hand:current-rule',
      },
      {
        id: 'b-future',
        nodeId: 'future-rule',
        evidence: 'future-rule',
        requirements: ['rule'],
        validFrom: '2027-01-01',
        provenance: 'hand:future-rule',
      },
    ],
    frontierMap: { permits: 'F_S' },
    requirements: requirements({ F_S: ['rule'] }),
    floors: floors({ F_S: '1' }),
    cases: [
      {
        name: 'temporal-2023-06-15',
        patch: { asOf: '2023-06-15' },
        status: 'SATISFIED',
        selection: { kind: 'labels', labels: ['old-rule'] },
        frontiers: {
          F_S: ['old-rule', 'current-rule', 'future-rule'],
          F_O: [],
          F_Q: [],
          F_T: [],
          F_A: [],
        },
      },
      {
        name: 'temporal-2024-01-01',
        patch: { asOf: '2024-01-01' },
        status: 'SATISFIED',
        selection: { kind: 'labels', labels: ['current-rule'] },
        frontiers: {
          F_S: ['old-rule', 'current-rule', 'future-rule'],
          F_O: [],
          F_Q: [],
          F_T: [],
          F_A: [],
        },
      },
      {
        name: 'temporal-2026-10-10',
        patch: { asOf: '2026-10-10' },
        status: 'SATISFIED',
        selection: { kind: 'labels', labels: ['current-rule'] },
        frontiers: {
          F_S: ['old-rule', 'current-rule', 'future-rule'],
          F_O: [],
          F_Q: [],
          F_T: [],
          F_A: [],
        },
      },
      {
        name: 'temporal-2027-03-01',
        patch: { asOf: '2027-03-01' },
        status: 'SATISFIED',
        selection: { kind: 'labels', labels: ['future-rule'] },
        frontiers: {
          F_S: ['old-rule', 'current-rule', 'future-rule'],
          F_O: [],
          F_Q: [],
          F_T: [],
          F_A: [],
        },
      },
    ],
  },
  {
    id: 'authority',
    query: 'May the desk cancel a confirmed lodging?',
    documents: [
      {
        label: 'statute',
        source: 'authority/enterprise-statute',
        text: 'A recorded enterprise statute prohibits unilateral cancellation of a confirmed lodging.',
      },
      {
        label: 'memo',
        source: 'authority/staff-memo',
        text: 'An internal staff memo says the desk should refuse same-day cancellation requests.',
      },
      {
        label: 'general-policy',
        source: 'front-desk/manual',
        text: 'The front desk manual describes how a customer asks to cancel a room.',
      },
    ],
    nodes: ['lodging', 'statute', 'memo', 'general-policy'],
    relations: [
      {
        id: 'r-statute',
        from: 'lodging',
        relation: 'prohibits',
        to: 'statute',
      },
      { id: 'r-memo', from: 'lodging', relation: 'prohibits', to: 'memo' },
      {
        id: 'r-policy',
        from: 'lodging',
        relation: 'permits',
        to: 'general-policy',
      },
    ],
    bindings: [
      {
        id: 'b-statute',
        nodeId: 'statute',
        evidence: 'statute',
        requirements: ['bars-cancel'],
        authority: 80,
        provenance: 'hand:statute',
      },
      {
        id: 'b-memo',
        nodeId: 'memo',
        evidence: 'memo',
        requirements: ['bars-cancel'],
        authority: 20,
        provenance: 'hand:memo',
      },
      {
        id: 'b-policy',
        nodeId: 'general-policy',
        evidence: 'general-policy',
        requirements: ['how-to-ask'],
        provenance: 'hand:manual',
      },
    ],
    frontierMap: { prohibits: 'F_O', permits: 'F_S' },
    requirements: requirements({ F_O: ['bars-cancel'] }),
    floors: floors({ F_O: '1' }),
    cases: [
      {
        name: 'authority-any',
        patch: { minAuthority: null },
        status: 'SATISFIED',
        selection: { kind: 'lex-min', labels: ['statute', 'memo'] },
        frontiers: {
          F_S: ['general-policy'],
          F_O: ['statute', 'memo'],
          F_Q: [],
          F_T: [],
          F_A: [],
        },
      },
      {
        name: 'authority-50',
        patch: { minAuthority: 50 },
        status: 'SATISFIED',
        selection: { kind: 'labels', labels: ['statute'] },
        frontiers: {
          F_S: ['general-policy'],
          F_O: ['statute', 'memo'],
          F_Q: [],
          F_T: [],
          F_A: [],
        },
      },
      {
        name: 'authority-100',
        patch: { minAuthority: 100 },
        status: 'UNSATISFIED_EVIDENCE_REQUIREMENTS',
        selection: { kind: 'labels', labels: [] },
        frontiers: {
          F_S: ['general-policy'],
          F_O: ['statute', 'memo'],
          F_Q: [],
          F_T: [],
          F_A: [],
        },
      },
    ],
  },
  {
    id: 'genuine-gap',
    query: 'Can the customer cancel the room?',
    documents: [
      {
        label: 'general-policy',
        source: 'front-desk/cancellation-policy',
        text: 'A guest may cancel a lodging reservation before the day of arrival and receive the deposit back.',
      },
      {
        label: 'brochure',
        source: 'marketing/welcome-brochure',
        text: 'The welcome brochure describes the room, the view, and the breakfast hour.',
      },
    ],
    nodes: ['lodging', 'general-policy', 'brochure'],
    relations: [
      {
        id: 'r-permit',
        from: 'lodging',
        relation: 'permits',
        to: 'general-policy',
      },
      {
        id: 'r-mention',
        from: 'lodging',
        relation: 'mentions',
        to: 'brochure',
      },
    ],
    bindings: [
      {
        id: 'b-policy',
        nodeId: 'general-policy',
        evidence: 'general-policy',
        requirements: ['cancel-allowed'],
        provenance: 'hand:general-policy',
      },
      {
        id: 'b-brochure',
        nodeId: 'brochure',
        evidence: 'brochure',
        requirements: ['amenities'],
        provenance: 'hand:brochure',
      },
    ],
    frontierMap: { permits: 'F_S', prohibits: 'F_O' },
    requirements: requirements({
      F_S: ['cancel-allowed'],
      F_O: ['commitment-bars-cancel'],
    }),
    floors: floors({ F_S: '1', F_O: '1' }),
    cases: [
      {
        name: 'genuine-gap',
        patch: {},
        status: 'UNSATISFIED_EVIDENCE_REQUIREMENTS',
        selection: { kind: 'labels', labels: [] },
        frontiers: {
          F_S: ['general-policy'],
          F_O: [],
          F_Q: [],
          F_T: [],
          F_A: [],
        },
      },
    ],
  },
];

deepFreeze(SCENARIOS);

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_KEYS = Object.keys;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const URL_HREF =
  typeof URL === 'function'
    ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
    : undefined;
const URL_SEARCH_PARAMS_HAS =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.has
    : undefined;
const SENTINEL_OBJ = {};

function hasExoticBuiltinBrand(value) {
  try {
    if (ArrayBuffer.isView(value)) return true;
    if (
      types.isNativeError(value) ||
      types.isPromise(value) ||
      types.isDate(value) ||
      types.isRegExp(value) ||
      types.isMap(value) ||
      types.isSet(value) ||
      types.isWeakMap(value) ||
      types.isWeakSet(value) ||
      types.isAnyArrayBuffer(value) ||
      types.isArrayBufferView(value) ||
      types.isBoxedPrimitive(value) ||
      types.isArgumentsObject(value) ||
      types.isGeneratorObject(value) ||
      types.isAsyncFunction(value) ||
      types.isMapIterator(value) ||
      types.isSetIterator(value) ||
      types.isModuleNamespaceObject(value) ||
      types.isExternal(value)
    ) {
      return true;
    }
    if (value instanceof Error) return true;
  } catch {
    return true;
  }
  if (WEAK_REF_DEREF) {
    try {
      REFLECT_APPLY(WEAK_REF_DEREF, value, []);
      return true;
    } catch {}
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [SENTINEL_OBJ]);
      return true;
    } catch {}
  }
  if (URL_HREF) {
    try {
      REFLECT_APPLY(URL_HREF, value, []);
      return true;
    } catch {}
  }
  if (URL_SEARCH_PARAMS_HAS) {
    try {
      REFLECT_APPLY(URL_SEARCH_PARAMS_HAS, value, ['']);
      return true;
    } catch {}
  }
  return false;
}

function isPlainRecord(value) {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return false;
    }
    if (hasExoticBuiltinBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}
const OBJ_DEFINE_PROPERTY = Object.defineProperty;

function ownProp(record, key) {
  return REFLECT_APPLY(HAS_OWN, record, [key]) ? record[key] : undefined;
}

function isNonNegSafeInt(value) {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    !Object.is(value, -0) &&
    value >= 0
  );
}

function snapshotDenseArray(value) {
  try {
    if (!ARRAY_IS_ARRAY(value)) return null;
    const len = value.length;
    if (!isNonNegSafeInt(len)) return null;
    if (
      len > 0 &&
      (!REFLECT_APPLY(HAS_OWN, value, [0]) ||
        !REFLECT_APPLY(HAS_OWN, value, [len - 1]))
    ) {
      return null;
    }
    const out = [];
    for (let i = 0; i < len; i += 1) {
      if (!REFLECT_APPLY(HAS_OWN, value, [i])) return null;
      out.push(value[i]);
    }
    if (!Object.is(value.length, len)) return null;
    return out;
  } catch {
    return null;
  }
}

function clonePlainOwn(record) {
  const out = {};
  for (const key of OBJ_KEYS(record)) {
    if (!REFLECT_APPLY(HAS_OWN, record, [key])) continue;
    OBJ_DEFINE_PROPERTY(out, key, {
      value: record[key],
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return out;
}

export function buildPlan(spec, patch = {}) {
  if (!isPlainRecord(spec)) {
    throw new TypeError('buildPlan requires a plain scenario spec object.');
  }
  if (!isPlainRecord(patch)) {
    throw new TypeError('buildPlan patch must be a plain object.');
  }
  let rawSpecReqs;
  let rawSpecFrontierMap;
  let rawSpecFloors;
  try {
    rawSpecReqs = ownProp(spec, 'requirements');
    rawSpecFrontierMap = ownProp(spec, 'frontierMap');
    rawSpecFloors = ownProp(spec, 'floors');
  } catch {
    throw new TypeError('buildPlan requires a readable scenario spec object.');
  }

  const specReqs = isPlainRecord(rawSpecReqs) ? rawSpecReqs : null;
  const clonedRequirements = {};
  for (const frontier of FRONTIERS) {
    let list;
    try {
      list = specReqs ? ownProp(specReqs, frontier) : undefined;
    } catch {
      throw new TypeError('buildPlan requires readable scenario requirements.');
    }
    if (list === undefined) {
      clonedRequirements[frontier] = [];
    } else {
      const dense = snapshotDenseArray(list);
      if (!dense) {
        throw new TypeError(
          'buildPlan requires dense arrays in spec.requirements.'
        );
      }
      clonedRequirements[frontier] = dense;
    }
  }

  let clonedFrontierMap;
  let clonedFloors;
  try {
    clonedFrontierMap = isPlainRecord(rawSpecFrontierMap)
      ? clonePlainOwn(rawSpecFrontierMap)
      : {};
    clonedFloors = isPlainRecord(rawSpecFloors)
      ? clonePlainOwn(rawSpecFloors)
      : { ...ZERO_FLOORS };
  } catch {
    throw new TypeError('buildPlan requires readable scenario spec fields.');
  }

  let patchSnapshot;
  try {
    patchSnapshot = clonePlainOwn(patch);
  } catch {
    throw new TypeError('buildPlan patch must be a readable plain object.');
  }

  for (const numKey of ['depth', 'cardinalityBound', 'minAuthority']) {
    if (
      REFLECT_APPLY(HAS_OWN, patchSnapshot, [numKey]) &&
      Object.is(patchSnapshot[numKey], -0)
    ) {
      throw new TypeError(`buildPlan patch.${numKey} cannot be -0.`);
    }
  }
  if (REFLECT_APPLY(HAS_OWN, patchSnapshot, ['bounds'])) {
    const pb = patchSnapshot.bounds;
    if (isPlainRecord(pb)) {
      let pbClone;
      try {
        pbClone = clonePlainOwn(pb);
      } catch {
        throw new TypeError('buildPlan patch.bounds must be readable.');
      }
      for (const bk of OBJ_KEYS(pbClone)) {
        if (Object.is(pbClone[bk], -0)) {
          throw new TypeError(`buildPlan patch.bounds.${bk} cannot be -0.`);
        }
      }
      patchSnapshot.bounds = pbClone;
    }
  }
  if (REFLECT_APPLY(HAS_OWN, patchSnapshot, ['requirements'])) {
    const pr = patchSnapshot.requirements;
    if (isPlainRecord(pr)) {
      const prClone = {};
      for (const frontier of FRONTIERS) {
        let pList;
        try {
          pList = ownProp(pr, frontier);
        } catch {
          throw new TypeError('buildPlan patch.requirements must be readable.');
        }
        if (pList !== undefined) {
          const dense = snapshotDenseArray(pList);
          if (!dense) {
            throw new TypeError(
              'buildPlan patch.requirements entries must be dense arrays.'
            );
          }
          prClone[frontier] = dense;
        }
      }
      patchSnapshot.requirements = { ...clonedRequirements, ...prClone };
    }
  }

  const out = {
    version: 1,
    anchor: supplied('lodging', 'room'),
    frontierMap: clonedFrontierMap,
    depth: 1,
    cardinalityBound: 5,
    coverageMode: 'requirements',
    requirements: clonedRequirements,
    floors: clonedFloors,
    profile: 'minimum-cover',
    asOf: '2026-10-10',
    minAuthority: null,
    bounds: { ...BOUNDS },
    lexical: null,
  };
  for (const key of OBJ_KEYS(patchSnapshot)) {
    OBJ_DEFINE_PROPERTY(out, key, {
      value: patchSnapshot[key],
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return out;
}
