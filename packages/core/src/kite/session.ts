import {
  collapseKiteQuestion,
  parseKiteContract,
  resolveKiteBounds,
} from './contract.js';
import { certificateFromResult } from './certificate.js';
import { dependenciesFromDerivation } from './dependencies.js';
import { deriveKiteWorld } from './derivation.js';
import { discoverObligation, mountKiteImage } from './discover.js';
import { KiteError } from './errors.js';
import {
  parseAsOf,
  parseKiteChanges,
  parseKiteCompleteness,
  parseKiteRules,
  parseSemanticRoot,
} from './rules.js';
import {
  KITE_RESULT_FORMAT,
  KITE_WORLD_FORMAT,
  type KiteBounds,
  type KiteChangeSet,
  type KiteCompleteness,
  type KiteContract,
  type KiteRetrieval,
  type KiteRules,
  type KiteSessionResult,
  type KiteWorld,
} from './types.js';

export type KiteSession = {
  image: Uint8Array;
  contract: KiteContract;
  rules: KiteRules;
  completeness: KiteCompleteness;
  changes: KiteChangeSet;
  bounds: KiteBounds;
  semanticRoot: string | null;
};

const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const TYPED_ARRAY_BUFFER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const TYPED_ARRAY_BYTE_OFFSET = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get;
const TYPED_ARRAY_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;


const NOOP = (): void => {};
const OBJECT_TO_STRING = Object.prototype.toString;
const DATE_VALUE_OF = Date.prototype.valueOf;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const REGEXP_EXEC = RegExp.prototype.exec;
const PROMISE_THEN = Promise.prototype.then;
const ARRAY_BUFFER_BYTE_LENGTH_PROBE = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH_PROBE = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const TYPED_ARRAY_TAG_PROBE = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const ERROR_IS_ERROR = (
  Error as unknown as { isError?: (value: unknown) => boolean }
).isError;

