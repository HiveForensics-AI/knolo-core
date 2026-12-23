import {
  completenessGapIds,
  coveredObligationIds,
  negativeCollections,
  openRequirementIds,
} from './completeness.js';
import { applyChanges, combinations, subsetCount } from './counterfactual.js';
import { KiteError } from './errors.js';
import { invarianceRoot } from './invariance.js';
import {
  KITE_VERDICTS,
  type KiteDerivation,
  type KiteVerdict,
  type KiteWorld,
  type KiteWorldLabel,
  type KiteWorldStep,
} from './types.js';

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
      'KITE_CONTRACT_INVALID',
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
      'KITE_CONTRACT_INVALID',
      `${path} must be a dense array.`,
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
      Object.is(len, -0)
    ) {
      throw new KiteError(
        'KITE_CONTRACT_INVALID',
        `${path} length is invalid.`,
        path
      );
    }
    if (Object.keys(arr).length < len) {
      throw new KiteError(
        'KITE_CONTRACT_INVALID',
        `${path} must not be sparse.`,
        path
      );
    }
    const out: unknown[] = [];
    for (let i = 0; i < len; i += 1) {
      if (!REFLECT_APPLY(HAS_OWN, arr, [i])) {
        throw new KiteError(
          'KITE_CONTRACT_INVALID',
          `${path} must not be sparse.`,
          path
        );
      }
      out.push(arr[i]);
      if (arr.length !== len) {
        throw new KiteError(
          'KITE_CONTRACT_INVALID',
          `${path} length mutated during traversal.`,
          path
        );
      }
    }
    return out;
  } catch (error) {
    if (error instanceof KiteError) throw error;
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      `Unable to read ${path}.`,
      path
    );
  }
}

function readStringArray(value: unknown, path: string): string[] {
  const items = readDenseArray(value, path);
  const out: string[] = [];
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    if (typeof item !== 'string') {
      throw new KiteError(
        'KITE_CONTRACT_INVALID',
        `${path}[${i}] must be a string.`,
        `${path}[${i}]`
      );
    }
    out.push(item);
  }
  return out;
}

