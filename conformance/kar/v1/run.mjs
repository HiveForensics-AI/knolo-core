/**
 * Public KAR v1 conformance vectors.
 *
 * These cases are small, hand-authored, and redistributable. They exercise the
 * production TypeScript entry `@knolo/core/kar` on V5 Knowledge Images.
 * They are not the research oracle. The oracle remains `research/kar-1`.
 *
 *   node conformance/kar/v1/run.mjs
 *
 * Native Rust executes these V5 vectors from the emitted fixtures:
 *   npm run test:rust
 * The research oracle does not execute these vectors:
 *   cargo test --manifest-path research/kar-1/rust/Cargo.toml --offline
 */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '@knolo/core';
import {
  createKarDossier,
  createKarSession,
  evaluateKar,
  renderKarDossier,
  verifyKar,
  verifyKarDossier,
} from '@knolo/core/kar';
import {
  cegNodeId,
  compileCegSource,
  parseCegSource,
} from '@knolo/core/kar/authoring';

const here = path.dirname(fileURLToPath(import.meta.url));
const encoder = new TextEncoder();
const UTF8_FATAL = new TextDecoder('utf-8', { fatal: true });
const HAS_OWN = Function.prototype.call.bind(Object.prototype.hasOwnProperty);
const OBJ_TO_STRING = Object.prototype.toString;
const REQUIRED_KAR_VECTOR_IDS = Object.freeze([
  'support',
  'opposition',
  'qualification',
  'temporal',
  'authority',
  'supplied-anchor',
  'abstention',
  'search-bound',
  'closure-bound',
  'anchor-rejected',
  'tamper-rejection',
  'dossier-language-tamper',
]);

const __KNOLO_ARRAY_IS_ARRAY = Array.isArray;
const __KNOLO_OBJ_GET_PROTO = Object.getPrototypeOf;
const __KNOLO_OBJ_TO_STRING = Object.prototype.toString;
const __KNOLO_HAS_OWN = Object.prototype.hasOwnProperty;
const __KNOLO_DATE_VALUE_OF = Date.prototype.valueOf;
const __KNOLO_MAP_SIZE_GET = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;
const __KNOLO_SET_SIZE_GET = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)?.get;
const __KNOLO_REGEXP_SOURCE_GET = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const __KNOLO_AB_LEN_GET = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const __KNOLO_DV_LEN_GET = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const __KNOLO_TA_TAG_GET = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const __KNOLO_SAB_LEN_GET =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const __KNOLO_PROMISE_THEN = Promise.prototype.then;
const __KNOLO_WEAK_MAP_HAS = WeakMap.prototype.has;
const __KNOLO_WEAK_SET_HAS = WeakSet.prototype.has;
const __KNOLO_WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const __KNOLO_FINAL_REG_UNREG =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const __KNOLO_BOOL_VAL = Boolean.prototype.valueOf;
const __KNOLO_NUM_VAL = Number.prototype.valueOf;
const __KNOLO_STR_VAL = String.prototype.valueOf;
const __KNOLO_BIGINT_VAL = BigInt.prototype.valueOf;
const __KNOLO_SYM_VAL = Symbol.prototype.valueOf;
const __KNOLO_ERR_IS_ERR =
  typeof Error.isError === 'function' ? Error.isError : undefined;
const __KNOLO_NOOP = () => {};

