import { KiteError } from './errors.js';
import type { KiteDependencies, KiteDerivation } from './types.js';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function hasLoneSurrogate(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < value.length ? value.charCodeAt(i + 1) : 0;
      if (next < 0xdc00 || next > 0xdfff) return true;
      i += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true;
    }
  }
  return false;
}

function ownStringList(
  record: Record<string, unknown>,
  key: 'obligationIds' | 'sourcePartitions' | 'negativeCollections'
): string[] {
  let value: unknown;
  try {
    if (!Object.prototype.hasOwnProperty.call(record, key)) {
      throw new KiteError(
        'KITE_GRAPH_INVALID',
        `Derivation must have own ${key} array.`,
        `derivation.${key}`
      );
    }
    value = record[key];
  } catch (error) {
    if (error instanceof KiteError) throw error;
    throw new KiteError(
      'KITE_GRAPH_INVALID',
      `Derivation ${key} could not be read.`,
      `derivation.${key}`,
      error
    );
  }
  if (!Array.isArray(value)) {
    throw new KiteError(
      'KITE_GRAPH_INVALID',
      `Derivation ${key} must be an array.`,
      `derivation.${key}`
    );
  }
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
        `Derivation ${key} length is invalid.`,
        `derivation.${key}`
      );
    }
    if (len > 10_000 && Object.keys(value).length < len) {
      throw new KiteError(
        'KITE_GRAPH_INVALID',
        `Derivation ${key}[0] must not be a sparse hole.`,
        `derivation.${key}.0`
      );
    }
  } catch (error) {
    if (error instanceof KiteError) throw error;
    throw new KiteError(
      'KITE_GRAPH_INVALID',
      `Derivation ${key} length could not be read.`,
      `derivation.${key}`,
      error
    );
  }
  const out: string[] = [];
  for (let i = 0; i < len; i += 1) {
    let item: unknown;
    try {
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
      item = value[i];
      if (value.length !== len) {
        throw new KiteError(
          'KITE_GRAPH_INVALID',
          `Derivation ${key} array length changed during validation.`,
          `derivation.${key}`
        );
      }
    } catch (error) {
      if (error instanceof KiteError) throw error;
      throw new KiteError(
        'KITE_GRAPH_INVALID',
        `Derivation ${key}[${i}] could not be read.`,
        `derivation.${key}.${i}`,
        error
      );
    }
    if (
      typeof item !== 'string' ||
      item.includes('\u0000') ||
      hasLoneSurrogate(item)
    ) {
      throw new KiteError(
        'KITE_GRAPH_INVALID',
        `Derivation ${key}[${i}] must be a valid UTF-16 string without NUL bytes.`,
        `derivation.${key}.${i}`
      );
    }
    out.push(item);
  }
  try {
    if (value.length !== len) {
      throw new KiteError(
        'KITE_GRAPH_INVALID',
        `Derivation ${key} array length changed during validation.`,
        `derivation.${key}`
      );
    }
  } catch (error) {
    if (error instanceof KiteError) throw error;
    throw new KiteError(
      'KITE_GRAPH_INVALID',
      `Derivation ${key} length could not be read.`,
      `derivation.${key}`,
      error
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
