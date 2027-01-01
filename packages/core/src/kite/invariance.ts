import {
  canonicalCbor,
  digestDomain,
  type CborValue,
} from '../knowledge_image_v5.js';
import { hasBuiltInSlot } from '../utils/builtin_slots.js';
import { KiteError } from './errors.js';
import type { KiteWorld } from './types.js';

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJECT_TO_STRING = Object.prototype.toString;
const ERROR_IS_ERROR = (
  Error as unknown as { isError?: (value: unknown) => boolean }
).isError;

function hasOwn(record: object, key: PropertyKey): boolean {
  return HAS_OWN.call(record, key);
}

function hasErrorBrand(value: object): boolean {
  if (typeof ERROR_IS_ERROR === 'function') {
    return ERROR_IS_ERROR(value);
  }
  if (hasOwn(value, Symbol.toStringTag)) return false;
  const proto = Object.getPrototypeOf(value);
  if (
    proto !== null &&
    proto !== Object.prototype &&
    Symbol.toStringTag in value
  ) {
    return false;
  }
  try {
    return OBJECT_TO_STRING.call(value) === '[object Error]';
  } catch {
    return true;
  }
}

function hasExoticBrand(value: object): boolean {
  if (hasOwn(value, Symbol.toStringTag)) return true;
  if (hasErrorBrand(value)) return true;
  try {
    if (OBJECT_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  return hasBuiltInSlot(value);
}

function assertRecord(value: unknown, path: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new KiteError('KITE_GRAPH_INVALID', `${path} must be an object.`, path);
  }
  const proto = Object.getPrototypeOf(value);
  if ((proto !== Object.prototype && proto !== null) || hasExoticBrand(value)) {
    throw new KiteError(
      'KITE_GRAPH_INVALID',
      `${path} must be a plain object.`,
      path
    );
  }
  return value as Record<string, unknown>;
}

function ownField(record: Record<string, unknown>, key: string, path: string): unknown {
  try {
    if (!hasOwn(record, key)) {
      throw new KiteError(
        'KITE_GRAPH_INVALID',
        `${path} must be an own property.`,
        path
      );
    }
    return record[key];
  } catch (error) {
    if (error instanceof KiteError) throw error;
    throw new KiteError(
      'KITE_GRAPH_INVALID',
      `${path} could not be read.`,
      path,
      error
    );
  }
}

function hasLoneSurrogate(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      if (i + 1 >= value.length) return true;
      const next = value.charCodeAt(i + 1);
      if (next < 0xdc00 || next > 0xdfff) return true;
      i += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true;
    }
  }
  return false;
}

function assertString(value: unknown, path: string): string {
  if (typeof value !== 'string') {
    throw new KiteError('KITE_GRAPH_INVALID', `${path} must be a string.`, path);
  }
  if (value.includes('\u0000') || hasLoneSurrogate(value)) {
    throw new KiteError(
      'KITE_GRAPH_INVALID',
      `${path} must not contain NUL bytes or lone surrogates.`,
      path
    );
  }
  return value;
}

function assertNullableString(value: unknown, path: string): string | null {
  if (value === null) {
    return null;
  }
  if (typeof value !== 'string') {
    throw new KiteError(
      'KITE_GRAPH_INVALID',
      `${path} must be a string or null.`,
      path
    );
  }
  return assertString(value, path);
}

function assertBoolean(value: unknown, path: string): boolean {
  if (typeof value !== 'boolean') {
    throw new KiteError(
      'KITE_GRAPH_INVALID',
      `${path} must be a boolean.`,
      path
    );
  }
  return value;
}

function assertBoundInt(value: unknown, path: string): number {
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    Object.is(value, -0) ||
    value < 0
  ) {
    throw new KiteError(
      'KITE_GRAPH_INVALID',
      `${path} must be a non-negative safe integer.`,
      path
    );
  }
  return value;
}

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function compareStringArrays(a: readonly string[], b: readonly string[]): number {
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    const cmp = compareStrings(a[i], b[i]);
    if (cmp !== 0) return cmp;
  }
  return a.length < b.length ? -1 : a.length > b.length ? 1 : 0;
}