function __knoloHasExoticBrand(value) {
  if (__KNOLO_ERR_IS_ERR !== undefined) {
    try {
      if (__KNOLO_ERR_IS_ERR(value)) return true;
    } catch {
      return true;
    }
  }
  try {
    if (value instanceof Error) return true;
  } catch {
    return true;
  }
  try {
    __KNOLO_DATE_VALUE_OF.call(value);
    return true;
  } catch {}
  if (__KNOLO_REGEXP_SOURCE_GET !== undefined) {
    try {
      __KNOLO_REGEXP_SOURCE_GET.call(value);
      return true;
    } catch {}
  }
  if (__KNOLO_MAP_SIZE_GET !== undefined) {
    try {
      __KNOLO_MAP_SIZE_GET.call(value);
      return true;
    } catch {}
  }
  if (__KNOLO_SET_SIZE_GET !== undefined) {
    try {
      __KNOLO_SET_SIZE_GET.call(value);
      return true;
    } catch {}
  }
  if (__KNOLO_AB_LEN_GET !== undefined) {
    try {
      __KNOLO_AB_LEN_GET.call(value);
      return true;
    } catch {}
  }
  if (__KNOLO_SAB_LEN_GET !== undefined) {
    try {
      __KNOLO_SAB_LEN_GET.call(value);
      return true;
    } catch {}
  }
  if (__KNOLO_DV_LEN_GET !== undefined) {
    try {
      __KNOLO_DV_LEN_GET.call(value);
      return true;
    } catch {}
  }
  if (__KNOLO_TA_TAG_GET !== undefined) {
    try {
      if (__KNOLO_TA_TAG_GET.call(value) !== undefined) return true;
    } catch {}
  }
  try {
    __KNOLO_PROMISE_THEN.call(value, __KNOLO_NOOP, __KNOLO_NOOP);
    return true;
  } catch {}
  try {
    __KNOLO_WEAK_MAP_HAS.call(value, value);
    return true;
  } catch {}
  try {
    __KNOLO_WEAK_SET_HAS.call(value, value);
    return true;
  } catch {}
  if (__KNOLO_WEAK_REF_DEREF !== undefined) {
    try {
      __KNOLO_WEAK_REF_DEREF.call(value);
      return true;
    } catch {}
  }
  if (__KNOLO_FINAL_REG_UNREG !== undefined) {
    try {
      __KNOLO_FINAL_REG_UNREG.call(value, value);
      return true;
    } catch {}
  }
  try {
    __KNOLO_BOOL_VAL.call(value);
    return true;
  } catch {}
  try {
    __KNOLO_NUM_VAL.call(value);
    return true;
  } catch {}
  try {
    __KNOLO_STR_VAL.call(value);
    return true;
  } catch {}
  try {
    __KNOLO_BIGINT_VAL.call(value);
    return true;
  } catch {}
  try {
    __KNOLO_SYM_VAL.call(value);
    return true;
  } catch {}
  try {
    if (__KNOLO_HAS_OWN.call(value, Symbol.toStringTag)) return true;
    if (__KNOLO_OBJ_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  return false;
}

function isPlainRecord(value) {
  if (value === null || typeof value !== 'object') return false;
  let proto;
  try {
    if (__KNOLO_ARRAY_IS_ARRAY(value)) return false;
    proto = __KNOLO_OBJ_GET_PROTO(value);
  } catch {
    return false;
  }
  if (proto !== Object.prototype && proto !== null) return false;
  return !__knoloHasExoticBrand(value);
}

function rejectOwnProtoKeys(value, seen = new Set()) {
  if (typeof value !== 'object' || value === null) return;
  if (seen.has(value)) throw new Error('circular reference in expected JSON');
  seen.add(value);
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      if (!HAS_OWN(value, i)) throw new Error(`sparse array at index ${i}`);
      rejectOwnProtoKeys(value[i], seen);
    }
  } else {
    if (HAS_OWN(value, '__proto__'))
      throw new Error('expected JSON must not contain own __proto__ key');
    for (const key of Object.keys(value)) {
      rejectOwnProtoKeys(value[key], seen);
    }
  }
  seen.delete(value);
}

function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const keys = Object.keys(value)
      .filter((k) => value[k] !== undefined)
      .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