function snapshotWorld(world: KiteWorld): KiteWorld {
  if (!isPlainRecord(world)) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'KITE world must be a plain object.',
      'world'
    );
  }
  const format = readOwnField(world, 'format', 'world.format');
  const question = readOwnField(world, 'question', 'world.question');
  const asOf = readOwnField(world, 'asOf', 'world.asOf');
  const stateRoot = readOwnField(world, 'stateRoot', 'world.stateRoot');
  const semanticRoot = readOwnField(
    world,
    'semanticRoot',
    'world.semanticRoot'
  );
  const rawObligations = readDenseArray(
    readOwnField(world, 'obligations', 'world.obligations'),
    'world.obligations'
  );
  const obligations = rawObligations.map((entry, idx) => {
    const entryPath = `world.obligations[${idx}]`;
    if (!isPlainRecord(entry)) {
      throw new KiteError(
        'KITE_CONTRACT_INVALID',
        `${entryPath} must be a plain object.`,
        entryPath
      );
    }
    const id = readOwnField(entry, 'id', `${entryPath}.id`);
    const kind = readOwnField(entry, 'kind', `${entryPath}.kind`);
    const met = readOwnField(entry, 'met', `${entryPath}.met`);
    const hitIds = readStringArray(
      readOwnField(entry, 'hitIds', `${entryPath}.hitIds`),
      `${entryPath}.hitIds`
    );
    const sources = readStringArray(
      readOwnField(entry, 'sources', `${entryPath}.sources`),
      `${entryPath}.sources`
    );
    if (
      typeof id !== 'string' ||
      typeof kind !== 'string' ||
      typeof met !== 'boolean'
    ) {
      throw new KiteError(
        'KITE_CONTRACT_INVALID',
        `${entryPath} fields are invalid.`,
        entryPath
      );
    }
    return {
      id,
      kind: kind as KiteWorld['obligations'][number]['kind'],
      met,
      hitIds,
      sources,
    };
  });

  const rawRules = readOwnField(world, 'rules', 'world.rules');
  if (!isPlainRecord(rawRules)) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'world.rules must be a plain object.',
      'world.rules'
    );
  }
  const rulesFormat = readOwnField(rawRules, 'format', 'world.rules.format');
  const proposition = readOwnField(
    rawRules,
    'proposition',
    'world.rules.proposition'
  );
  const support = readStringArray(
    readOwnField(rawRules, 'support', 'world.rules.support'),
    'world.rules.support'
  );
  const oppose = readStringArray(
    readOwnField(rawRules, 'oppose', 'world.rules.oppose'),
    'world.rules.oppose'
  );
  const require = readStringArray(
    readOwnField(rawRules, 'require', 'world.rules.require'),
    'world.rules.require'
  );
  const conflicts = readDenseArray(
    readOwnField(rawRules, 'conflicts', 'world.rules.conflicts'),
    'world.rules.conflicts'
  ).map((pair, idx) => {
    const p = `world.rules.conflicts[${idx}]`;
    if (!isPlainRecord(pair)) {
      throw new KiteError(
        'KITE_CONTRACT_INVALID',
        `${p} must be a plain object.`,
        p
      );
    }
    const left = readOwnField(pair, 'left', `${p}.left`);
    const right = readOwnField(pair, 'right', `${p}.right`);
    if (typeof left !== 'string' || typeof right !== 'string') {
      throw new KiteError(
        'KITE_CONTRACT_INVALID',
        `${p} must have string left and right.`,
        p
      );
    }
    return { left, right };
  });
  const rulesCompleteness = readDenseArray(
    readOwnField(rawRules, 'completeness', 'world.rules.completeness'),
    'world.rules.completeness'
  ).map((rule, idx) => {
    const p = `world.rules.completeness[${idx}]`;
    if (!isPlainRecord(rule)) {
      throw new KiteError(
        'KITE_CONTRACT_INVALID',
        `${p} must be a plain object.`,
        p
      );
    }
    const id = readOwnField(rule, 'id', `${p}.id`);
    const collection = readOwnField(rule, 'collection', `${p}.collection`);
    const obligationId = readOwnField(
      rule,
      'obligationId',
      `${p}.obligationId`
    );
    if (
      typeof id !== 'string' ||
      typeof collection !== 'string' ||
      typeof obligationId !== 'string'
    ) {
      throw new KiteError(
        'KITE_CONTRACT_INVALID',
        `${p} fields must be strings.`,
        p
      );
    }
    return { id, collection, obligationId };
  });

  const rawCompleteness = readOwnField(
    world,
    'completeness',
    'world.completeness'
  );
  if (!isPlainRecord(rawCompleteness)) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'world.completeness must be a plain object.',
      'world.completeness'
    );
  }
  const completenessFormat = readOwnField(
    rawCompleteness,
    'format',
    'world.completeness.format'
  );
  const declarations = readDenseArray(
    readOwnField(
      rawCompleteness,
      'declarations',
      'world.completeness.declarations'
    ),
    'world.completeness.declarations'
  ).map((decl, idx) => {
    const p = `world.completeness.declarations[${idx}]`;
    if (!isPlainRecord(decl)) {
      throw new KiteError(
        'KITE_CONTRACT_INVALID',
        `${p} must be a plain object.`,
        p
      );
    }
    const id = readOwnField(decl, 'id', `${p}.id`);
    const collection = readOwnField(decl, 'collection', `${p}.collection`);
    const signed = readOwnField(decl, 'signed', `${p}.signed`);
    return {
      id: typeof id === 'string' ? id : '',
      collection: typeof collection === 'string' ? collection : '',
      signed: signed as true,
    };
  });

  const changes = readDenseArray(
    readOwnField(world, 'changes', 'world.changes'),
    'world.changes'
  ).map((change, idx) => {
    const p = `world.changes[${idx}]`;
    if (!isPlainRecord(change)) {
      throw new KiteError(
        'KITE_CONTRACT_INVALID',
        `${p} must be a plain object.`,
        p
      );
    }
    const id = readOwnField(change, 'id', `${p}.id`);
    const kind = readOwnField(change, 'kind', `${p}.kind`);
    const obligationId = readOwnField(
      change,
      'obligationId',
      `${p}.obligationId`
    );
    if (
      typeof id !== 'string' ||
      typeof kind !== 'string' ||
      typeof obligationId !== 'string'
    ) {
      throw new KiteError(
        'KITE_CONTRACT_INVALID',
        `${p} fields must be strings.`,
        p
      );
    }
    return {
      id,
      kind: kind as KiteWorld['changes'][number]['kind'],
      obligationId,
    };
  });

  const rawBounds = readOwnField(world, 'bounds', 'world.bounds');
  if (!isPlainRecord(rawBounds)) {
    throw new KiteError(
      'BOUND_EXCEEDED',
      'world.bounds must be a plain object.',
      'bounds'
    );
  }
  const maxGraphNodes = readOwnField(
    rawBounds,
    'maxGraphNodes',
    'bounds.maxGraphNodes'
  ) as number;
  const maxVariants = readOwnField(
    rawBounds,
    'maxVariants',
    'bounds.maxVariants'
  ) as number;
  const maxCounterfactualChanges = readOwnField(
    rawBounds,
    'maxCounterfactualChanges',
    'bounds.maxCounterfactualChanges'
  ) as number;
  const maxRetrievals = readOwnField(
    rawBounds,
    'maxRetrievals',
    'bounds.maxRetrievals'
  ) as number;

  return {
    format: format as KiteWorld['format'],
    question: question as string,
    asOf: asOf as string | null,
    stateRoot: stateRoot as string,
    semanticRoot: semanticRoot as string | null,
    obligations,
    rules: {
      format: rulesFormat as KiteWorld['rules']['format'],
      proposition: proposition as string,
      support,
      oppose,
      require,
      conflicts,
      completeness: rulesCompleteness,
    },
    completeness: {
      format: completenessFormat as KiteWorld['completeness']['format'],
      declarations,
    },
    changes,
    bounds: {
      maxGraphNodes,
      maxVariants,
      maxCounterfactualChanges,
      maxRetrievals,
    },
  };
}

