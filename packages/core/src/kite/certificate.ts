import { KiteError } from './errors.js';
import {
  KITE_CERTIFICATE_FORMAT,
  KITE_VERDICTS,
  KITE_WORLD_LABELS,
  type KiteCertificate,
  type KiteDerivation,
  type KiteSessionResult,
  type KiteVerdict,
  type KiteWorldLabel,
} from './types.js';

const SHA256_ROOT_PATTERN = /^sha256-[0-9a-f]{64}$/;
const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function certificateFromResult(
  result: Pick<
    KiteSessionResult,
    | 'verdict'
    | 'question'
    | 'asOf'
    | 'stateRoot'
    | 'semanticRoot'
    | 'worldsChecked'
    | 'agrees'
    | 'witness'
    | 'met'
    | 'unmet'
    | 'dependencies'
    | 'bounds'
  >,
  derivation: KiteDerivation
): KiteCertificate | null {
  if (
    !result ||
    typeof result !== 'object' ||
    Array.isArray(result) ||
    !derivation ||
    typeof derivation !== 'object' ||
    Array.isArray(derivation)
  ) {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate source result and derivation must be objects.',
      'certificate'
    );
  }
  if (
    result.verdict === 'BOUND_EXCEEDED' ||
    derivation.verdict === 'BOUND_EXCEEDED' ||
    derivation.baseWorld === null ||
    derivation.invarianceRoot === null
  ) {
    return null;
  }
  return {
    format: KITE_CERTIFICATE_FORMAT,
    verdict: result.verdict,
    baseWorld: derivation.baseWorld,
    question: result.question,
    asOf: result.asOf,
    stateRoot: result.stateRoot,
    semanticRoot: result.semanticRoot,
    invarianceRoot: derivation.invarianceRoot,
    worldsChecked: result.worldsChecked,
    agrees: result.agrees,
    witness: result.witness ? [...result.witness.changeIds] : null,
    variantsChecked: result.bounds.variantsChecked,
    counterfactualChanges: result.bounds.counterfactualChanges,
    met: result.met.map((item) => item.id),
    unmet: result.unmet.map((item) => item.id),
    negativeCollections: [...result.dependencies.negativeCollections],
    obligationIds: [...result.dependencies.obligationIds],
    sourcePartitions: [...result.dependencies.sourcePartitions],
  };
}

export interface KiteArraySlot {
  present: boolean;
  value: unknown;
}

export interface KiteArrayReadEntry {
  hasLength: boolean;
  length: number;
  slots: Map<number, KiteArraySlot>;
}

export type KiteArrayReadCache = WeakMap<
  readonly unknown[],
  KiteArrayReadEntry
>;

export type KitePropertyReadCache = WeakMap<object, Map<string, unknown>>;

export interface KiteReadCache {
  arrays: KiteArrayReadCache;
  properties: KitePropertyReadCache;
}

export function createKiteReadCache(): KiteReadCache {
  return {
    arrays: new WeakMap(),
    properties: new WeakMap(),
  };
}

export function readCachedProperty(
  cache: KiteReadCache,
  target: unknown,
  key: string
): unknown {
  if (target === null || target === undefined) return undefined;
  if (typeof target !== 'object' && typeof target !== 'function') {
    return (target as Record<string, unknown>)[key];
  }
  const objectTarget = target as object;
  let props = cache.properties.get(objectTarget);
  if (!props) {
    props = new Map();
    cache.properties.set(objectTarget, props);
  }
  if (!props.has(key)) {
    props.set(key, (target as Record<string, unknown>)[key]);
  }
  return props.get(key);
}

/**
 * Single-pass equivalent of Object.keys(record) + descriptor capture:
 * invokes Reflect.ownKeys once and Reflect.getOwnPropertyDescriptor at most
 * once per string key, eliminating the double descriptor lookup and TOCTOU
 * window between Object.keys() and a follow-up getOwnPropertyDescriptor pass.
 */
export function captureOwnEnumerableDescriptors(
  record: Record<string, unknown>
): { keys: string[]; descriptors: Map<string, PropertyDescriptor> } {
  const ownKeys = Reflect.ownKeys(record);
  const keys: string[] = [];
  const descriptors = new Map<string, PropertyDescriptor>();
  for (const key of ownKeys) {
    if (typeof key !== 'string') continue;
    const descriptor = Reflect.getOwnPropertyDescriptor(record, key);
    if (descriptor && descriptor.enumerable === true) {
      keys.push(key);
      descriptors.set(key, descriptor);
    }
  }
  keys.sort();
  return { keys, descriptors };
}