export function validateKarExpected(expected) {
  if (!isPlainRecord(expected)) {
    throw new TypeError('kar expected.json must be a plain object');
  }
  rejectOwnProtoKeys(expected);
  if (expected.format !== 'kar-conformance-v1') {
    throw new Error(
      `unexpected kar conformance format: ${String(expected.format)}`
    );
  }
  if (!Array.isArray(expected.vectors) || expected.vectors.length === 0) {
    throw new Error('kar expected.json must contain a non-empty vectors array');
  }
  const seenIds = new Set();
  for (let i = 0; i < expected.vectors.length; i += 1) {
    if (!HAS_OWN(expected.vectors, i))
      throw new Error(`expected.vectors is sparse at index ${i}`);
    const entry = expected.vectors[i];
    if (
      !isPlainRecord(entry) ||
      typeof entry.id !== 'string' ||
      entry.id.length === 0
    ) {
      throw new Error(
        `expected.vectors[${i}] must be a plain object with a non-empty string id`
      );
    }
    if (seenIds.has(entry.id))
      throw new Error(`duplicate kar vector id: ${entry.id}`);
    seenIds.add(entry.id);
  }
  for (const requiredId of REQUIRED_KAR_VECTOR_IDS) {
    if (!seenIds.has(requiredId))
      throw new Error(`missing required kar vector id: ${requiredId}`);
  }
  return expected;
}

export function assertKarVectors(vectors) {
  if (
    !Array.isArray(vectors) ||
    vectors.length !== REQUIRED_KAR_VECTOR_IDS.length
  ) {
    throw new Error(`expected ${REQUIRED_KAR_VECTOR_IDS.length} kar vectors`);
  }
  const byId = new Map();
  for (const v of vectors) {
    if (!isPlainRecord(v) || typeof v.id !== 'string')
      throw new Error('invalid kar vector entry');
    if (byId.has(v.id)) throw new Error(`duplicate kar vector id: ${v.id}`);
    byId.set(v.id, v);
  }
  for (const id of REQUIRED_KAR_VECTOR_IDS) {
    if (!byId.has(id)) throw new Error(`missing required kar vector: ${id}`);
  }
  for (const tamperId of ['tamper-rejection', 'dossier-language-tamper']) {
    const entry = byId.get(tamperId);
    if (
      entry.verifyOk !== false ||
      typeof entry.verifyCode !== 'string' ||
      entry.verifyCode.length === 0
    ) {
      throw new Error(`${tamperId} did not fail closed with an error code`);
    }
  }
}
const bounds = {
  maxAnchorNodes: 8,
  maxClosureNodes: 32,
  maxClosureEdges: 32,
  maxFrontierEvidence: 8,
  maxRequirementsPerFrontier: 4,
  maxEvidenceBindings: 8,
  maxCoverVisits: 1000,
};

function plan(anchor, frontierMap, requirements, floors, patch = {}) {
  return {
    version: 1,
    anchor: {
      mode: 'supplied',
      witness: [{ nodeId: anchor, queryTerm: 'evidence' }],
    },
    frontierMap,
    depth: 2,
    cardinalityBound: 8,
    coverageMode: 'requirements',
    requirements: {
      F_S: [],
      F_O: [],
      F_Q: [],
      F_T: [],
      F_A: [],
      ...requirements,
    },
    floors: { F_S: '0', F_O: '0', F_Q: '0', F_T: '0', F_A: '0', ...floors },
    profile: 'minimum-cover',
    asOf: '2026-06-01',
    minAuthority: null,
    bounds: { ...bounds },
    lexical: null,
    ...patch,
  };
}

function build(actor, documents, sourceText) {
  const image = createKnowledgeImageV5({
    actor,
    sequence: 1,
    objects: documents.map((document) => ({
      kind: 'chunk',
      bytes: encoder.encode(document.text),
      meta: { source: document.source },
    })),
  });
  const parsed = parseCegSource(sourceText);
  if (!parsed.ok)
    throw new Error(`${actor} source ${JSON.stringify(parsed.diagnostics)}`);
  const compiled = compileCegSource({
    source: parsed.source,
    image: image.bytes,
  });
  if (!compiled.ok)
    throw new Error(`${actor} compile ${JSON.stringify(compiled.diagnostics)}`);
  return { image: image.bytes, graph: compiled.sidecar };
}

function evaluate(actor, documents, sourceText, casePlan, proposition) {
  const built = build(actor, documents, sourceText);
  const session = createKarSession({ image: built.image, graph: built.graph });
  const first = evaluateKar(session, { proposition, plan: casePlan });
  const second = evaluateKar(session, { proposition, plan: casePlan });
  if (
    JSON.stringify(first.certificate) !== JSON.stringify(second.certificate)
  ) {
    throw new Error(`${actor} certificate was not reproducible`);
  }
  const verdict = verifyKar({
    image: built.image,
    graph: built.graph,
    proposition,
    plan: casePlan,
    result: first,
  });
  return { built, result: first, verdict };
}