function assertDenseArray(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value)) {
    throw new KiteError('KITE_GRAPH_INVALID', `${path} must be an array.`, path);
  }
  const length = value.length;
  const snapshot = new Array<unknown>(length);
  for (let i = 0; i < length; i += 1) {
    if (value.length !== length) {
      throw new KiteError(
        'KITE_GRAPH_INVALID',
        `${path} array length changed during validation.`,
        path
      );
    }
    if (!hasOwn(value, i)) {
      throw new KiteError(
        'KITE_GRAPH_INVALID',
        `${path}[${i}] must not be a sparse hole.`,
        `${path}.${i}`
      );
    }
    snapshot[i] = value[i];
    if (value.length !== length) {
      throw new KiteError(
        'KITE_GRAPH_INVALID',
        `${path} array length changed during validation.`,
        path
      );
    }
  }
  if (value.length !== length) {
    throw new KiteError(
      'KITE_GRAPH_INVALID',
      `${path} array length changed during validation.`,
      path
    );
  }
  return snapshot;
}

function assertStringList(value: unknown, path: string): string[] {
  guardArray(value, path);
  return assertDenseArray(value, path).map((item, i) =>
    assertString(item, `${path}.${i}`)
  );
}

/**
 * InvarianceRoot commits the KITE inputs beside stateRoot.
 * It does not replace stateRoot or KARRoot.
 */
export function invarianceRoot(world: KiteWorld): string {
  return digestDomain('kite-invariance', canonicalCbor(invarianceValue(world)));
}