const SCOPE: Record<
  KiteWorldLabel,
  Exclude<KiteVerdict, 'BOUND_EXCEEDED'>
> = Object.freeze(
  Object.assign(Object.create(null), {
    SUPPORTED_CLOSED: 'WARRANTED_IN_SCOPE',
    REFUTED: 'REFUTED_IN_SCOPE',
    SUPPORTED_OPEN_WORLD: 'SUPPORTED_OPEN_WORLD',
    CONFLICTED: 'CONFLICTED',
    UNDERDETERMINED: 'UNDERDETERMINED',
  })
);

function signedCompletenessOf(world: KiteWorld): KiteWorld['completeness'] {
  const ruleCollections = new Map(
    world.rules.completeness.map((rule) => [rule.id, rule.collection])
  );
  return {
    ...world.completeness,
    declarations: world.completeness.declarations.filter(
      (item) =>
        Boolean(item) &&
        REFLECT_APPLY(HAS_OWN, item, ['signed']) &&
        item.signed === true &&
        REFLECT_APPLY(HAS_OWN, item, ['collection']) &&
        REFLECT_APPLY(HAS_OWN, item, ['id']) &&
        ruleCollections.get(item.id) === item.collection
    ),
  };
}

function setHas(set: ReadonlySet<string>, value: string): boolean {
  try {
    return REFLECT_APPLY(SET_HAS, set, [value]);
  } catch {
    throw new KiteError('KITE_CONTRACT_INVALID', 'met must be a Set.', 'met');
  }
}

export function labelKiteWorld(
  met: ReadonlySet<string>,
  world: KiteWorld
): KiteWorldLabel {
  if (!met || typeof met !== 'object') {
    throw new KiteError('KITE_CONTRACT_INVALID', 'met must be a Set.', 'met');
  }
  // Probe Set internal slot upfront so empty-rule worlds still reject non-Set inputs.
  setHas(met, '');
  const snapped = snapshotWorld(world);
  return labelKiteWorldSnapped(met, snapped);
}

function labelKiteWorldSnapped(
  met: ReadonlySet<string>,
  world: KiteWorld
): KiteWorldLabel {
  const support = world.rules.support.filter((id) => setHas(met, id));
  const oppose = world.rules.oppose.filter((id) => setHas(met, id));
  const unmet = new Set(
    world.obligations
      .filter((item) => !setHas(met, item.id))
      .map((item) => item.id)
  );
  const signedCompleteness = signedCompletenessOf(world);
  const covered = new Set(
    coveredObligationIds(world.rules.completeness, signedCompleteness, unmet)
  );
  const openRequire = openRequirementIds(world.rules.require, met, covered);
  if (oppose.length > 0 && support.length === 0) return 'REFUTED';
  if (openRequire.length > 0) return 'UNDERDETERMINED';
  const paired = world.rules.conflicts.some(
    (pair) => setHas(met, pair.left) && setHas(met, pair.right)
  );
  if ((support.length > 0 && oppose.length > 0) || paired) return 'CONFLICTED';
  const knownAbsent = world.rules.require.filter(
    (id) => !setHas(met, id) && covered.has(id)
  );
  if (knownAbsent.length > 0) return 'REFUTED';
  if (
    support.length > 0 &&
    completenessGapIds(world.rules.completeness, signedCompleteness).length > 0
  ) {
    return 'SUPPORTED_OPEN_WORLD';
  }
  if (support.length > 0) return 'SUPPORTED_CLOSED';
  return 'UNDERDETERMINED';
}