const supportSource = `format: ceg-source-1
concepts:
  customer:
    label: Customer
  cancellation:
    label: Cancellation
evidence:
  policy:
    source: policy.txt
relations:
  - from: customer
    type: permits
    to: cancellation
bindings:
  - concept: cancellation
    evidence: policy
    requirements:
      - cancel-allowed
requirements:
  - cancel-allowed
`;

const oppositionSource = `format: ceg-source-1
concepts:
  customer:
    label: Customer
  cancellation:
    label: Cancellation
evidence:
  contract:
    source: contract.txt
relations:
  - from: customer
    type: prohibits
    to: cancellation
bindings:
  - concept: cancellation
    evidence: contract
    requirements:
      - cancel-barred
requirements:
  - cancel-barred
`;

const qualificationSource = `format: ceg-source-1
concepts:
  office:
    label: Office
  record:
    label: Record
evidence:
  exception:
    source: exception.txt
relations:
  - from: office
    type: excepts
    to: record
bindings:
  - concept: record
    evidence: exception
    requirements:
      - litigation-hold
requirements:
  - litigation-hold
`;

const temporalSource = `format: ceg-source-1
concepts:
  office:
    label: Office
  window:
    label: Window
evidence:
  notice:
    source: notice.txt
relations:
  - from: office
    type: during
    to: window
bindings:
  - concept: window
    evidence: notice
    requirements:
      - in-force
    validFrom: 2026-01-01
requirements:
  - in-force
`;

const authoritySource = `format: ceg-source-1
concepts:
  office:
    label: Office
  ruling:
    label: Ruling
evidence:
  order:
    source: order.txt
relations:
  - from: office
    type: cites
    to: ruling
bindings:
  - concept: ruling
    evidence: order
    requirements:
      - cited-order
    authority: 90
requirements:
  - cited-order
`;

const supportDocs = [
  {
    source: 'policy.txt',
    text: 'The customer may cancel. This sentence is evidence for the plan.',
  },
];
const oppositionDocs = [
  {
    source: 'contract.txt',
    text: 'The customer may not cancel. This sentence is evidence for the plan.',
  },
];
const qualificationDocs = [
  {
    source: 'exception.txt',
    text: 'A litigation hold excepts destruction. This sentence is evidence for the plan.',
  },
];
const temporalDocs = [
  {
    source: 'notice.txt',
    text: 'The notice applies from 2026-01-01. This sentence is evidence for the plan.',
  },
];
const authorityDocs = [
  {
    source: 'order.txt',
    text: 'The signed order is authority 90. This sentence is evidence for the plan.',
  },
];