export function invarianceValue(world: KiteWorld): CborValue {
  const w = assertRecord(world, 'world');
  const boundsRecord = assertRecord(ownField(w, 'bounds', 'world.bounds'), 'world.bounds');
  const completenessRecord = assertRecord(
    ownField(w, 'completeness', 'world.completeness'),
    'world.completeness'
  );
  const rulesRecord = assertRecord(ownField(w, 'rules', 'world.rules'), 'world.rules');

  const rawObligations = assertDenseArray(
    guardArray(ownField(w, 'obligations', 'world.obligations'), 'world.obligations'),
    'world.obligations'
  ).map((raw, i) => {
    const p = `world.obligations.${i}`;
    const item = assertRecord(raw, p);
    return {
      hitIds: assertStringList(ownField(item, 'hitIds', `${p}.hitIds`), `${p}.hitIds`),
      id: assertString(ownField(item, 'id', `${p}.id`), `${p}.id`),
      kind: assertString(ownField(item, 'kind', `${p}.kind`), `${p}.kind`),
      met: assertBoolean(ownField(item, 'met', `${p}.met`), `${p}.met`),
      sources: assertStringList(
        ownField(item, 'sources', `${p}.sources`),
        `${p}.sources`
      ).sort(compareStrings),
    };
  });
  rawObligations.sort(
    (a, b) =>
      compareStrings(a.id, b.id) ||
      compareStrings(a.kind, b.kind) ||
      (a.met === b.met ? 0 : a.met ? 1 : -1) ||
      compareStringArrays(a.sources, b.sources) ||
      compareStringArrays(a.hitIds, b.hitIds)
  );

  const changes = assertDenseArray(
    guardArray(ownField(w, 'changes', 'world.changes'), 'world.changes'),
    'world.changes'
  ).map(
    (raw, i) => {
      const p = `world.changes.${i}`;
      const change = assertRecord(raw, p);
      return {
        id: assertString(ownField(change, 'id', `${p}.id`), `${p}.id`),
        kind: assertString(ownField(change, 'kind', `${p}.kind`), `${p}.kind`),
        obligationId: assertString(
          ownField(change, 'obligationId', `${p}.obligationId`),
          `${p}.obligationId`
        ),
      };
    }
  );

  const completeness = assertDenseArray(
    guardArray(
      ownField(completenessRecord, 'declarations', 'world.completeness.declarations'),
      'world.completeness.declarations'
    ),
    'world.completeness.declarations'
  ).map((raw, i) => {
    const p = `world.completeness.declarations.${i}`;
    const item = assertRecord(raw, p);
    return {
      collection: assertString(
        ownField(item, 'collection', `${p}.collection`),
        `${p}.collection`
      ),
      id: assertString(ownField(item, 'id', `${p}.id`), `${p}.id`),
      signed: assertBoolean(ownField(item, 'signed', `${p}.signed`), `${p}.signed`),
    };
  });
  completeness.sort(
    (a, b) =>
      compareStrings(a.id, b.id) ||
      compareStrings(a.collection, b.collection) ||
      (a.signed === b.signed ? 0 : a.signed ? 1 : -1)
  );

  const rulesCompleteness = assertDenseArray(
    guardArray(
      ownField(rulesRecord, 'completeness', 'world.rules.completeness'),
      'world.rules.completeness'
    ),
    'world.rules.completeness'
  ).map((raw, i) => {
    const p = `world.rules.completeness.${i}`;
    const rule = assertRecord(raw, p);
    return {
      collection: assertString(
        ownField(rule, 'collection', `${p}.collection`),
        `${p}.collection`
      ),
      id: assertString(ownField(rule, 'id', `${p}.id`), `${p}.id`),
      obligationId: assertString(
        ownField(rule, 'obligationId', `${p}.obligationId`),
        `${p}.obligationId`
      ),
    };
  });
  rulesCompleteness.sort(
    (a, b) =>
      compareStrings(a.id, b.id) ||
      compareStrings(a.collection, b.collection) ||
      compareStrings(a.obligationId, b.obligationId)
  );

  const rulesConflicts = assertDenseArray(
    guardArray(
      ownField(rulesRecord, 'conflicts', 'world.rules.conflicts'),
      'world.rules.conflicts'
    ),
    'world.rules.conflicts'
  ).map((raw, i) => {
    const p = `world.rules.conflicts.${i}`;
    const pair = assertRecord(raw, p);
    return {
      left: assertString(ownField(pair, 'left', `${p}.left`), `${p}.left`),
      right: assertString(ownField(pair, 'right', `${p}.right`), `${p}.right`),
    };
  });
  rulesConflicts.sort(
    (a, b) => compareStrings(a.left, b.left) || compareStrings(a.right, b.right)
  );

  return {
    asOf: assertNullableString(ownField(w, 'asOf', 'world.asOf'), 'world.asOf'),
    bounds: {
      maxCounterfactualChanges: assertBoundInt(
        ownField(boundsRecord, 'maxCounterfactualChanges', 'world.bounds.maxCounterfactualChanges'),
        'world.bounds.maxCounterfactualChanges'
      ),
      maxGraphNodes: assertBoundInt(
        ownField(boundsRecord, 'maxGraphNodes', 'world.bounds.maxGraphNodes'),
        'world.bounds.maxGraphNodes'
      ),
      maxRetrievals: assertBoundInt(
        ownField(boundsRecord, 'maxRetrievals', 'world.bounds.maxRetrievals'),
        'world.bounds.maxRetrievals'
      ),
      maxVariants: assertBoundInt(
        ownField(boundsRecord, 'maxVariants', 'world.bounds.maxVariants'),
        'world.bounds.maxVariants'
      ),
    },
    changes,
    completeness,
    format: assertString(ownField(w, 'format', 'world.format'), 'world.format'),
    obligations: rawObligations,
    question: assertString(ownField(w, 'question', 'world.question'), 'world.question'),
    rules: {
      completeness: rulesCompleteness,
      conflicts: rulesConflicts,
      format: assertString(ownField(rulesRecord, 'format', 'world.rules.format'), 'world.rules.format'),
      oppose: assertStringList(ownField(rulesRecord, 'oppose', 'world.rules.oppose'), 'world.rules.oppose').sort(
        compareStrings
      ),
      proposition: assertString(
        ownField(rulesRecord, 'proposition', 'world.rules.proposition'),
        'world.rules.proposition'
      ),
      require: assertStringList(ownField(rulesRecord, 'require', 'world.rules.require'), 'world.rules.require').sort(
        compareStrings
      ),
      support: assertStringList(ownField(rulesRecord, 'support', 'world.rules.support'), 'world.rules.support').sort(
        compareStrings
      ),
    },
    semanticRoot: assertNullableString(
      ownField(w, 'semanticRoot', 'world.semanticRoot'),
      'world.semanticRoot'
    ),
    stateRoot: assertString(ownField(w, 'stateRoot', 'world.stateRoot'), 'world.stateRoot'),
  };
}

function guardArray(value: unknown, path: string): unknown {
  if (!Array.isArray(value)) return value;
  let len: number;
  try {
    len = value.length;
    if (
      typeof len !== 'number' ||
      !Number.isSafeInteger(len) ||
      len < 0 ||
      Object.is(len, -0)
    ) {
      throw new KiteError(
        'KITE_GRAPH_INVALID',
        `${path} length must be a non-negative safe integer.`,
        path
      );
    }
    if (len > 10_000 && Object.keys(value).length < len) {
      throw new KiteError(
        'KITE_GRAPH_INVALID',
        `${path}[0] must not be a sparse hole.`,
        `${path}.0`
      );
    }
  } catch (error) {
    if (error instanceof KiteError) throw error;
    throw new KiteError(
      'KITE_GRAPH_INVALID',
      `${path} could not be inspected.`,
      path,
      error
    );
  }
  return value;
}