export function deriveKiteWorld(world: KiteWorld): KiteDerivation {
  const snapped = snapshotWorld(world);
  const obligationIds = snapped.obligations.map((item) => item.id).sort();
  const sourcePartitions = [
    ...new Set(
      snapped.obligations
        .filter((item) => item.met)
        .flatMap((item) => item.sources)
    ),
  ].sort();
  const collections = negativeCollections(snapped.rules.completeness);
  const { maxVariants, maxCounterfactualChanges } = snapped.bounds;
  if (
    typeof maxVariants !== 'number' ||
    !Number.isSafeInteger(maxVariants) ||
    maxVariants < 0 ||
    Object.is(maxVariants, -0) ||
    typeof maxCounterfactualChanges !== 'number' ||
    !Number.isSafeInteger(maxCounterfactualChanges) ||
    maxCounterfactualChanges < 0 ||
    Object.is(maxCounterfactualChanges, -0)
  ) {
    throw new KiteError(
      'BOUND_EXCEEDED',
      'KITE bounds maxVariants and maxCounterfactualChanges must be non-negative safe integers.',
      'bounds'
    );
  }
  let exceedsBound = false;
  try {
    exceedsBound =
      subsetCount(snapped.changes.length, maxCounterfactualChanges) >
      maxVariants;
  } catch (error) {
    if (error instanceof KiteError && error.code === 'BOUND_EXCEEDED') {
      exceedsBound = true;
    } else {
      throw error;
    }
  }
  if (exceedsBound) {
    return {
      verdict: 'BOUND_EXCEEDED',
      baseWorld: null,
      agrees: false,
      witness: null,
      worldsChecked: 0,
      worlds: [],
      invarianceRoot: null,
      negativeCollections: collections,
      obligationIds,
      sourcePartitions,
      variantsChecked: 0,
      counterfactualChanges: 0,
    };
  }
  const base = new Map(snapped.obligations.map((item) => [item.id, item.met]));
  const worlds: KiteWorldStep[] = [];
  const limit = Math.min(maxCounterfactualChanges, snapped.changes.length);
  for (let size = 0; size <= limit; size += 1) {
    for (const subset of combinations(snapped.changes, size)) {
      const met = applyChanges(base, subset);
      worlds.push({
        changeIds: subset.map((change) => change.id),
        label: labelKiteWorldSnapped(new Set(metIds(met)), snapped),
      });
    }
  }
  const baseWorld = worlds[0]?.label ?? 'UNDERDETERMINED';
  const agrees = worlds.every((step) => step.label === baseWorld);
  const flip = worlds.find((step) => step.label !== baseWorld);
  const witness = flip ? flip.changeIds : null;
  const verdict = scopeVerdict(baseWorld, agrees);
  return {
    verdict,
    baseWorld,
    agrees,
    witness,
    worldsChecked: worlds.length,
    worlds,
    invarianceRoot: invarianceRoot(snapped),
    negativeCollections: collections,
    obligationIds,
    sourcePartitions,
    variantsChecked: worlds.length,
    counterfactualChanges: witness ? witness.length : 0,
  };
}

export function isKiteVerdict(value: unknown): value is KiteVerdict {
  return (
    typeof value === 'string' &&
    (KITE_VERDICTS as readonly string[]).includes(value)
  );
}

function scopeVerdict(
  base: KiteWorldLabel,
  agrees: boolean
): Exclude<KiteVerdict, 'BOUND_EXCEEDED'> {
  if (agrees && base === 'SUPPORTED_CLOSED') return 'WARRANTED_IN_SCOPE';
  if (agrees && base === 'REFUTED') return 'REFUTED_IN_SCOPE';
  if (!agrees && base === 'SUPPORTED_CLOSED') return 'SUPPORTED_OPEN_WORLD';
  if (!agrees && base === 'REFUTED') return 'UNDERDETERMINED';
  return SCOPE[base];
}

function metIds(met: ReadonlyMap<string, boolean>): string[] {
  return [...met.entries()]
    .filter((entry) => entry[1])
    .map((entry) => entry[0]);
}