const cases = [
  {
    id: 'support',
    run: () =>
      evaluate(
        'kar-v1-support',
        supportDocs,
        supportSource,
        plan(
          cegNodeId('customer'),
          { permits: 'F_S' },
          { F_S: ['cancel-allowed'] },
          { F_S: '1' }
        ),
        'What evidence supports cancellation?'
      ),
  },
  {
    id: 'opposition',
    run: () =>
      evaluate(
        'kar-v1-opposition',
        oppositionDocs,
        oppositionSource,
        plan(
          cegNodeId('customer'),
          { prohibits: 'F_O' },
          { F_O: ['cancel-barred'] },
          { F_O: '1' }
        ),
        'What evidence opposes cancellation?'
      ),
  },
  {
    id: 'qualification',
    run: () =>
      evaluate(
        'kar-v1-qualification',
        qualificationDocs,
        qualificationSource,
        plan(
          cegNodeId('office'),
          { excepts: 'F_Q' },
          { F_Q: ['litigation-hold'] },
          { F_Q: '1' }
        ),
        'What evidence qualifies retention?'
      ),
  },
  {
    id: 'temporal',
    run: () =>
      evaluate(
        'kar-v1-temporal',
        temporalDocs,
        temporalSource,
        plan(
          cegNodeId('office'),
          { during: 'F_T' },
          { F_T: ['in-force'] },
          { F_T: '1' }
        ),
        'What evidence is in force?'
      ),
  },
  {
    id: 'authority',
    run: () =>
      evaluate(
        'kar-v1-authority',
        authorityDocs,
        authoritySource,
        plan(
          cegNodeId('office'),
          { cites: 'F_A' },
          { F_A: ['cited-order'] },
          { F_A: '1' },
          { minAuthority: 50 }
        ),
        'What authority is cited?'
      ),
  },
  {
    id: 'supplied-anchor',
    run: () =>
      evaluate(
        'kar-v1-supplied-anchor',
        supportDocs,
        supportSource,
        plan(
          cegNodeId('customer'),
          { permits: 'F_S' },
          { F_S: ['cancel-allowed'] },
          { F_S: '1' }
        ),
        'Which supplied anchor admits the evidence?'
      ),
  },
  {
    id: 'abstention',
    run: () =>
      evaluate(
        'kar-v1-abstention',
        supportDocs,
        supportSource,
        plan(
          cegNodeId('customer'),
          { permits: 'F_S' },
          { F_S: ['missing-permit'] },
          { F_S: '1' }
        ),
        'What evidence shows the missing permit?'
      ),
  },
  {
    id: 'search-bound',
    run: () => {
      const casePlan = plan(
        cegNodeId('customer'),
        { permits: 'F_S' },
        { F_S: ['cancel-allowed'] },
        { F_S: '1' }
      );
      casePlan.bounds = { ...casePlan.bounds, maxCoverVisits: 0 };
      return evaluate(
        'kar-v1-search-bound',
        supportDocs,
        supportSource,
        casePlan,
        'What evidence supports cancellation?'
      );
    },
  },
  {
    id: 'closure-bound',
    run: () => {
      const casePlan = plan(
        cegNodeId('customer'),
        { permits: 'F_S' },
        { F_S: ['cancel-allowed'] },
        { F_S: '1' }
      );
      casePlan.bounds = { ...casePlan.bounds, maxClosureNodes: 0 };
      return evaluate(
        'kar-v1-closure-bound',
        supportDocs,
        supportSource,
        casePlan,
        'What evidence supports cancellation?'
      );
    },
  },
  {
    id: 'anchor-rejected',
    run: () =>
      evaluate(
        'kar-v1-anchor-rejected',
        supportDocs,
        supportSource,
        plan(
          `sha256-${'ab'.repeat(32)}`,
          { permits: 'F_S' },
          { F_S: ['cancel-allowed'] },
          { F_S: '1' }
        ),
        'What evidence supports cancellation?'
      ),
  },
];

const frontierFor = {
  support: 'F_S',
  opposition: 'F_O',
  qualification: 'F_Q',
  temporal: 'F_T',
  authority: 'F_A',
  'supplied-anchor': 'F_S',
};