export function readCachedOwnDescriptor(
  cache: KiteReadCache,
  target: object,
  key: string,
  descriptor: PropertyDescriptor
): unknown {
  let props = cache.properties.get(target);
  if (!props) {
    props = new Map();
    cache.properties.set(target, props);
  }
  if (!props.has(key)) {
    let value: unknown;
    if (Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
      value = descriptor.value;
    } else if (typeof descriptor.get === 'function') {
      const getter = descriptor.get;
      value = Reflect.apply(getter, target, []);
    } else {
      value = undefined;
    }
    props.set(key, value);
  }
  return props.get(key);
}

function getArrayEntry(
  cache: KiteArrayReadCache,
  value: readonly unknown[]
): KiteArrayReadEntry {
  let entry = cache.get(value);
  if (!entry) {
    entry = {
      hasLength: false,
      length: 0,
      slots: new Map(),
    };
    cache.set(value, entry);
  }
  return entry;
}

export function readCachedArrayLength(
  cache: KiteArrayReadCache,
  value: readonly unknown[]
): number {
  const entry = getArrayEntry(cache, value);
  if (!entry.hasLength) {
    entry.length = value.length;
    entry.hasLength = true;
  }
  return entry.length;
}

/**
 * Atomically checks own-index presence and resolves the slot value from a
 * single Reflect.getOwnPropertyDescriptor lookup, so a Proxy cannot report an
 * index present and then delete it before value reading to fall back onto an
 * inherited prototype property. When a Proxy defines divergent traps, the own
 * descriptor is authoritative; accessor getters are invoked once via
 * Reflect.apply(getter, value, []).
 */
export function readCachedArraySlot(
  cache: KiteArrayReadCache,
  value: readonly unknown[],
  index: number
): KiteArraySlot {
  const entry = getArrayEntry(cache, value);
  const existing = entry.slots.get(index);
  if (existing !== undefined) {
    return existing;
  }
  const descriptor = Reflect.getOwnPropertyDescriptor(value, String(index));
  if (!descriptor) {
    const missing: KiteArraySlot = { present: false, value: undefined };
    entry.slots.set(index, missing);
    return missing;
  }
  let slotValue: unknown;
  if (Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
    slotValue = descriptor.value;
  } else if (typeof descriptor.get === 'function') {
    const getter = descriptor.get;
    slotValue = Reflect.apply(getter, value, []);
  } else {
    slotValue = undefined;
  }
  const slot: KiteArraySlot = { present: true, value: slotValue };
  entry.slots.set(index, slot);
  return slot;
}

const CERTIFICATE_KEYS = [
  'agrees',
  'asOf',
  'baseWorld',
  'counterfactualChanges',
  'format',
  'invarianceRoot',
  'met',
  'negativeCollections',
  'obligationIds',
  'question',
  'semanticRoot',
  'sourcePartitions',
  'stateRoot',
  'unmet',
  'variantsChecked',
  'verdict',
  'witness',
  'worldsChecked',
] as const;

function readCertificateProp(
  cache: KiteReadCache,
  record: Record<string, unknown>,
  descriptors: Map<string, PropertyDescriptor>,
  key: string,
  message: string,
  path: string
): unknown {
  const descriptor = descriptors.get(key);
  if (!descriptor) {
    throw new KiteError('KITE_CERTIFICATE_MISMATCH', message, path);
  }
  try {
    return readCachedOwnDescriptor(cache, record, key, descriptor);
  } catch {
    throw new KiteError('KITE_CERTIFICATE_MISMATCH', message, path);
  }
}

export function parseKiteCertificate(input: unknown): KiteCertificate {
  return parseKiteCertificateWithCache(input, createKiteReadCache());
}

