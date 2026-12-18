import {
  captureOwnEnumerableDescriptors,
  createKiteReadCache,
  parseKiteCertificateWithCache,
  readCachedArrayLength,
  readCachedArraySlot,
  readCachedOwnDescriptor,
  type KiteArrayReadCache,
  type KiteReadCache,
} from './certificate.js';
import { KiteError } from './errors.js';
import { parseKiteDelta } from './rules.js';
import {
  KITE_VERDICTS,
  type KiteCertificate,
  type KiteSessionResult,
  type KiteVerdict,
} from './types.js';

type SnappedNextResult = {
  stateRoot: string;
  question: string;
  asOf: string | null;
  semanticRoot: string | null;
  verdict: KiteVerdict;
  obligationIds: string[];
  negativeCollections: string[];
};

const VALID_VERDICTS = new Set<string>(KITE_VERDICTS);

const DELTA_KEYS = [
  'changedObligationIds',
  'format',
  'fromStateRoot',
  'insertedCollections',
  'retractedSources',
  'toStateRoot',
] as const;

const DELTA_TOKEN = /^[a-z][a-z0-9-]{0,63}$/;

export function reviewKiteDelta(input: {
  certificate: unknown;
  delta: unknown;
  next: KiteSessionResult;
}): {
  invalidated: boolean;
  verdict: KiteVerdict;
  fullVerdict: KiteVerdict;
  same: boolean;
} {
  if (!isObjectRecord(input)) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Delta review input must be an object.',
      'input'
    );
  }
  const readCache = createKiteReadCache();
  const rawCertificate = readCachedOwnField(
    readCache,
    input,
    'certificate',
    'KITE_CERTIFICATE_MISMATCH',
    'Certificate must be an object.',
    'certificate'
  );
  const rawDelta = readCachedOwnField(
    readCache,
    input,
    'delta',
    'KITE_DELTA_INVALID',
    'Expected an object.',
    'delta'
  );
  const rawNext = readCachedOwnField(
    readCache,
    input,
    'next',
    'KITE_DELTA_INVALID',
    'Next result must be an object.',
    'next'
  );

  const certificate = parseKiteCertificateWithCache(rawCertificate, readCache);
  const delta = parseKiteDelta(snapshotDeltaForParse(rawDelta, readCache));
  const next = snapshotNextResult(rawNext, readCache);

  if (delta.fromStateRoot !== certificate.stateRoot) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Delta fromStateRoot does not match the certificate.',
      'delta.fromStateRoot'
    );
  }
  if (delta.toStateRoot !== next.stateRoot) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Delta toStateRoot does not match the next image.',
      'delta.toStateRoot'
    );
  }
  assertSameContract(certificate, next);
  const invalidated =
    overlaps(delta.changedObligationIds, certificate.obligationIds) ||
    overlaps(delta.retractedSources, certificate.sourcePartitions) ||
    overlaps(delta.insertedCollections, certificate.negativeCollections);
  const fullVerdict = next.verdict;
  const verdict = invalidated ? fullVerdict : certificate.verdict;
  return {
    invalidated,
    verdict,
    fullVerdict,
    same: verdict === fullVerdict,
  };
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  try {
    return !Array.isArray(value);
  } catch {
    return false;
  }
}

function readCachedOwnField(
  readCache: KiteReadCache,
  target: object,
  key: string,
  code: 'KITE_DELTA_INVALID' | 'KITE_CERTIFICATE_MISMATCH',
  message: string,
  path: string
): unknown {
  const existing = readCache.properties.get(target);
  if (existing && existing.has(key)) {
    return existing.get(key);
  }
  let descriptor: PropertyDescriptor | undefined;
  try {
    descriptor = Reflect.getOwnPropertyDescriptor(target, key);
  } catch {
    throw new KiteError(code, message, path);
  }
  if (!descriptor) {
    let props = existing;
    if (!props) {
      props = new Map();
      readCache.properties.set(target, props);
    }
    props.set(key, undefined);
    return undefined;
  }
  try {
    return readCachedOwnDescriptor(readCache, target, key, descriptor);
  } catch {
    throw new KiteError(code, message, path);
  }
}

