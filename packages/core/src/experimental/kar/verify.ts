import { hasBuiltInSlot } from '../../utils/builtin_slots.js';
import { canonicalize } from './canonicalize.js';
import { evaluateKarProjection } from './evaluate.js';
import { createKarSession, evaluateKar, type KarSession } from './session.js';
import {
  KarError,
  type KarEvaluation,
  type KarResult,
  type Status,
} from './types.js';
import { certificateOf } from './validate.js';
import type { KarImageInput } from './v5.js';

export type KarVerification = {
  ok: boolean;
  code: string;
  reason: string;
  status?: Status;
};

const RESULT_FIELDS = [
  'version',
  'status',
  'evidenceIds',
  'choices',
  'frontiers',
  'witnesses',
  'decision',
  'roots',
] as const;
const ROOT_FIELDS = [
  'knowledgeRoot',
  'semanticRoot',
  'queryRoot',
  'planRoot',
  'anchorRoot',
  'frontierRoot',
  'frontierWitnessRoot',
  'evidenceSetRoot',
  'decisionRoot',
  'karRoot',
] as const;

const MAX_SNAPSHOT_DEPTH = 64;
const MAX_SNAPSHOT_ARRAY_LEN = 100_000;
const MAX_SNAPSHOT_NODES = 100_000;

const HAS_OWN = Object.prototype.hasOwnProperty;
const PROP_IS_ENUMERABLE = Object.prototype.propertyIsEnumerable;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const OBJ_KEYS = Object.keys;
const OBJ_DEFINE_PROPERTY = Object.defineProperty;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const SYMBOL_TO_STRING = Symbol.prototype.toString;
const WEAK_SET_ADD = WeakSet.prototype.add;
const WEAK_SET_HAS = WeakSet.prototype.has;

const IS_GENERATOR_OBJECT: ((value: unknown) => boolean) | undefined = (() => {
  try {
    const host = globalThis as {
      process?: {
        getBuiltinModule?: (
          id: string
        ) => { isGeneratorObject?: (value: unknown) => boolean } | undefined;
      };
    };
    const fn =
      host.process?.getBuiltinModule?.('node:util/types')?.isGeneratorObject;
    return typeof fn === 'function' ? fn : undefined;
  } catch {
    return undefined;
  }
})();

const IS_PROXY: ((value: unknown) => boolean) | undefined = (() => {
  try {
    const host = globalThis as {
      process?: {
        getBuiltinModule?: (
          id: string
        ) => { isProxy?: (value: unknown) => boolean } | undefined;
      };
    };
    const fn = host.process?.getBuiltinModule?.('node:util/types')?.isProxy;
    return typeof fn === 'function' ? fn : undefined;
  } catch {
    return undefined;
  }
})();

const DOM_EXCEPTION_GETTER: (() => unknown) | undefined = (() => {
  try {
    if (typeof DOMException !== 'function' || !DOMException.prototype) {
      return undefined;
    }
    const nullSample = Object.setPrototypeOf(new DOMException(''), null);
    const objSample = Object.setPrototypeOf(
      new DOMException(''),
      Object.prototype
    );
    for (const prop of ['name', 'message', 'code'] as const) {
      const getter = Object.getOwnPropertyDescriptor(
        DOMException.prototype,
        prop
      )?.get;
      if (typeof getter !== 'function') continue;
      let throwsOnPlain = false;
      try {
        REFLECT_APPLY(getter, {}, []);
      } catch {
        throwsOnPlain = true;
      }
      if (!throwsOnPlain) continue;
      try {
        REFLECT_APPLY(getter, nullSample, []);
        REFLECT_APPLY(getter, objSample, []);
        return getter;
      } catch {
        // getter cannot detect prototype-stripped DOMException
      }
    }
  } catch {
    // DOMException unavailable
  }
  return undefined;
})();

const DOM_EXCEPTION_BRAND_SYMBOLS: readonly symbol[] = (() => {
  try {
    if (typeof DOMException !== 'function') return [];
    const wellKnown = new Set<symbol>();
    for (const key of Object.getOwnPropertyNames(Symbol)) {
      const sym = (Symbol as unknown as Record<string, unknown>)[key];
      if (typeof sym === 'symbol') wellKnown.add(sym);
    }
    const sample = new DOMException('');
    return Object.getOwnPropertySymbols(sample).filter(
      (sym) => !wellKnown.has(sym)
    );
  } catch {
    return [];
  }
})();