export function parseKiteCertificateWithCache(
  input: unknown,
  cache: KiteReadCache
): KiteCertificate {
  let plain = false;
  try {
    plain = isPlainRecord(input);
  } catch {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate must be an object.',
      'certificate'
    );
  }
  if (!plain) {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate must be an object.',
      'certificate'
    );
  }
  const record = input as Record<string, unknown>;
  let keys: string[];
  let descriptors: Map<string, PropertyDescriptor>;
  try {
    ({ keys, descriptors } = captureOwnEnumerableDescriptors(record));
  } catch {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate must be an object.',
      'certificate'
    );
  }
  if (
    keys.length !== CERTIFICATE_KEYS.length ||
    !CERTIFICATE_KEYS.every((key, index) => keys[index] === key)
  ) {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate fields do not match knolo-kite-certificate-1.',
      'certificate'
    );
  }
  const rawFormat = readCertificateProp(
    cache,
    record,
    descriptors,
    'format',
    'Certificate format is not knolo-kite-certificate-1.',
    'certificate.format'
  );
  if (rawFormat !== KITE_CERTIFICATE_FORMAT) {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate format is not knolo-kite-certificate-1.',
      'certificate.format'
    );
  }
  const rawVerdict = readCertificateProp(
    cache,
    record,
    descriptors,
    'verdict',
    'Certificate verdict is not a KITE verdict.',
    'certificate.verdict'
  );
  if (rawVerdict === 'BOUND_EXCEEDED') {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'An unfinished search is not a certificate.',
      'certificate.verdict'
    );
  }
  const verdict = verdictOf(rawVerdict);
  const baseWorld = labelOf(
    readCertificateProp(
      cache,
      record,
      descriptors,
      'baseWorld',
      'Certificate base world is not a KITE world label.',
      'certificate.baseWorld'
    )
  );
  const worldsChecked = positiveCountOf(
    readCertificateProp(
      cache,
      record,
      descriptors,
      'worldsChecked',
      'Certificate count is invalid.',
      'certificate.worldsChecked'
    ),
    'certificate.worldsChecked'
  );
  const agrees = booleanOf(
    readCertificateProp(
      cache,
      record,
      descriptors,
      'agrees',
      'Certificate flag must be a boolean.',
      'certificate.agrees'
    ),
    'certificate.agrees'
  );
  const witness = witnessOf(
    readCertificateProp(
      cache,
      record,
      descriptors,
      'witness',
      'Certificate list is invalid.',
      'certificate.witness'
    ),
    cache.arrays
  );
  const variantsChecked = positiveCountOf(
    readCertificateProp(
      cache,
      record,
      descriptors,
      'variantsChecked',
      'Certificate count is invalid.',
      'certificate.variantsChecked'
    ),
    'certificate.variantsChecked'
  );
  const counterfactualChanges = countOf(
    readCertificateProp(
      cache,
      record,
      descriptors,
      'counterfactualChanges',
      'Certificate count is invalid.',
      'certificate.counterfactualChanges'
    ),
    'certificate.counterfactualChanges'
  );
  if (worldsChecked !== variantsChecked) {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate worldsChecked must match variantsChecked.',
      'certificate.variantsChecked'
    );
  }
  if (agrees && witness !== null) {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'An agreeing certificate cannot include a counterfactual witness.',
      'certificate.witness'
    );
  }
  const expectedChanges = witness ? witness.length : 0;
  if (counterfactualChanges !== expectedChanges) {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate counterfactualChanges must match witness length.',
      'certificate.counterfactualChanges'
    );
  }
  return {
    format: KITE_CERTIFICATE_FORMAT,
    verdict,
    baseWorld,
    question: textOf(
      readCertificateProp(
        cache,
        record,
        descriptors,
        'question',
        'Certificate text is missing.',
        'certificate.question'
      ),
      'certificate.question'
    ),
    asOf: nullableIsoDateOf(
      readCertificateProp(
        cache,
        record,
        descriptors,
        'asOf',
        'Certificate asOf must be an ISO calendar date.',
        'certificate.asOf'
      ),
      'certificate.asOf'
    ),
    stateRoot: rootOf(
      readCertificateProp(
        cache,
        record,
        descriptors,
        'stateRoot',
        'Certificate root must be a sha256 digest.',
        'certificate.stateRoot'
      ),
      'certificate.stateRoot'
    ),
    semanticRoot: nullableRootOf(
      readCertificateProp(
        cache,
        record,
        descriptors,
        'semanticRoot',
        'Certificate root must be a sha256 digest.',
        'certificate.semanticRoot'
      ),
      'certificate.semanticRoot'
    ),
    invarianceRoot: rootOf(
      readCertificateProp(
        cache,
        record,
        descriptors,
        'invarianceRoot',
        'Certificate root must be a sha256 digest.',
        'certificate.invarianceRoot'
      ),
      'certificate.invarianceRoot'
    ),
    worldsChecked,
    agrees,
    witness,
    variantsChecked,
    counterfactualChanges,
    met: stringsOf(
      readCertificateProp(
        cache,
        record,
        descriptors,
        'met',
        'Certificate list is invalid.',
        'certificate.met'
      ),
      'certificate.met',
      cache.arrays
    ),
    unmet: stringsOf(
      readCertificateProp(
        cache,
        record,
        descriptors,
        'unmet',
        'Certificate list is invalid.',
        'certificate.unmet'
      ),
      'certificate.unmet',
      cache.arrays
    ),
    negativeCollections: stringsOf(
      readCertificateProp(
        cache,
        record,
        descriptors,
        'negativeCollections',
        'Certificate list is invalid.',
        'certificate.negativeCollections'
      ),
      'certificate.negativeCollections',
      cache.arrays
    ),
    obligationIds: stringsOf(
      readCertificateProp(
        cache,
        record,
        descriptors,
        'obligationIds',
        'Certificate list is invalid.',
        'certificate.obligationIds'
      ),
      'certificate.obligationIds',
      cache.arrays
    ),
    sourcePartitions: stringsOf(
      readCertificateProp(
        cache,
        record,
        descriptors,
        'sourcePartitions',
        'Certificate list is invalid.',
        'certificate.sourcePartitions'
      ),
      'certificate.sourcePartitions',
      cache.arrays
    ),
  };
}