function snapshotDenseStringList(
  value: unknown,
  path: string,
  arrayCache: KiteArrayReadCache
): string[] {
  let isArr = false;
  try {
    isArr = Array.isArray(value);
  } catch {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      `${path} must be a string array.`,
      path
    );
  }
  if (!isArr) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      `${path} must be a string array.`,
      path
    );
  }
  const raw = value as readonly unknown[];
  let length: unknown;
  try {
    length = readCachedArrayLength(arrayCache, raw);
  } catch {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      `${path} must be a string array.`,
      path
    );
  }
  if (
    typeof length !== 'number' ||
    !Number.isSafeInteger(length) ||
    length < 0 ||
    Object.is(length, -0) ||
    length > 0xffffffff
  ) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      `${path} must be a string array.`,
      path
    );
  }
  const copy: string[] = [];
  for (let i = 0; i < length; i += 1) {
    let slot: { present: boolean; value: unknown };
    try {
      slot = readCachedArraySlot(arrayCache, raw, i);
    } catch {
      throw new KiteError(
        'KITE_DELTA_INVALID',
        `${path} must contain only strings.`,
        path
      );
    }
    if (!slot.present) {
      throw new KiteError(
        'KITE_DELTA_INVALID',
        `${path} must not be sparse.`,
        path
      );
    }
    const item = slot.value;
    if (typeof item !== 'string') {
      throw new KiteError(
        'KITE_DELTA_INVALID',
        `${path} must contain only strings.`,
        path
      );
    }
    copy.push(item);
  }
  return copy;
}

function snapshotNextResult(
  value: unknown,
  readCache: KiteReadCache
): SnappedNextResult {
  if (!isObjectRecord(value)) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Next result must be an object.',
      'next'
    );
  }
  const stateRoot = readCachedOwnField(
    readCache,
    value,
    'stateRoot',
    'KITE_DELTA_INVALID',
    'Next result stateRoot must be a non-empty string.',
    'next.stateRoot'
  );
  if (typeof stateRoot !== 'string' || stateRoot.length === 0) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Next result stateRoot must be a non-empty string.',
      'next.stateRoot'
    );
  }
  const question = readCachedOwnField(
    readCache,
    value,
    'question',
    'KITE_DELTA_INVALID',
    'Next result question must be a string.',
    'next.question'
  );
  if (typeof question !== 'string') {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Next result question must be a string.',
      'next.question'
    );
  }
  const asOf = readCachedOwnField(
    readCache,
    value,
    'asOf',
    'KITE_DELTA_INVALID',
    'Next result asOf must be a string or null.',
    'next.asOf'
  );
  if (asOf !== null && typeof asOf !== 'string') {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Next result asOf must be a string or null.',
      'next.asOf'
    );
  }
  const semanticRoot = readCachedOwnField(
    readCache,
    value,
    'semanticRoot',
    'KITE_DELTA_INVALID',
    'Next result semanticRoot must be a string or null.',
    'next.semanticRoot'
  );
  if (semanticRoot !== null && typeof semanticRoot !== 'string') {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Next result semanticRoot must be a string or null.',
      'next.semanticRoot'
    );
  }
  const verdict = readCachedOwnField(
    readCache,
    value,
    'verdict',
    'KITE_DELTA_INVALID',
    'Next result verdict must be a valid KITE verdict.',
    'next.verdict'
  );
  if (typeof verdict !== 'string' || !VALID_VERDICTS.has(verdict)) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Next result verdict must be a valid KITE verdict.',
      'next.verdict'
    );
  }
  const dependencies = readCachedOwnField(
    readCache,
    value,
    'dependencies',
    'KITE_DELTA_INVALID',
    'Next result dependencies must be an object.',
    'next.dependencies'
  );
  if (!isObjectRecord(dependencies)) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Next result dependencies must be an object.',
      'next.dependencies'
    );
  }
  const obligationIds = snapshotDenseStringList(
    readCachedOwnField(
      readCache,
      dependencies,
      'obligationIds',
      'KITE_DELTA_INVALID',
      'next.obligationIds must be a string array.',
      'next.obligationIds'
    ),
    'next.obligationIds',
    readCache.arrays
  );
  const negativeCollections = snapshotDenseStringList(
    readCachedOwnField(
      readCache,
      dependencies,
      'negativeCollections',
      'KITE_DELTA_INVALID',
      'next.negativeCollections must be a string array.',
      'next.negativeCollections'
    ),
    'next.negativeCollections',
    readCache.arrays
  );
  return {
    stateRoot,
    question,
    asOf,
    semanticRoot,
    verdict: verdict as KiteVerdict,
    obligationIds,
    negativeCollections,
  };
}