const GENERATOR_RETURN = (() => {
  try {
    return (
      (function* () {})() as unknown as {
        return?: (...args: unknown[]) => unknown;
      }
    ).return;
  } catch {
    return undefined;
  }
})();

type WebProbe = [Function | undefined, unknown[]];

const WEB_PROBES: WebProbe[] = [
  [
    typeof URL === 'function'
      ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
      : undefined,
    [],
  ],
  [
    typeof URLSearchParams === 'function'
      ? URLSearchParams.prototype.has
      : undefined,
    [''],
  ],
  [
    typeof AbortSignal === 'function'
      ? Object.getOwnPropertyDescriptor(AbortSignal.prototype, 'aborted')?.get
      : undefined,
    [],
  ],
  [
    typeof AbortController === 'function'
      ? Object.getOwnPropertyDescriptor(AbortController.prototype, 'signal')
          ?.get
      : undefined,
    [],
  ],
  [
    typeof Blob === 'function'
      ? Object.getOwnPropertyDescriptor(Blob.prototype, 'size')?.get
      : undefined,
    [],
  ],
  [
    typeof TextEncoder === 'function'
      ? Object.getOwnPropertyDescriptor(TextEncoder.prototype, 'encoding')?.get
      : undefined,
    [],
  ],
  [
    typeof TextDecoder === 'function'
      ? Object.getOwnPropertyDescriptor(TextDecoder.prototype, 'encoding')?.get
      : undefined,
    [],
  ],
  [DOM_EXCEPTION_GETTER, []],
  [GENERATOR_RETURN, []],
];
const CLEARED_WEB_SLOTS = new WeakSet<object>();

type ReadFieldResult =
  { ok: true; present: boolean; value: unknown } | { ok: false };

type SnapshotResult = { ok: true; value: unknown } | { ok: false };

function readOwnField(record: object, key: string): ReadFieldResult {
  try {
    if (!REFLECT_APPLY(HAS_OWN, record, [key])) {
      return { ok: true, present: false, value: undefined };
    }
    return {
      ok: true,
      present: true,
      value: (record as Record<string, unknown>)[key],
    };
  } catch {
    return { ok: false };
  }
}

function safeFormatValue(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number') {
    return Object.is(value, -0) ? '-0' : String(value);
  }
  if (
    typeof value === 'boolean' ||
    typeof value === 'bigint' ||
    value === null ||
    value === undefined
  ) {
    return String(value);
  }
  if (typeof value === 'symbol') {
    try {
      return REFLECT_APPLY(SYMBOL_TO_STRING, value, []);
    } catch {
      return '[symbol]';
    }
  }
  try {
    return String(value);
  } catch {
    try {
      return REFLECT_APPLY(OBJ_TO_STRING, value as object, []);
    } catch {
      return '[unprintable]';
    }
  }
}

function probeWebSlots(value: object): boolean {
  for (let i = 0; i < DOM_EXCEPTION_BRAND_SYMBOLS.length; i += 1) {
    try {
      if (REFLECT_APPLY(HAS_OWN, value, [DOM_EXCEPTION_BRAND_SYMBOLS[i]])) {
        return true;
      }
    } catch {
      return true;
    }
  }
  for (let i = 0; i < WEB_PROBES.length; i += 1) {
    const [method, args] = WEB_PROBES[i];
    if (!method) continue;
    try {
      REFLECT_APPLY(method, value, args);
      return true;
    } catch {
      // not this web built-in
    }
  }
  return false;
}

function hasWebBuiltInSlot(value: object): boolean {
  if (WEAK_SET_HAS.call(CLEARED_WEB_SLOTS, value)) return false;
  const limit = Object.getOwnPropertyDescriptor(Error, 'stackTraceLimit');
  let matched = false;
  if (
    limit &&
    !REFLECT_APPLY(HAS_OWN, limit, ['get']) &&
    !REFLECT_APPLY(HAS_OWN, limit, ['set']) &&
    limit.writable === true
  ) {
    const target = Error as { stackTraceLimit?: unknown };
    target.stackTraceLimit = 0;
    try {
      matched = probeWebSlots(value);
    } finally {
      target.stackTraceLimit = limit.value;
    }
  } else {
    matched = probeWebSlots(value);
  }
  if (!matched && IS_PROXY !== undefined && !IS_PROXY(value)) {
    WEAK_SET_ADD.call(CLEARED_WEB_SLOTS, value);
  }
  return matched;
}