export function sameCertificate(
  actual: KiteCertificate,
  claimed: KiteCertificate
): boolean {
  return (
    JSON.stringify(parseKiteCertificate(actual)) ===
    JSON.stringify(parseKiteCertificate(claimed))
  );
}

function verdictOf(value: unknown): Exclude<KiteVerdict, 'BOUND_EXCEEDED'> {
  if (
    typeof value === 'string' &&
    value !== 'BOUND_EXCEEDED' &&
    (KITE_VERDICTS as readonly string[]).includes(value)
  ) {
    return value as Exclude<KiteVerdict, 'BOUND_EXCEEDED'>;
  }
  throw new KiteError(
    'KITE_CERTIFICATE_MISMATCH',
    'Certificate verdict is not a KITE verdict.',
    'certificate.verdict'
  );
}

function labelOf(value: unknown): KiteWorldLabel {
  if (
    typeof value === 'string' &&
    (KITE_WORLD_LABELS as readonly string[]).includes(value)
  ) {
    return value as KiteWorldLabel;
  }
  throw new KiteError(
    'KITE_CERTIFICATE_MISMATCH',
    'Certificate base world is not a KITE world label.',
    'certificate.baseWorld'
  );
}

function textOf(value: unknown, path: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate text is missing.',
      path
    );
  }
  return value;
}

function rootOf(value: unknown, path: string): string {
  if (typeof value !== 'string' || !SHA256_ROOT_PATTERN.test(value)) {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate root must be a sha256 digest.',
      path
    );
  }
  return value;
}

function nullableRootOf(value: unknown, path: string): string | null {
  if (value === null) return null;
  return rootOf(value, path);
}

function nullableIsoDateOf(value: unknown, path: string): string | null {
  if (value === null) return null;
  if (typeof value !== 'string') {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate asOf must be an ISO calendar date.',
      path
    );
  }
  const match = ISO_DATE_PATTERN.exec(value);
  if (!match) {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate asOf must be an ISO calendar date.',
      path
    );
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() + 1 !== month ||
    parsed.getUTCDate() !== day
  ) {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate asOf must be an ISO calendar date.',
      path
    );
  }
  return value;
}

function booleanOf(value: unknown, path: string): boolean {
  if (typeof value !== 'boolean') {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate flag must be a boolean.',
      path
    );
  }
  return value;
}

function countOf(value: unknown, path: string): number {
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    value < 0 ||
    Object.is(value, -0)
  ) {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate count is invalid.',
      path
    );
  }
  return value;
}

function positiveCountOf(value: unknown, path: string): number {
  const count = countOf(value, path);
  if (count < 1) {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate count must be at least 1.',
      path
    );
  }
  return count;
}

function stringsOf(
  value: unknown,
  path: string,
  cache: KiteArrayReadCache
): string[] {
  let isArr = false;
  try {
    isArr = Array.isArray(value);
  } catch {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate list is invalid.',
      path
    );
  }
  if (!isArr) {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate list is invalid.',
      path
    );
  }
  let length: unknown;
  try {
    length = readCachedArrayLength(cache, value as readonly unknown[]);
  } catch {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate list is invalid.',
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
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate list is invalid.',
      path
    );
  }
  const out: string[] = [];
  const raw = value as readonly unknown[];
  for (let index = 0; index < length; index += 1) {
    let slot: KiteArraySlot;
    try {
      slot = readCachedArraySlot(cache, raw, index);
    } catch {
      throw new KiteError(
        'KITE_CERTIFICATE_MISMATCH',
        'Certificate list is invalid.',
        path
      );
    }
    const item = slot.value;
    if (!slot.present || typeof item !== 'string' || item.trim().length === 0) {
      throw new KiteError(
        'KITE_CERTIFICATE_MISMATCH',
        'Certificate list is invalid.',
        path
      );
    }
    out.push(item);
  }
  return out;
}

function witnessOf(value: unknown, cache: KiteArrayReadCache): string[] | null {
  if (value === null) return null;
  const items = stringsOf(value, 'certificate.witness', cache);
  if (items.length === 0) {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate witness must not be empty.',
      'certificate.witness'
    );
  }
  return items;
}