/**
 * A reused verdict is only meaningful for the same question, asOf,
 * semanticRoot, and obligation/negative-collection sets. Otherwise the
 * certificate answers a different contract.
 */
function assertSameContract(
  certificate: KiteCertificate,
  next: SnappedNextResult
): void {
  if (next.question !== certificate.question) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Next result answers a different question than the certificate.',
      'next.question'
    );
  }
  if (next.asOf !== certificate.asOf) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Next result uses a different asOf than the certificate.',
      'next.asOf'
    );
  }
  if (next.semanticRoot !== certificate.semanticRoot) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Next result uses a different semanticRoot than the certificate.',
      'next.semanticRoot'
    );
  }
  if (!sameList(next.obligationIds, certificate.obligationIds)) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Next result checks different obligations than the certificate.',
      'next.obligationIds'
    );
  }
  if (!sameList(next.negativeCollections, certificate.negativeCollections)) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Next result uses different negative collections than the certificate.',
      'next.negativeCollections'
    );
  }
}

function sameList(left: readonly string[], right: readonly string[]): boolean {
  if (left.length !== right.length) return false;
  for (let i = 0; i < left.length; i += 1) {
    if (left[i] !== right[i]) return false;
  }
  return true;
}

function overlaps(left: readonly string[], right: readonly string[]): boolean {
  const known = new Set(right);
  return left.some((item) => known.has(item));
}

/**
 * Mirrors the element checks of stringList (retractedSources) and tokenList
 * (insertedCollections, changedObligationIds) in parseKiteDelta, tracking
 * duplicates. Only used to stop copying early; parseKiteDelta still performs
 * the authoritative validation on the copy.
 */
function isAcceptableDeltaElement(
  element: unknown,
  kind: 'sources' | 'tokens',
  seen: Set<string>
): boolean {
  if (typeof element !== 'string' || seen.has(element)) return false;
  if (kind === 'sources') {
    if (element.length === 0 || element.length > 200) return false;
  } else if (!DELTA_TOKEN.test(element)) {
    return false;
  }
  seen.add(element);
  return true;
}

function snapshotDeltaArray(
  value: unknown,
  arrayCache: KiteArrayReadCache,
  message: string,
  path: string,
  kind: 'sources' | 'tokens'
): unknown {
  let isArr: boolean;
  try {
    isArr = Array.isArray(value);
  } catch {
    throw new KiteError('KITE_DELTA_INVALID', message, path);
  }
  if (!isArr) return value;
  try {
    const raw = value as readonly unknown[];
    const length: unknown = readCachedArrayLength(arrayCache, raw);
    if (
      typeof length !== 'number' ||
      !Number.isSafeInteger(length) ||
      length < 0 ||
      Object.is(length, -0) ||
      length > 0xffffffff
    ) {
      throw new KiteError('KITE_DELTA_INVALID', message, path);
    }
    const copy: unknown[] = [];
    const seen = new Set<string>();
    for (let index = 0; index < length; index += 1) {
      const slot = readCachedArraySlot(arrayCache, raw, index);
      if (!slot.present) {
        copy.length = index + 1;
        return copy;
      }
      const element = slot.value;
      copy[index] = element;
      if (!isAcceptableDeltaElement(element, kind, seen)) {
        return copy;
      }
    }
    return copy;
  } catch {
    throw new KiteError('KITE_DELTA_INVALID', message, path);
  }
}

