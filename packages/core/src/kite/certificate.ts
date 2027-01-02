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

const EXOTIC_HAS_OWN = Object.prototype.hasOwnProperty;
const EXOTIC_TO_STRING = Object.prototype.toString;
const EXOTIC_REFLECT_APPLY = Reflect.apply;
const EXOTIC_NOOP = (): void => {};
const EXOTIC_WEAK_PROBE: object = {};
const EXOTIC_ERROR_IS_ERROR = (
  Error as { isError?: (value: unknown) => boolean }
).isError;
const EXOTIC_BRAND_CALLS: Array<[Function, unknown[]]> = [
  [Date.prototype.getTime, []],
  [WeakMap.prototype.has, [EXOTIC_WEAK_PROBE]],
  [WeakSet.prototype.has, [EXOTIC_WEAK_PROBE]],
  [Promise.prototype.then, [EXOTIC_NOOP, EXOTIC_NOOP]],
  [String.prototype.valueOf, []],
  [Number.prototype.valueOf, []],
  [Boolean.prototype.valueOf, []],
  [Symbol.prototype.valueOf, []],
  ...(typeof BigInt === 'function'
    ? ([[BigInt.prototype.valueOf, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(typeof WeakRef === 'function'
    ? ([[WeakRef.prototype.deref, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(typeof FinalizationRegistry === 'function'
    ? ([
        [FinalizationRegistry.prototype.unregister, [EXOTIC_WEAK_PROBE]],
      ] as Array<[Function, unknown[]]>)
    : []),
];
const EXOTIC_BRAND_GETTERS: Array<(() => unknown) | undefined> = [
  Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get,
  Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get,
  Object.getOwnPropertyDescriptor(RegExp.prototype, 'source')?.get,
  Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'byteLength')?.get,
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined,
  Object.getOwnPropertyDescriptor(DataView.prototype, 'byteLength')?.get,
];
const EXOTIC_TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;

function hasIntrinsicExoticBrand(value: object): boolean {
  if (ArrayBuffer.isView(value)) return true;
  if (EXOTIC_ERROR_IS_ERROR?.(value) || value instanceof Error) return true;
  try {
    if (EXOTIC_HAS_OWN.call(value, Symbol.toStringTag)) return true;
    if (
      EXOTIC_REFLECT_APPLY(EXOTIC_TO_STRING, value, []) !== '[object Object]'
    ) {
      return true;
    }
  } catch {
    return true;
  }
  for (const [fn, args] of EXOTIC_BRAND_CALLS) {
    try {
      EXOTIC_REFLECT_APPLY(fn, value, args);
      return true;
    } catch {
      /* not this built-in slot */
    }
  }
  for (const getter of EXOTIC_BRAND_GETTERS) {
    if (!getter) continue;
    try {
      EXOTIC_REFLECT_APPLY(getter, value, []);
      return true;
    } catch {
      /* not this built-in slot */
    }
  }
  if (EXOTIC_TYPED_ARRAY_TAG) {
    try {
      if (
        EXOTIC_REFLECT_APPLY(EXOTIC_TYPED_ARRAY_TAG, value, []) !== undefined
      ) {
        return true;
      }
    } catch {
      /* not a TypedArray */
    }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasIntrinsicExoticBrand(value);
  } catch {
    return false;
  }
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

export function parseKiteCertificate(input: unknown): KiteCertificate {
  if (!isPlainRecord(input)) {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate must be an object.',
      'certificate'
    );
  }
  const record = input;
  const keys = Object.keys(record).sort().join(',');
  if (
    keys !==
    'agrees,asOf,baseWorld,counterfactualChanges,format,invarianceRoot,met,negativeCollections,obligationIds,question,semanticRoot,sourcePartitions,stateRoot,unmet,variantsChecked,verdict,witness,worldsChecked'
  ) {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate fields do not match knolo-kite-certificate-1.',
      'certificate'
    );
  }
  if (record.format !== KITE_CERTIFICATE_FORMAT) {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate format is not knolo-kite-certificate-1.',
      'certificate.format'
    );
  }
  if (record.verdict === 'BOUND_EXCEEDED') {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'An unfinished search is not a certificate.',
      'certificate.verdict'
    );
  }
  const verdict = verdictOf(record.verdict);
  const baseWorld = labelOf(record.baseWorld);
  const worldsChecked = positiveCountOf(
    record.worldsChecked,
    'certificate.worldsChecked'
  );
  const agrees = booleanOf(record.agrees, 'certificate.agrees');
  const witness = witnessOf(record.witness);
  const variantsChecked = positiveCountOf(
    record.variantsChecked,
    'certificate.variantsChecked'
  );
  const counterfactualChanges = countOf(
    record.counterfactualChanges,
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
    question: textOf(record.question, 'certificate.question'),
    asOf: nullableIsoDateOf(record.asOf, 'certificate.asOf'),
    stateRoot: rootOf(record.stateRoot, 'certificate.stateRoot'),
    semanticRoot: nullableRootOf(
      record.semanticRoot,
      'certificate.semanticRoot'
    ),
    invarianceRoot: rootOf(record.invarianceRoot, 'certificate.invarianceRoot'),
    worldsChecked,
    agrees,
    witness,
    variantsChecked,
    counterfactualChanges,
    met: stringsOf(record.met, 'certificate.met'),
    unmet: stringsOf(record.unmet, 'certificate.unmet'),
    negativeCollections: stringsOf(
      record.negativeCollections,
      'certificate.negativeCollections'
    ),
    obligationIds: stringsOf(record.obligationIds, 'certificate.obligationIds'),
    sourcePartitions: stringsOf(
      record.sourcePartitions,
      'certificate.sourcePartitions'
    ),
  };
}

export function sameCertificate(
  actual: KiteCertificate,
  claimed: KiteCertificate
): boolean {
  return certificateDifferences(actual, claimed).length === 0;
}

/** The fields that differ, in the order of the certificate. */
export function certificateDifferences(
  actual: KiteCertificate,
  claimed: KiteCertificate
): string[] {
  const left = parseKiteCertificate(actual);
  const right = parseKiteCertificate(claimed);
  return (Object.keys(left) as (keyof KiteCertificate)[]).filter(
    (field) => JSON.stringify(left[field]) !== JSON.stringify(right[field])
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
  // Date.UTC maps years 0-99 to 1900-1999, so set the year explicitly, as
  // parseAsOf does when the session accepts the date.
  const parsed = new Date(0);
  parsed.setUTCFullYear(year, month - 1, day);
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

function stringsOf(value: unknown, path: string): string[] {
  if (!Array.isArray(value)) {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate list is invalid.',
      path
    );
  }
  const out: string[] = [];
  for (let index = 0; index < value.length; index += 1) {
    if (
      !Object.prototype.hasOwnProperty.call(value, index) ||
      typeof value[index] !== 'string' ||
      value[index].trim().length === 0
    ) {
      throw new KiteError(
        'KITE_CERTIFICATE_MISMATCH',
        'Certificate list is invalid.',
        path
      );
    }
    out.push(value[index]);
  }
  return out;
}

function witnessOf(value: unknown): string[] | null {
  if (value === null) return null;
  const items = stringsOf(value, 'certificate.witness');
  if (items.length === 0) {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate witness must not be empty.',
      'certificate.witness'
    );
  }
  return items;
}
