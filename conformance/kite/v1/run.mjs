/**
 * KITE conformance vectors.
 *
 *   node conformance/kite/v1/run.mjs
 *   KITE_V1_ACCEPT=1 node conformance/kite/v1/run.mjs
 */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '../../../packages/core/dist/index.js';
import {
  createKiteSession,
  evaluateKiteSession,
  verifyKiteCertificate,
} from '../../../packages/core/dist/kite/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const expectedPath = path.join(here, 'expected.json');
const UTF8_FATAL = new TextDecoder('utf-8', { fatal: true });
const HAS_OWN = Function.prototype.call.bind(Object.prototype.hasOwnProperty);
const OBJ_TO_STRING = Object.prototype.toString;
const REQUIRED_KITE_CASE_IDS = Object.freeze([
  'undetermined',
  'explicit-refute',
  'warranted',
  'conflict',
  'bound',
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

export function validateKiteExpected(expected) {
  if (!isPlainRecord(expected)) {
    throw new TypeError('kite expected.json must be a plain object');
  }
  rejectOwnProtoKeys(expected);
  if (expected.format !== 'kite-conformance-v1') {
    throw new Error(
      `unexpected kite conformance format: ${String(expected.format)}`
    );
  }
  if (!Array.isArray(expected.cases) || expected.cases.length === 0) {
    throw new Error('kite expected.json must contain a non-empty cases array');
  }
  const seenIds = new Set();
  for (let i = 0; i < expected.cases.length; i += 1) {
    if (!HAS_OWN(expected.cases, i))
      throw new Error(`expected.cases is sparse at index ${i}`);
    const entry = expected.cases[i];
    if (
      !isPlainRecord(entry) ||
      typeof entry.id !== 'string' ||
      entry.id.length === 0
    ) {
      throw new Error(
        `expected.cases[${i}] must be a plain object with a non-empty string id`
      );
    }
    if (seenIds.has(entry.id))
      throw new Error(`duplicate kite case id: ${entry.id}`);
    seenIds.add(entry.id);
  }
  for (const requiredId of REQUIRED_KITE_CASE_IDS) {
    if (!seenIds.has(requiredId))
      throw new Error(`missing required kite case id: ${requiredId}`);
  }
  return expected;
}
const contract = {
  format: 'knolo-kite-contract-1',
  question: 'Can contractor A access production?',
  obligations: [
    { id: 'policy', kind: 'authority', term: 'security policy' },
    { id: 'exception', kind: 'qualification', term: 'contractor exception' },
    { id: 'approval', kind: 'evidence', term: 'contractor approval' },
  ],
};
const rules = {
  format: 'knolo-kite-rules-1',
  proposition: 'contractor access',
  support: ['exception'],
  oppose: ['policy'],
  require: ['approval'],
  conflicts: [{ left: 'exception', right: 'policy' }],
  completeness: [
    { id: 'register', collection: 'approvals', obligationId: 'approval' },
  ],
};
const signed = {
  format: 'knolo-kite-completeness-1',
  declarations: [{ id: 'register', collection: 'approvals', signed: true }],
};
const unsigned = { format: 'knolo-kite-completeness-1', declarations: [] };

function image(chunks) {
  return createKnowledgeImageV5({
    actor: 'kite-conformance',
    sequence: 1,
    objects: chunks.map((chunk) => ({
      kind: 'chunk',
      bytes: Buffer.from(`${chunk.text}\n`),
      meta: { source: chunk.source },
    })),
  });
}

async function runCase(id, chunks, completeness, extra = {}) {
  const packed = image(chunks);
  const session = createKiteSession({
    image: packed.bytes,
    contract,
    rules,
    completeness,
    ...(extra.changes ? { changes: extra.changes } : {}),
    ...(extra.bounds ? { bounds: extra.bounds } : {}),
  });
  const result = await evaluateKiteSession(session, { asOf: '2026-11-10' });
  const again = await evaluateKiteSession(session, { asOf: '2026-11-10' });
  assert.deepEqual(again, result, `${id} was not reproducible`);
  if (result.certificate) {
    const verified = await verifyKiteCertificate({
      image: packed.bytes,
      contract,
      rules,
      completeness,
      ...(extra.changes ? { changes: extra.changes } : {}),
      ...(extra.bounds ? { bounds: extra.bounds } : {}),
      asOf: '2026-11-10',
      certificate: result.certificate,
    });
    assert.equal(verified.ok, true, id);
    const tampered = {
      ...result.certificate,
      verdict:
        result.verdict === 'WARRANTED_IN_SCOPE'
          ? 'REFUTED_IN_SCOPE'
          : 'WARRANTED_IN_SCOPE',
    };
    const rejected = await verifyKiteCertificate({
      image: packed.bytes,
      contract,
      rules,
      completeness,
      ...(extra.changes ? { changes: extra.changes } : {}),
      ...(extra.bounds ? { bounds: extra.bounds } : {}),
      asOf: '2026-11-10',
      certificate: tampered,
    });
    assert.equal(rejected.ok, false, id);
  }
  return {
    id,
    verdict: result.verdict,
    invarianceRoot: result.certificate
      ? result.certificate.invarianceRoot
      : null,
    unmet: result.unmet.map((item) => item.id),
  };
}

const policy = {
  text: 'The security policy forbids contractor access.',
  source: 'policy.md',
};
const exception = {
  text: 'The contractor exception allows restricted access.',
  source: 'exception.md',
};
const approval = {
  text: 'Contractor approval is recorded for A.',
  source: 'approval.md',
};

export async function runKiteConformance({
  accept = process.env.KITE_V1_ACCEPT === '1',
} = {}) {
  const actual = {
    format: 'kite-conformance-v1',
    cases: [
      await runCase('undetermined', [policy, exception], unsigned),
      await runCase('explicit-refute', [policy], unsigned),
      await runCase('warranted', [exception, approval], signed),
      await runCase('conflict', [policy, exception, approval], signed),
      await runCase('bound', [policy], unsigned, {
        changes: {
          format: 'knolo-kite-changes-1',
          changes: [
            { id: 'add-approval', kind: 'amend', obligationId: 'approval' },
            { id: 'drop-policy', kind: 'retract', obligationId: 'policy' },
          ],
        },
        bounds: { maxVariants: 1 },
      }),
    ],
  };

  assert.equal(actual.cases[0].verdict, 'UNDERDETERMINED');
  assert.deepEqual(actual.cases[0].unmet, ['approval']);
  assert.equal(actual.cases[1].verdict, 'REFUTED_IN_SCOPE');
  assert.equal(actual.cases[2].verdict, 'WARRANTED_IN_SCOPE');
  assert.equal(actual.cases[3].verdict, 'CONFLICTED');
  assert.equal(actual.cases[4].verdict, 'BOUND_EXCEEDED');
  assert.equal(actual.cases[4].invarianceRoot, null);
  assert.equal(
    actual.cases.filter((item) => item.verdict === 'WARRANTED_IN_SCOPE').length,
    1
  );

  if (accept) {
    writeFileSync(expectedPath, `${JSON.stringify(actual, null, 2)}\n`);
    return { accepted: true, actual };
  }
  const expected = validateKiteExpected(
    JSON.parse(UTF8_FATAL.decode(readFileSync(expectedPath)))
  );
  assert.deepEqual(actual, expected);
  return { accepted: false, actual };
}

const isDirect =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirect) {
  runKiteConformance()
    .then(({ accepted }) => {
      if (accepted) console.log(`Wrote ${expectedPath}`);
      else console.log('KITE conformance vectors match.');
    })
    .catch((error) => {
      console.error(error?.message ?? error);
      process.exit(1);
    });
}
