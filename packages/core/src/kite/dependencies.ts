import { KiteError } from './errors.js';
import type { KiteDependencies, KiteDerivation } from './types.js';

const hasOwn = Object.prototype.hasOwnProperty;
const reflectApply = Reflect.apply;
const MAX_DEPENDENCY_LIST_LENGTH = 1_000_000;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}

function readOwnDescriptorValue(
  target: object,
  key: string,
  errorMessage: string,
  path: string
): { found: false } | { found: true; value: unknown } {
  let desc: PropertyDescriptor | undefined;
  try {
    desc = Object.getOwnPropertyDescriptor(target, key);
  } catch {
    throw new KiteError('KITE_GRAPH_INVALID', errorMessage, path);
  }
  if (!desc) {
    return { found: false };
  }
  if (reflectApply(hasOwn, desc, ['value'])) {
    return { found: true, value: desc.value };
  }
  const getter = reflectApply(hasOwn, desc, ['get']) ? desc.get : undefined;
  if (typeof getter === 'function') {
    try {
      return { found: true, value: reflectApply(getter, target, []) };
    } catch {
      throw new KiteError('KITE_GRAPH_INVALID', errorMessage, path);
    }
  }
  return { found: true, value: undefined };
}

function readValidatedArrayLength(
  value: unknown[],
  key: 'obligationIds' | 'sourcePartitions' | 'negativeCollections'
): number {
  let raw: unknown;
  try {
    raw = value.length;
  } catch {
    throw new KiteError(
      'KITE_GRAPH_INVALID',
      `Derivation ${key} array length is invalid.`,
      `derivation.${key}`
    );
  }
  if (
    typeof raw !== 'number' ||
    !Number.isSafeInteger(raw) ||
    raw < 0 ||
    Object.is(raw, -0) ||
    raw > MAX_DEPENDENCY_LIST_LENGTH
  ) {
    throw new KiteError(
      'KITE_GRAPH_INVALID',
      `Derivation ${key} array length is invalid.`,
      `derivation.${key}`
    );
  }
  return raw;
}

function ownStringList(
  record: Record<string, unknown>,
  key: 'obligationIds' | 'sourcePartitions' | 'negativeCollections'
): string[] {
  const fieldPath = `derivation.${key}`;
  const field = readOwnDescriptorValue(
    record,
    key,
    `Derivation ${key} could not be read.`,
    fieldPath
  );
  if (!field.found) {
    throw new KiteError(
      'KITE_GRAPH_INVALID',
      `Derivation must have own ${key} array.`,
      fieldPath
    );
  }
  const value = field.value;
  let isArray = false;
  try {
    isArray = Array.isArray(value);
  } catch {
    throw new KiteError(
      'KITE_GRAPH_INVALID',
      `Derivation ${key} must be an array.`,
      fieldPath
    );
  }
  if (!isArray) {
    throw new KiteError(
      'KITE_GRAPH_INVALID',
      `Derivation ${key} must be an array.`,
      fieldPath
    );
  }
  const list = value as unknown[];
  const len = readValidatedArrayLength(list, key);
  const out: string[] = [];
  for (let i = 0; i < len; i += 1) {
    if (readValidatedArrayLength(list, key) !== len) {
      throw new KiteError(
        'KITE_GRAPH_INVALID',
        `Derivation ${key} array length changed during validation.`,
        fieldPath
      );
    }
    const itemPath = `derivation.${key}.${i}`;
    const entry = readOwnDescriptorValue(
      list,
      String(i),
      `Derivation ${key}[${i}] could not be read.`,
      itemPath
    );
    if (!entry.found) {
      throw new KiteError(
        'KITE_GRAPH_INVALID',
        `Derivation ${key}[${i}] must not be a sparse hole.`,
        itemPath
      );
    }
    if (readValidatedArrayLength(list, key) !== len) {
      throw new KiteError(
        'KITE_GRAPH_INVALID',
        `Derivation ${key} array length changed during validation.`,
        fieldPath
      );
    }
    if (typeof entry.value !== 'string') {
      throw new KiteError(
        'KITE_GRAPH_INVALID',
        `Derivation ${key}[${i}] must be a string.`,
        itemPath
      );
    }
    out.push(entry.value);
  }
  if (readValidatedArrayLength(list, key) !== len) {
    throw new KiteError(
      'KITE_GRAPH_INVALID',
      `Derivation ${key} array length changed during validation.`,
      fieldPath
    );
  }
  return out;
}

export function dependenciesFromDerivation(
  derivation: KiteDerivation
): KiteDependencies {
  if (!isPlainObject(derivation)) {
    throw new KiteError(
      'KITE_GRAPH_INVALID',
      'Derivation must be a plain object.',
      'derivation'
    );
  }
  const record = derivation as Record<string, unknown>;
  return {
    obligationIds: ownStringList(record, 'obligationIds'),
    sourcePartitions: ownStringList(record, 'sourcePartitions'),
    negativeCollections: ownStringList(record, 'negativeCollections'),
  };
}