function hasExoticBrand(value: object): boolean {
  if (Object.prototype.hasOwnProperty.call(value, Symbol.toStringTag)) return true;
  if (typeof ERROR_IS_ERROR === 'function') {
    if (ERROR_IS_ERROR(value)) return true;
  } else {
    try {
      if (OBJECT_TO_STRING.call(value) === '[object Error]') return true;
    } catch {
      return true;
    }
  }
  try {
    if (OBJECT_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  if (TYPED_ARRAY_TAG_PROBE) {
    try {
      if (TYPED_ARRAY_TAG_PROBE.call(value) !== undefined) return true;
    } catch {
      // Non-TypedArray throws or returns undefined.
    }
  }
  try { DATE_VALUE_OF.call(value); return true; } catch { /* not Date */ }
  try { MAP_HAS.call(value, undefined); return true; } catch { /* not Map */ }
  try { SET_HAS.call(value, undefined); return true; } catch { /* not Set */ }
  try { WEAK_MAP_HAS.call(value, value); return true; } catch { /* not WeakMap */ }
  try { WEAK_SET_HAS.call(value, value); return true; } catch { /* not WeakSet */ }
  try { REGEXP_EXEC.call(value, ''); return true; } catch { /* not RegExp */ }
  try { PROMISE_THEN.call(value, NOOP, NOOP); return true; } catch { /* not Promise */ }
  if (ARRAY_BUFFER_BYTE_LENGTH_PROBE) {
    try { ARRAY_BUFFER_BYTE_LENGTH_PROBE.call(value); return true; } catch { /* not ArrayBuffer */ }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE) {
    try { SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE.call(value); return true; } catch { /* not SharedArrayBuffer */ }
  }
  if (DATA_VIEW_BYTE_LENGTH_PROBE) {
    try { DATA_VIEW_BYTE_LENGTH_PROBE.call(value); return true; } catch { /* not DataView */ }
  }
  try { BOOLEAN_VALUE_OF.call(value); return true; } catch { /* not Boolean */ }
  try { NUMBER_VALUE_OF.call(value); return true; } catch { /* not Number */ }
  try { STRING_VALUE_OF.call(value); return true; } catch { /* not String */ }
  try { SYMBOL_VALUE_OF.call(value); return true; } catch { /* not Symbol */ }
  if (BIGINT_VALUE_OF) {
    try { BIGINT_VALUE_OF.call(value); return true; } catch { /* not BigInt */ }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
}

function ownField(record: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(record, key)
    ? record[key]
    : undefined;
}

function snapshotRules(rules: KiteRules): KiteRules {
  return {
    format: rules.format,
    proposition: rules.proposition,
    support: [...rules.support],
    oppose: [...rules.oppose],
    require: [...rules.require],
    conflicts: rules.conflicts.map((pair) => ({
      left: pair.left,
      right: pair.right,
    })),
    completeness: rules.completeness.map((rule) => ({ ...rule })),
  };
}

function snapshotSession(session: KiteSession): KiteSession {
  if (!isPlainRecord(session)) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'KITE session must be a plain object.',
      'session'
    );
  }
  const image = copyImage(ownField(session, 'image'));
  const contract = session.contract;
  const rules = session.rules;
  const completeness = session.completeness;
  const changes = session.changes;
  const bounds = session.bounds;
  return {
    image,
    contract: {
      format: contract.format,
      question: contract.question,
      obligations: contract.obligations.map((entry) => ({ ...entry })),
    },
    rules: snapshotRules(rules),
    completeness: {
      format: completeness.format,
      declarations: completeness.declarations.map((entry) => ({ ...entry })),
    },
    changes: {
      format: changes.format,
      changes: changes.changes.map((entry) => ({ ...entry })),
    },
    bounds: { ...bounds },
    semanticRoot: session.semanticRoot,
  };
}

export function createKiteSession(input: {
  image: Uint8Array | ArrayBuffer;
  graph?: unknown;
  contract: unknown;
  rules: unknown;
  completeness?: unknown;
  changes?: unknown;
  bounds?: unknown;
}): KiteSession {
  if (!isPlainRecord(input)) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'Session input must be an object.',
      'input'
    );
  }
  const rawImage = ownField(input, 'image');
  const rawGraph = ownField(input, 'graph');
  const contract = parseKiteContract(ownField(input, 'contract'));
  const rules = parseKiteRules(ownField(input, 'rules'), contract);
  const completeness = parseKiteCompleteness(
    ownField(input, 'completeness'),
    rules
  );
  const changes = parseKiteChanges(ownField(input, 'changes'), contract);
  const bounds = resolveKiteBounds(ownField(input, 'bounds'));
  const image = copyImage(rawImage);
  mountKiteImage(image);
  return {
    image,
    contract,
    rules,
    completeness,
    changes,
    bounds,
    semanticRoot: parseSemanticRoot(rawGraph),
  };
}

