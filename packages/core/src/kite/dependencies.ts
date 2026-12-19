import { KiteError } from './errors.js';
import type { KiteDependencies, KiteDerivation } from './types.js';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function ownStringList(
  record: Record<string, unknown>,
  key: 'obligationIds' | 'sourcePartitions' | 'negativeCollections'
): string[] {
  if (!Object.prototype.hasOwnProperty.call(record, key)) {
    throw new KiteError(
      'KITE_GRAPH_INVALID',
      `Derivation must have own ${key} array.`,
      `derivation.${key}`
    );
  }
  const value = record[key];
  if (!Array.isArray(value)) {
    throw new KiteError(
      'KITE_GRAPH_INVALID',
      `Derivation ${key} must be an array.`,
      `derivation.${key}`
    );
  }
  const len = value.length;
  const out: string[] = [];
  for (let i = 0; i < len; i += 1) {
    if (value.length !== len) {
      throw new KiteError(
        'KITE_GRAPH_INVALID',
        `Derivation ${key} array length changed during validation.`,
        `derivation.${key}`
      );
    }
    if (!Object.prototype.hasOwnProperty.call(value, i)) {
      throw new KiteError(
        'KITE_GRAPH_INVALID',
        `Derivation ${key}[${i}] must not be a sparse hole.`,
        `derivation.${key}.${i}`
      );
    }
    const item = value[i];
    if (value.length !== len) {
      throw new KiteError(
        'KITE_GRAPH_INVALID',
        `Derivation ${key} array length changed during validation.`,
        `derivation.${key}`
      );
    }
    if (typeof item !== 'string') {
      throw new KiteError(
        'KITE_GRAPH_INVALID',
        `Derivation ${key}[${i}] must be a string.`,
        `derivation.${key}.${i}`
      );
    }
    out.push(item);
  }
  if (value.length !== len) {
    throw new KiteError(
      'KITE_GRAPH_INVALID',
      `Derivation ${key} array length changed during validation.`,
      `derivation.${key}`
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