/**
 * Reads delta's property and array fields through the same readCache used by
 * certificate and next contract checks, so a shared container or array with
 * stateful getters cannot return different values across phases.
 */
function snapshotDeltaForParse(
  rawDelta: unknown,
  readCache: KiteReadCache
): unknown {
  let isArr: boolean;
  try {
    isArr = Array.isArray(rawDelta);
  } catch {
    throw new KiteError('KITE_DELTA_INVALID', 'Expected an object.', 'delta');
  }
  if (!rawDelta || typeof rawDelta !== 'object' || isArr) {
    return rawDelta;
  }
  const record = rawDelta as Record<string, unknown>;
  let keys: string[];
  let descriptors: Map<string, PropertyDescriptor>;
  try {
    ({ keys, descriptors } = captureOwnEnumerableDescriptors(record));
  } catch {
    throw new KiteError('KITE_DELTA_INVALID', 'Expected an object.', 'delta');
  }
  if (
    keys.length !== DELTA_KEYS.length ||
    !DELTA_KEYS.every((key, index) => keys[index] === key)
  ) {
    const observed: Record<string, unknown> = Object.create(null);
    for (const key of keys) {
      Object.defineProperty(observed, key, {
        value: undefined,
        enumerable: true,
        configurable: true,
        writable: true,
      });
    }
    return observed;
  }
  const readDeltaProp = (key: string, path: string): unknown => {
    const descriptor = descriptors.get(key);
    if (!descriptor) {
      throw new KiteError(
        'KITE_DELTA_INVALID',
        'Expected a valid delta field.',
        path
      );
    }
    try {
      return readCachedOwnDescriptor(readCache, record, key, descriptor);
    } catch {
      throw new KiteError(
        'KITE_DELTA_INVALID',
        'Expected a valid delta field.',
        path
      );
    }
  };
  const format = readDeltaProp('format', 'delta.format');
  if (format !== 'knolo-kite-delta-1') {
    return {
      format,
      fromStateRoot: '',
      toStateRoot: '',
      retractedSources: [],
      insertedCollections: [],
      changedObligationIds: [],
    };
  }
  const snapshot: Record<string, unknown> = {
    format,
  };
  const lazyField = (key: string, load: () => unknown): void => {
    let cached = false;
    let cachedValue: unknown;
    Object.defineProperty(snapshot, key, {
      enumerable: true,
      configurable: true,
      get() {
        if (!cached) {
          cachedValue = load();
          cached = true;
        }
        return cachedValue;
      },
    });
  };
  lazyField('fromStateRoot', () =>
    readDeltaProp('fromStateRoot', 'delta.fromStateRoot')
  );
  lazyField('toStateRoot', () =>
    readDeltaProp('toStateRoot', 'delta.toStateRoot')
  );
  const lazyArray = (
    key: string,
    message: string,
    path: string,
    kind: 'sources' | 'tokens'
  ): void => {
    lazyField(key, () =>
      snapshotDeltaArray(
        readDeltaProp(key, path),
        readCache.arrays,
        message,
        path,
        kind
      )
    );
  };
  lazyArray(
    'retractedSources',
    'Expected an array of strings.',
    'delta.retractedSources',
    'sources'
  );
  lazyArray(
    'insertedCollections',
    'Expected an array of tokens.',
    'delta.insertedCollections',
    'tokens'
  );
  lazyArray(
    'changedObligationIds',
    'Expected an array of tokens.',
    'delta.changedObligationIds',
    'tokens'
  );
  return snapshot;
}