export function runKarConformance({
  accept = process.env.KAR_V1_ACCEPT === '1',
} = {}) {
  const actual = [];
  for (const item of cases) {
    const ran = item.run();
    if (!ran.verdict.ok)
      throw new Error(
        `${item.id} verify ${ran.verdict.code} ${ran.verdict.reason}`
      );
    const frontier = frontierFor[item.id];
    actual.push({
      id: item.id,
      status: ran.result.status,
      code: ran.result.code,
      verified: true,
      frontier,
      frontierCount: frontier ? ran.result.frontiers[frontier].length : 0,
      selected: ran.result.selectedEvidence.length,
      karRoot: ran.result.certificate.roots.karRoot,
      knowledgeRoot: ran.result.certificate.roots.knowledgeRoot,
      semanticRoot: ran.result.certificate.roots.semanticRoot,
      anchorMode: ran.result.plan.anchor.mode,
    });
  }

  const tamperBase = cases[0].run();
  const tampered = JSON.parse(JSON.stringify(tamperBase.result));
  tampered.certificate.roots.karRoot = `${tampered.certificate.roots.karRoot.slice(0, -1)}${tampered.certificate.roots.karRoot.endsWith('0') ? '1' : '0'}`;
  const tamperVerdict = verifyKar({
    image: tamperBase.built.image,
    graph: tamperBase.built.graph,
    proposition: 'What evidence supports cancellation?',
    plan: tamperBase.result.plan,
    result: tampered,
  });
  actual.push({
    id: 'tamper-rejection',
    status: tamperBase.result.status,
    verifyOk: tamperVerdict.ok,
    verifyCode: tamperVerdict.ok ? null : tamperVerdict.code,
    karRoot: tamperBase.result.certificate.roots.karRoot,
  });

  const dossier = createKarDossier({
    image: tamperBase.built.image,
    graph: tamperBase.built.graph,
    plan: tamperBase.result.plan,
    proposition: 'What evidence supports cancellation?',
  });
  const dossierAgain = createKarDossier({
    image: tamperBase.built.image,
    graph: tamperBase.built.graph,
    plan: tamperBase.result.plan,
    proposition: 'What evidence supports cancellation?',
  });
  if (
    JSON.stringify(dossier.manifest) !== JSON.stringify(dossierAgain.manifest)
  ) {
    throw new Error('dossier manifest was not reproducible');
  }
  if (renderKarDossier(dossier) !== renderKarDossier(dossierAgain)) {
    throw new Error('dossier rendering was not reproducible');
  }
  const dossierVerdict = verifyKarDossier({
    image: tamperBase.built.image,
    graph: tamperBase.built.graph,
    plan: tamperBase.result.plan,
    proposition: dossier.proposition,
    manifest: dossier.manifest,
    certificate: dossier.certificate,
    evaluation: dossier.evaluation,
    evidenceMarkdown: renderKarDossier(dossier),
  });
  if (!dossierVerdict.ok) throw new Error(`dossier ${dossierVerdict.code}`);
  const tamperedMarkdown = renderKarDossier(dossier).replace(
    'Evidence requirements satisfied',
    'Claim proven'
  );
  const markdownVerdict = verifyKarDossier({
    image: tamperBase.built.image,
    graph: tamperBase.built.graph,
    plan: tamperBase.result.plan,
    proposition: dossier.proposition,
    manifest: dossier.manifest,
    certificate: dossier.certificate,
    evaluation: dossier.evaluation,
    evidenceMarkdown: tamperedMarkdown,
  });
  actual.push({
    id: 'dossier-language-tamper',
    statusStatement: dossier.statusStatement,
    verifyOk: markdownVerdict.ok,
    verifyCode: markdownVerdict.ok ? null : markdownVerdict.code,
  });

  assertKarVectors(actual);

  const expectedPath = path.join(here, 'expected.json');
  const payload = { format: 'kar-conformance-v1', vectors: actual };
  if (accept) {
    writeFileSync(expectedPath, `${JSON.stringify(payload, null, 2)}\n`);
    return { accepted: true, payload };
  }

  const expected = validateKarExpected(
    JSON.parse(UTF8_FATAL.decode(readFileSync(expectedPath)))
  );
  const failures = [];
  if (expected.vectors.length !== payload.vectors.length) {
    failures.push(
      `expected ${expected.vectors.length} vectors, got ${payload.vectors.length}`
    );
  } else {
    for (let index = 0; index < payload.vectors.length; index += 1) {
      const left = canonicalJson(expected.vectors[index]);
      const right = canonicalJson(payload.vectors[index]);
      if (left !== right)
        failures.push(
          `${payload.vectors[index].id}\n expected ${left}\n actual   ${right}`
        );
    }
  }
  if (failures.length > 0) {
    throw new Error(failures.join('\n'));
  }
  return { accepted: false, payload };
}

const isDirect =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirect) {
  try {
    const { accepted, payload } = runKarConformance();
    if (accepted) {
      console.log(`accepted ${payload.vectors.length} vectors`);
    } else {
      console.log(
        `KAR conformance v1: ${payload.vectors.length} vectors matched`
      );
      for (const vector of payload.vectors) {
        if (vector.verifyCode) console.log(`${vector.id} ${vector.verifyCode}`);
        else console.log(`${vector.id} ${vector.status}`);
      }
    }
  } catch (error) {
    console.error(error?.message ?? error);
    process.exit(1);
  }
}
