import { KiteError } from './errors.js';
import type { KiteDependencies, KiteDerivation } from './types.js';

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
  const out: string[] = [];
  for (let i = 0; i < value.length; i += 1) {
    if (!Object.prototype.hasOwnProperty.call(value, i)) {
      throw new KiteError(
        'KITE_GRAPH_INVALID',
        `Derivation ${key}[${i}] must not be a sparse hole.`,
        `derivation.${key}.${i}`
      );
    }
    const item = value[i];
    if (typeof item !== 'string') {
      throw new KiteError(
        'KITE_GRAPH_INVALID',
        `Derivation ${key}[${i}] must be a string.`,
        `derivation.${key}.${i}`
      );
    }
    out.push(item);
  }
  return out;
}

export function dependenciesFromDerivation(
  derivation: KiteDerivation
): KiteDependencies {
  if (!derivation || typeof derivation !== 'object' || Array.isArray(derivation)) {
    throw new KiteError(
      'KITE_GRAPH_INVALID',
      'Derivation must be an object.',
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