export async function evaluateKiteSession(
  session: KiteSession,
  options: { question?: string; asOf?: string | null } = {}
): Promise<KiteSessionResult> {
  if (!isPlainRecord(options)) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'Session evaluation options must be an object.',
      'options'
    );
  }
  // Compare in the contract's own whitespace form, so the question text from
  // the contract file is accepted even when parseKiteContract collapsed it.
  // Read once, so a getter cannot pass the type check with one value and be
  // collapsed from another.
  const snapped = snapshotSession(session);
  const rawQuestion = ownField(options, 'question');
  const question =
    typeof rawQuestion === 'string'
      ? collapseKiteQuestion(rawQuestion)
      : (rawQuestion ?? snapped.contract.question);
  if (question !== snapped.contract.question) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'Question does not match the contract.',
      'question'
    );
  }
  const asOf = parseAsOf(ownField(options, 'asOf'));
  const mounted = mountKiteImage(snapped.image);
  const objectCount = mounted.v5?.objects.length ?? mounted.byId.size;
  if (objectCount > snapped.bounds.maxGraphNodes) {
    throw new KiteError(
      'BOUND_EXCEEDED',
      'Image object count exceeds maxGraphNodes.',
      'bounds.maxGraphNodes'
    );
  }
  if (snapped.contract.obligations.length > snapped.bounds.maxRetrievals) {
    throw new KiteError(
      'BOUND_EXCEEDED',
      'Obligation count exceeds the retrieval bound.',
      'bounds.maxRetrievals'
    );
  }
  const met = [];
  const unmet = [];
  const retrievals: KiteRetrieval[] = [];
  const obligations = [];
  for (const obligation of snapped.contract.obligations) {
    const found = await discoverObligation(mounted, obligation);
    const row = {
      id: obligation.id,
      kind: obligation.kind,
      hitIds: found.hitIds,
    };
    obligations.push({
      id: obligation.id,
      kind: obligation.kind,
      met: found.hitIds.length > 0,
      hitIds: found.hitIds,
      sources: found.sources,
    });
    if (found.hitIds.length > 0) {
      met.push(row);
      continue;
    }
    unmet.push({ id: row.id, kind: row.kind, hitIds: [] });
    retrievals.push(found.retrieval);
  }
  const world: KiteWorld = {
    format: KITE_WORLD_FORMAT,
    question,
    asOf,
    stateRoot: mounted.image.stateRoot,
    semanticRoot: snapped.semanticRoot,
    obligations,
    rules: snapped.rules,
    completeness: snapped.completeness,
    changes: snapped.changes.changes,
    bounds: snapped.bounds,
  };
  const derivation = deriveKiteWorld(world);
  const dependencies = dependenciesFromDerivation(derivation);
  const result: KiteSessionResult = {
    format: KITE_RESULT_FORMAT,
    verdict: derivation.verdict,
    question,
    asOf,
    stateRoot: world.stateRoot,
    semanticRoot: world.semanticRoot,
    met,
    unmet,
    retrievals,
    worldsChecked: derivation.worldsChecked,
    agrees: derivation.agrees,
    witness: derivation.witness ? { changeIds: [...derivation.witness] } : null,
    bounds: {
      ...snapped.bounds,
      variantsChecked: derivation.variantsChecked,
      counterfactualChanges: derivation.counterfactualChanges,
    },
    certificate: null,
    dependencies,
  };
  result.certificate = certificateFromResult(result, derivation);
  return result;
}

function copyImage(image: unknown): Uint8Array {
  if (!image || typeof image !== 'object') {
    throw new KiteError(
      'KITE_IMAGE_INVALID',
      'Image must be a Uint8Array or ArrayBuffer.',
      'image'
    );
  }
  if (
    TYPED_ARRAY_TO_STRING_TAG &&
    TYPED_ARRAY_BUFFER &&
    TYPED_ARRAY_BYTE_OFFSET &&
    TYPED_ARRAY_BYTE_LENGTH &&
    TYPED_ARRAY_TO_STRING_TAG.call(image) === 'Uint8Array'
  ) {
    try {
      const view = new Uint8Array(
        TYPED_ARRAY_BUFFER.call(image),
        TYPED_ARRAY_BYTE_OFFSET.call(image),
        TYPED_ARRAY_BYTE_LENGTH.call(image)
      );
      return view.slice();
    } catch {
      throw new KiteError(
        'KITE_IMAGE_INVALID',
        'Image must be a non-detached Uint8Array or ArrayBuffer.',
        'image'
      );
    }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      ARRAY_BUFFER_BYTE_LENGTH.call(image);
      return new Uint8Array(image as ArrayBuffer).slice();
    } catch {
      // Fall through to unified KITE_IMAGE_INVALID error.
    }
  }
  throw new KiteError(
    'KITE_IMAGE_INVALID',
    'Image must be a Uint8Array or ArrayBuffer.',
    'image'
  );
}