function hasBuiltinBrand(value: object): boolean {
  try {
    if (value instanceof Error) return true;
  } catch {
    return true;
  }
  try {
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
    if (IS_GENERATOR_OBJECT && IS_GENERATOR_OBJECT(value)) return true;
    if (hasBuiltInSlot(value)) return true;
    if (hasWebBuiltInSlot(value)) return true;
  } catch {
    return true;
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (hasBuiltinBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function snapshotJsonValue(
  value: unknown,
  seen: Set<object> = new Set(),
  depth = 0,
  budget: { remaining: number } = { remaining: MAX_SNAPSHOT_NODES }
): SnapshotResult {
  if (depth > MAX_SNAPSHOT_DEPTH) return { ok: false };
  budget.remaining -= 1;
  if (budget.remaining < 0) return { ok: false };

  if (
    value === null ||
    value === undefined ||
    typeof value === 'boolean' ||
    typeof value === 'string'
  ) {
    return { ok: true, value };
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || Object.is(value, -0)) {
      return { ok: false };
    }
    return { ok: true, value };
  }
  if (typeof value !== 'object') {
    return { ok: false };
  }

  let isArr: boolean;
  try {
    isArr = ARRAY_IS_ARRAY(value);
  } catch {
    return { ok: false };
  }

  if (isArr) {
    let len: unknown;
    try {
      len = (value as unknown[]).length;
    } catch {
      return { ok: false };
    }
    if (
      typeof len !== 'number' ||
      !Number.isSafeInteger(len) ||
      len < 0 ||
      Object.is(len, -0) ||
      len > MAX_SNAPSHOT_ARRAY_LEN
    ) {
      return { ok: false };
    }
    if (len > 0) {
      let hasFirst: boolean;
      let hasLast: boolean;
      try {
        hasFirst = REFLECT_APPLY(HAS_OWN, value, [0]);
        hasLast = REFLECT_APPLY(HAS_OWN, value, [len - 1]);
      } catch {
        return { ok: false };
      }
      if (!hasFirst || !hasLast) return { ok: false };
    }
    if (seen.has(value)) return { ok: false };
    seen.add(value);
    try {
      const out: unknown[] = [];
      for (let i = 0; i < len; i += 1) {
        let curLen: unknown;
        let hasIdx: boolean;
        let elem: unknown;
        try {
          curLen = (value as unknown[]).length;
          if (!Object.is(curLen, len)) return { ok: false };
          hasIdx = REFLECT_APPLY(HAS_OWN, value, [i]);
          if (!hasIdx) return { ok: false };
          elem = (value as unknown[])[i];
          curLen = (value as unknown[]).length;
          if (!Object.is(curLen, len)) return { ok: false };
        } catch {
          return { ok: false };
        }
        const snappedElem = snapshotJsonValue(elem, seen, depth + 1, budget);
        if (!snappedElem.ok) return { ok: false };
        out.push(snappedElem.value);
      }
      let endLen: unknown;
      try {
        endLen = (value as unknown[]).length;
      } catch {
        return { ok: false };
      }
      if (!Object.is(endLen, len)) return { ok: false };
      return { ok: true, value: out };
    } finally {
      seen.delete(value);
    }
  }

  if (!isPlainRecord(value)) return { ok: false };
  if (seen.has(value)) return { ok: false };
  seen.add(value);
  try {
    let keys: string[];
    try {
      keys = OBJ_KEYS(value);
    } catch {
      return { ok: false };
    }
    const out: Record<string, unknown> = Object.create(null);
    for (let i = 0; i < keys.length; i += 1) {
      const key = keys[i];
      const field = readOwnField(value, key);
      if (!field.ok || !field.present) return { ok: false };
      const snappedChild = snapshotJsonValue(
        field.value,
        seen,
        depth + 1,
        budget
      );
      if (!snappedChild.ok) return { ok: false };
      OBJ_DEFINE_PROPERTY(out, key, {
        value: snappedChild.value,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return { ok: true, value: out };
  } finally {
    seen.delete(value);
  }
}

function unwrapCertificateTarget(
  input: Record<string, unknown>
): { ok: true; value: Record<string, unknown> } | { ok: false } {
  const seen = new Set<object>();
  let cursor: Record<string, unknown> = input;
  for (let depth = 0; depth <= MAX_SNAPSHOT_DEPTH; depth += 1) {
    if (seen.has(cursor)) return { ok: false };
    seen.add(cursor);
    const nested = readOwnField(cursor, 'certificate');
    if (!nested.ok) return { ok: false };
    if (!nested.present || !isPlainRecord(nested.value)) {
      return { ok: true, value: cursor };
    }
    cursor = nested.value;
  }
  return { ok: false };
}

function hasNonEnumerablePlainCertificate(record: object): boolean {
  try {
    if (REFLECT_APPLY(PROP_IS_ENUMERABLE, record, ['certificate'])) {
      return false;
    }
    const nested = readOwnField(record, 'certificate');
    if (!nested.ok) return true;
    return nested.present && isPlainRecord(nested.value);
  } catch {
    return true;
  }
}

function safeCanonicalize(
  value: unknown
): { ok: true; value: string } | { ok: false } {
  try {
    return { ok: true, value: canonicalize(value) };
  } catch {
    return { ok: false };
  }
}

/**
 * Recompute a certificate from image bytes, the sidecar, the proposition, and the plan.
 * Caller indexes are not accepted. A mounted image is remounted from its bytes.
 */
export function verifyKar(input: {
  image: KarImageInput;
  graph: unknown;
  proposition: string;
  plan: unknown;
  result: unknown;
}): KarVerification {
  if (!isPlainRecord(input)) {
    return {
      ok: false,
      code: 'KAR_INPUT_INVALID',
      reason: 'Verification input must be a plain object.',
    };
  }
  const imageField = readOwnField(input, 'image');
  const graphField = readOwnField(input, 'graph');
  const propositionField = readOwnField(input, 'proposition');
  const planField = readOwnField(input, 'plan');
  const resultField = readOwnField(input, 'result');
  if (
    !imageField.ok ||
    !graphField.ok ||
    !propositionField.ok ||
    !planField.ok ||
    !resultField.ok
  ) {
    return {
      ok: false,
      code: 'KAR_INPUT_INVALID',
      reason: 'Verification input fields could not be read.',
    };
  }
  let session: KarSession;
  try {
    session = createKarSession({
      image: imageField.value as KarImageInput,
      graph: graphField.value,
    });
  } catch (error) {
    if (error instanceof KarError) {
      return { ok: false, code: error.code, reason: error.message };
    }
    throw error;
  }
  const actual = evaluateKar(session, {
    proposition: propositionField.value as string,
    plan: planField.value,
  });
  return compareClaim(
    actual,
    resultField.value,
    propositionField.value as string
  );
}

/** Recompute the frozen research certificate. This is the differential verifier. */
export function verifyKarProjection(
  image: unknown,
  graph: unknown,
  proposition: unknown,
  plan: unknown,
  result: unknown
): KarVerification {
  const actual = evaluateKarProjection(image, graph, proposition, plan);
  if (!isPlainRecord(result)) {
    return {
      ok: false,
      code: 'KAR_RESULT_INVALID',
      reason: 'The claimed result is not a KAR certificate.',
      status: actual.status,
    };
  }
  const target = unwrapCertificateTarget(result);
  if (!target.ok) {
    return {
      ok: false,
      code: 'KAR_RESULT_INVALID',
      reason: 'The claimed result is not a KAR certificate.',
      status: actual.status,
    };
  }
  const snapped = snapshotJsonValue(target.value);
  if (!snapped.ok) {
    return {
      ok: false,
      code: 'KAR_RESULT_INVALID',
      reason: 'The claimed result is not a KAR certificate.',
      status: actual.status,
    };
  }
  let claimed: KarResult | null;
  try {
    claimed = certificateOf(snapped.value);
  } catch {
    return {
      ok: false,
      code: 'KAR_RESULT_INVALID',
      reason: 'The claimed result is not a KAR certificate.',
      status: actual.status,
    };
  }
  if (!claimed) {
    return {
      ok: false,
      code: 'KAR_RESULT_INVALID',
      reason: 'The claimed result is not a KAR certificate.',
      status: actual.status,
    };
  }
  const actualCanon = safeCanonicalize(actual);
  const claimedCanon = safeCanonicalize(claimed);
  if (!actualCanon.ok || !claimedCanon.ok) {
    return {
      ok: false,
      code: 'KAR_RESULT_INVALID',
      reason: 'The claimed result could not be canonicalized.',
      status: actual.status,
    };
  }
  if (actualCanon.value !== claimedCanon.value) {
    return {
      ok: false,
      code: 'KAR_RESULT_MISMATCH',
      reason: mismatchReason(actual, claimed),
      status: actual.status,
    };
  }
  return { ok: true, code: 'VERIFIED', reason: '', status: actual.status };
}

function compareClaim(
  actual: KarEvaluation,
  claimedInput: unknown,
  proposition: string
): KarVerification {
  if (!isPlainRecord(claimedInput)) {
    return {
      ok: false,
      code: 'KAR_RESULT_INVALID',
      reason: 'The claimed result is not a KAR certificate.',
      status: actual.status,
    };
  }
  const certField = readOwnField(claimedInput, 'certificate');
  if (!certField.ok) {
    return {
      ok: false,
      code: 'KAR_RESULT_INVALID',
      reason: 'The claimed result envelope could not be read.',
      status: actual.status,
    };
  }
  const isEnvelope = certField.present;
  if (isEnvelope && !isPlainRecord(certField.value)) {
    return {
      ok: false,
      code: 'KAR_RESULT_INVALID',
      reason: 'The claimed result is not a KAR certificate.',
      status: actual.status,
    };
  }
  const claimTarget = isEnvelope
    ? (certField.value as Record<string, unknown>)
    : claimedInput;
  if (isEnvelope && hasNonEnumerablePlainCertificate(claimTarget)) {
    return {
      ok: false,
      code: 'KAR_RESULT_INVALID',
      reason: 'The claimed result is not a KAR certificate.',
      status: actual.status,
    };
  }
  const snappedTarget = snapshotJsonValue(claimTarget);
  if (!snappedTarget.ok) {
    return {
      ok: false,
      code: 'KAR_RESULT_INVALID',
      reason: 'The claimed result is not a KAR certificate.',
      status: actual.status,
    };
  }
  let claimed: KarResult | null;
  try {
    claimed = certificateOf(snappedTarget.value);
  } catch {
    return {
      ok: false,
      code: 'KAR_RESULT_INVALID',
      reason: 'The claimed result is not a KAR certificate.',
      status: actual.status,
    };
  }
  if (!claimed || claimed !== snappedTarget.value) {
    return {
      ok: false,
      code: 'KAR_RESULT_INVALID',
      reason: 'The claimed result is not a KAR certificate.',
      status: actual.status,
    };
  }
  const actualCanon = safeCanonicalize(actual.certificate);
  const claimedCanon = safeCanonicalize(claimed);
  if (!actualCanon.ok || !claimedCanon.ok) {
    return {
      ok: false,
      code: 'KAR_RESULT_INVALID',
      reason: 'The claimed result could not be canonicalized.',
      status: actual.status,
    };
  }
  if (actualCanon.value !== claimedCanon.value) {
    return {
      ok: false,
      code: 'KAR_RESULT_MISMATCH',
      reason: mismatchReason(actual.certificate, claimed),
      status: actual.status,
    };
  }
  if (!isEnvelope) {
    return { ok: true, code: 'VERIFIED', reason: '', status: actual.status };
  }

  const envelope = claimedInput;
  const experimentalField = readOwnField(envelope, 'experimental');
  const propositionField = readOwnField(envelope, 'proposition');
  const planField = readOwnField(envelope, 'plan');
  const imageField = readOwnField(envelope, 'image');
  const selectedEvidenceField = readOwnField(envelope, 'selectedEvidence');
  const codeField = readOwnField(envelope, 'code');
  const statusField = readOwnField(envelope, 'status');
  const frontiersField = readOwnField(envelope, 'frontiers');
  const witnessesField = readOwnField(envelope, 'witnesses');

  if (
    !experimentalField.ok ||
    !propositionField.ok ||
    !planField.ok ||
    !imageField.ok ||
    !selectedEvidenceField.ok ||
    !codeField.ok ||
    !statusField.ok ||
    !frontiersField.ok ||
    !witnessesField.ok
  ) {
    return {
      ok: false,
      code: 'KAR_RESULT_INVALID',
      reason: 'The claimed result envelope could not be read.',
      status: actual.status,
    };
  }

  if (
    experimentalField.present &&
    experimentalField.value !== undefined &&
    experimentalField.value !== true
  ) {
    return {
      ok: false,
      code: 'KAR_RESULT_MISMATCH',
      reason: 'experimental flag mismatch',
      status: actual.status,
    };
  }
  if (
    propositionField.present &&
    propositionField.value !== undefined &&
    propositionField.value !== proposition
  ) {
    return {
      ok: false,
      code: 'KAR_RESULT_MISMATCH',
      reason: 'proposition mismatch',
      status: actual.status,
    };
  }
  const canonicalChecks: Array<
    [ReadFieldResult & { ok: true }, unknown, string]
  > = [
    [planField, actual.plan, 'plan mismatch'],
    [imageField, actual.image, 'image identity mismatch'],
    [
      selectedEvidenceField,
      actual.selectedEvidence,
      'selected evidence mismatch',
    ],
    [frontiersField, actual.frontiers, 'frontier mismatch'],
    [witnessesField, actual.witnesses, 'witness mismatch'],
  ];
  for (const [field, expected, reason] of canonicalChecks) {
    if (!field.present || field.value === undefined) continue;
    const snappedField = snapshotJsonValue(field.value);
    if (!snappedField.ok) {
      return {
        ok: false,
        code: 'KAR_RESULT_INVALID',
        reason,
        status: actual.status,
      };
    }
    const fieldCanon = safeCanonicalize(snappedField.value);
    if (!fieldCanon.ok) {
      return {
        ok: false,
        code: 'KAR_RESULT_INVALID',
        reason,
        status: actual.status,
      };
    }
    const expectedCanon = safeCanonicalize(expected);
    if (!expectedCanon.ok || fieldCanon.value !== expectedCanon.value) {
      return {
        ok: false,
        code: 'KAR_RESULT_MISMATCH',
        reason,
        status: actual.status,
      };
    }
  }
  if (
    codeField.present &&
    codeField.value !== undefined &&
    codeField.value !== actual.code
  ) {
    return {
      ok: false,
      code: 'KAR_RESULT_MISMATCH',
      reason: 'status code mismatch',
      status: actual.status,
    };
  }
  if (
    statusField.present &&
    statusField.value !== undefined &&
    statusField.value !== actual.status
  ) {
    return {
      ok: false,
      code: 'KAR_RESULT_MISMATCH',
      reason: 'status mismatch',
      status: actual.status,
    };
  }
  return { ok: true, code: 'VERIFIED', reason: '', status: actual.status };
}

function mismatchReason(actual: KarResult, claimed: KarResult): string {
  for (const field of RESULT_FIELDS) {
    const claimedFieldRead = readOwnField(claimed, field);
    if (!claimedFieldRead.ok) {
      return `field mismatch ${field}`;
    }
    const actualField = safeCanonicalize(actual[field]);
    const claimedField = safeCanonicalize(claimedFieldRead.value);
    if (
      actualField.ok &&
      claimedField.ok &&
      actualField.value === claimedField.value
    ) {
      continue;
    }
    if (field === 'roots' && isPlainRecord(claimedFieldRead.value)) {
      for (const root of ROOT_FIELDS) {
        const claimedRoot = readOwnField(claimedFieldRead.value, root);
        if (!claimedRoot.ok || actual.roots[root] !== claimedRoot.value) {
          return `root mismatch ${root}`;
        }
      }
    }
    if (field === 'status') {
      return `status ${actual.status} did not match ${safeFormatValue(claimedFieldRead.value)}`;
    }
    return `field mismatch ${field}`;
  }
  return 'certificate mismatch';
}
