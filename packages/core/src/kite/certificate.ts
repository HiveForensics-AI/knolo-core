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

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;

const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(
  OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const DATA_VIEW_BUFFER = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'buffer'
)?.get;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const ERROR_IS_ERROR =
  typeof (Error as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

const EXPECTED_CERTIFICATE_KEYS = new Set<string>([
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
]);

function hasBuiltinBrand(value: object): boolean {
  if (ERROR_IS_ERROR) {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  if (value instanceof Error) return true;
  try {
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  try {
    REFLECT_APPLY(DATE_GET_TIME, value, []);
    return true;
  } catch {
    /* not Date */
  }
  try {
    REFLECT_APPLY(MAP_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Map */
  }
  try {
    REFLECT_APPLY(SET_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Set */
  }
  try {
    REFLECT_APPLY(WEAK_MAP_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakMap */
  }
  try {
    REFLECT_APPLY(WEAK_SET_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakSet */
  }
  try {
    REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    /* not Promise */
  }
  if (REGEXP_SOURCE) {
    try {
      REFLECT_APPLY(REGEXP_SOURCE, value, []);
      return true;
    } catch {
      /* not RegExp */
    }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not ArrayBuffer */
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not SharedArrayBuffer */
    }
  }
  if (TYPED_ARRAY_TO_STRING_TAG) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined)
        return true;
    } catch {
      /* not TypedArray */
    }
  }
  if (DATA_VIEW_BUFFER) {
    try {
      REFLECT_APPLY(DATA_VIEW_BUFFER, value, []);
      return true;
    } catch {
      /* not DataView */
    }
  }
  if (WEAK_REF_DEREF) {
    try {
      REFLECT_APPLY(WEAK_REF_DEREF, value, []);
      return true;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [WEAK_PROBE]);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  for (const fn of [
    STRING_VALUE_OF,
    NUMBER_VALUE_OF,
    BOOLEAN_VALUE_OF,
    SYMBOL_VALUE_OF,
    ...(BIGINT_VALUE_OF ? [BIGINT_VALUE_OF] : []),
  ]) {
    try {
      REFLECT_APPLY(fn, value, []);
      return true;
    } catch {
      /* not boxed primitive */
    }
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

function readOwnField(
  record: Record<string, unknown>,
  key: string,
  path: string
): unknown {
  try {
    return REFLECT_APPLY(HAS_OWN, record, [key]) ? record[key] : undefined;
  } catch {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      `Unable to read ${path}.`,
      path
    );
  }
}

function readDenseArray(value: unknown, path: string): unknown[] {
  let isArr = false;
  try {
    isArr = ARRAY_IS_ARRAY(value);
  } catch {
    isArr = false;
  }
  if (!isArr) {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate list is invalid.',
      path
    );
  }
  const arr = value as unknown[];
  try {
    const len = arr.length;
    if (
      typeof len !== 'number' ||
      !Number.isSafeInteger(len) ||
      len < 0 ||
      Object.is(len, -0) ||
      Object.keys(arr).length < len
    ) {
      throw new KiteError(
        'KITE_CERTIFICATE_MISMATCH',
        'Certificate list is invalid.',
        path
      );
    }
    const out: unknown[] = [];
    for (let i = 0; i < len; i += 1) {
      if (!REFLECT_APPLY(HAS_OWN, arr, [i])) {
        throw new KiteError(
          'KITE_CERTIFICATE_MISMATCH',
          'Certificate list is invalid.',
          path
        );
      }
      out.push(arr[i]);
      if (arr.length !== len) {
        throw new KiteError(
          'KITE_CERTIFICATE_MISMATCH',
          'Certificate list mutated during traversal.',
          path
        );
      }
    }
    return out;
  } catch (error) {
    if (error instanceof KiteError) throw error;
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate list is invalid.',
      path
    );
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
  if (!isPlainRecord(result) || !isPlainRecord(derivation)) {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate source result and derivation must be objects.',
      'certificate'
    );
  }
  const resultVerdict = readOwnField(result, 'verdict', 'result.verdict');
  const derivationVerdict = readOwnField(
    derivation,
    'verdict',
    'derivation.verdict'
  );
  const baseWorld = readOwnField(
    derivation,
    'baseWorld',
    'derivation.baseWorld'
  );
  const invarianceRoot = readOwnField(
    derivation,
    'invarianceRoot',
    'derivation.invarianceRoot'
  );
  if (
    resultVerdict === 'BOUND_EXCEEDED' ||
    derivationVerdict === 'BOUND_EXCEEDED' ||
    baseWorld === null ||
    invarianceRoot === null
  ) {
    return null;
  }
  const rawWitness = readOwnField(result, 'witness', 'result.witness');
  let witness: string[] | null = null;
  if (rawWitness !== null && rawWitness !== undefined) {
    if (!isPlainRecord(rawWitness)) {
      throw new KiteError(
        'KITE_CERTIFICATE_MISMATCH',
        'Certificate witness must be an object or null.',
        'result.witness'
      );
    }
    witness = stringsOf(
      readOwnField(rawWitness, 'changeIds', 'result.witness.changeIds'),
      'result.witness.changeIds'
    );
  }
  const rawBounds = readOwnField(result, 'bounds', 'result.bounds');
  const rawDependencies = readOwnField(
    result,
    'dependencies',
    'result.dependencies'
  );
  if (!isPlainRecord(rawBounds) || !isPlainRecord(rawDependencies)) {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate result bounds and dependencies must be plain objects.',
      'certificate'
    );
  }
  const metItems = readDenseArray(
    readOwnField(result, 'met', 'result.met'),
    'result.met'
  ).map((item, idx) => {
    if (!isPlainRecord(item)) {
      throw new KiteError(
        'KITE_CERTIFICATE_MISMATCH',
        'Certificate met entry must be a plain object.',
        `result.met[${idx}]`
      );
    }
    return textOf(
      readOwnField(item, 'id', `result.met[${idx}].id`),
      `result.met[${idx}].id`
    );
  });
  const unmetItems = readDenseArray(
    readOwnField(result, 'unmet', 'result.unmet'),
    'result.unmet'
  ).map((item, idx) => {
    if (!isPlainRecord(item)) {
      throw new KiteError(
        'KITE_CERTIFICATE_MISMATCH',
        'Certificate unmet entry must be a plain object.',
        `result.unmet[${idx}]`
      );
    }
    return textOf(
      readOwnField(item, 'id', `result.unmet[${idx}].id`),
      `result.unmet[${idx}].id`
    );
  });
  return {
    format: KITE_CERTIFICATE_FORMAT,
    verdict: resultVerdict as Exclude<KiteVerdict, 'BOUND_EXCEEDED'>,
    baseWorld: baseWorld as KiteWorldLabel,
    question: readOwnField(result, 'question', 'result.question') as string,
    asOf: readOwnField(result, 'asOf', 'result.asOf') as string | null,
    stateRoot: readOwnField(result, 'stateRoot', 'result.stateRoot') as string,
    semanticRoot: readOwnField(
      result,
      'semanticRoot',
      'result.semanticRoot'
    ) as string | null,
    invarianceRoot: invarianceRoot as string,
    worldsChecked: readOwnField(
      result,
      'worldsChecked',
      'result.worldsChecked'
    ) as number,
    agrees: readOwnField(result, 'agrees', 'result.agrees') as boolean,
    witness,
    variantsChecked: readOwnField(
      rawBounds,
      'variantsChecked',
      'result.bounds.variantsChecked'
    ) as number,
    counterfactualChanges: readOwnField(
      rawBounds,
      'counterfactualChanges',
      'result.bounds.counterfactualChanges'
    ) as number,
    met: metItems,
    unmet: unmetItems,
    negativeCollections: stringsOf(
      readOwnField(
        rawDependencies,
        'negativeCollections',
        'result.dependencies.negativeCollections'
      ),
      'result.dependencies.negativeCollections'
    ),
    obligationIds: stringsOf(
      readOwnField(
        rawDependencies,
        'obligationIds',
        'result.dependencies.obligationIds'
      ),
      'result.dependencies.obligationIds'
    ),
    sourcePartitions: stringsOf(
      readOwnField(
        rawDependencies,
        'sourcePartitions',
        'result.dependencies.sourcePartitions'
      ),
      'result.dependencies.sourcePartitions'
    ),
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
  let keys: string[];
  try {
    keys = Object.keys(record);
  } catch {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate fields could not be inspected.',
      'certificate'
    );
  }
  if (
    keys.length !== EXPECTED_CERTIFICATE_KEYS.size ||
    keys.some((key) => !EXPECTED_CERTIFICATE_KEYS.has(key))
  ) {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate fields do not match knolo-kite-certificate-1.',
      'certificate'
    );
  }
  const rawFormat = readOwnField(record, 'format', 'certificate.format');
  if (rawFormat !== KITE_CERTIFICATE_FORMAT) {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'Certificate format is not knolo-kite-certificate-1.',
      'certificate.format'
    );
  }
  const rawVerdict = readOwnField(record, 'verdict', 'certificate.verdict');
  if (rawVerdict === 'BOUND_EXCEEDED') {
    throw new KiteError(
      'KITE_CERTIFICATE_MISMATCH',
      'An unfinished search is not a certificate.',
      'certificate.verdict'
    );
  }
  const verdict = verdictOf(rawVerdict);
  const baseWorld = labelOf(
    readOwnField(record, 'baseWorld', 'certificate.baseWorld')
  );
  const worldsChecked = positiveCountOf(
    readOwnField(record, 'worldsChecked', 'certificate.worldsChecked'),
    'certificate.worldsChecked'
  );
  const agrees = booleanOf(
    readOwnField(record, 'agrees', 'certificate.agrees'),
    'certificate.agrees'
  );
  const witness = witnessOf(
    readOwnField(record, 'witness', 'certificate.witness')
  );
  const variantsChecked = positiveCountOf(
    readOwnField(record, 'variantsChecked', 'certificate.variantsChecked'),
    'certificate.variantsChecked'
  );
  const counterfactualChanges = countOf(
    readOwnField(
      record,
      'counterfactualChanges',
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
      readOwnField(record, 'question', 'certificate.question'),
      'certificate.question'
    ),
    asOf: nullableIsoDateOf(
      readOwnField(record, 'asOf', 'certificate.asOf'),
      'certificate.asOf'
    ),
    stateRoot: rootOf(
      readOwnField(record, 'stateRoot', 'certificate.stateRoot'),
      'certificate.stateRoot'
    ),
    semanticRoot: nullableRootOf(
      readOwnField(record, 'semanticRoot', 'certificate.semanticRoot'),
      'certificate.semanticRoot'
    ),
    invarianceRoot: rootOf(
      readOwnField(record, 'invarianceRoot', 'certificate.invarianceRoot'),
      'certificate.invarianceRoot'
    ),
    worldsChecked,
    agrees,
    witness,
    variantsChecked,
    counterfactualChanges,
    met: stringsOf(
      readOwnField(record, 'met', 'certificate.met'),
      'certificate.met'
    ),
    unmet: stringsOf(
      readOwnField(record, 'unmet', 'certificate.unmet'),
      'certificate.unmet'
    ),
    negativeCollections: stringsOf(
      readOwnField(
        record,
        'negativeCollections',
        'certificate.negativeCollections'
      ),
      'certificate.negativeCollections'
    ),
    obligationIds: stringsOf(
      readOwnField(record, 'obligationIds', 'certificate.obligationIds'),
      'certificate.obligationIds'
    ),
    sourcePartitions: stringsOf(
      readOwnField(record, 'sourcePartitions', 'certificate.sourcePartitions'),
      'certificate.sourcePartitions'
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

function stringsOf(value: unknown, path: string): string[] {
  const items = readDenseArray(value, path);
  const out: string[] = [];
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index];
    if (typeof item !== 'string' || item.trim().length === 0) {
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
