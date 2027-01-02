import { types } from 'node:util';
import {
  KnoloPluginError,
  type KnoloGetRequest,
  type KnoloSearchRequest,
} from './index.js';

function invalidParameters(message: string): KnoloPluginError {
  return new KnoloPluginError('QUERY_INVALID', message);
}

function isExoticValue(value: object): boolean {
  return (
    types.isProxy(value) ||
    types.isDate(value) ||
    types.isRegExp(value) ||
    types.isMap(value) ||
    types.isSet(value) ||
    types.isWeakMap(value) ||
    types.isWeakSet(value) ||
    types.isPromise(value) ||
    types.isAnyArrayBuffer(value) ||
    types.isArrayBufferView(value) ||
    types.isBoxedPrimitive(value) ||
    types.isNativeError(value) ||
    types.isArgumentsObject(value)
  );
}

function assertSafeObjectProperties(value: object, label: string): void {
  for (const key of Reflect.ownKeys(value)) {
    if (key === '__proto__') {
      throw invalidParameters(`${label} must not define __proto__.`);
    }
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor) continue;
    if (
      typeof descriptor.get === 'function' ||
      typeof descriptor.set === 'function'
    ) {
      throw invalidParameters(`${label} must not define accessor properties.`);
    }
  }
}

function failClosed<T>(label: string, fn: () => T): T {
  try {
    return fn();
  } catch (error) {
    if (error instanceof KnoloPluginError) {
      throw error;
    }
    throw invalidParameters(`${label} must be a plain object.`);
  }
}

function assertPlainRecord(
  value: unknown,
  label: string
): Record<string, unknown> {
  return failClosed(label, () => {
    if (value === null || typeof value !== 'object') {
      throw invalidParameters(`${label} must be a plain object.`);
    }
    if (isExoticValue(value) || Array.isArray(value)) {
      throw invalidParameters(`${label} must be a plain object.`);
    }
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      throw invalidParameters(`${label} must be a plain object.`);
    }
    assertSafeObjectProperties(value, label);
    return value as Record<string, unknown>;
  });
}

function readOwnDataProperty(
  record: Record<string, unknown>,
  key: string
): unknown {
  const descriptor = Object.getOwnPropertyDescriptor(record, key);
  return descriptor ? descriptor.value : undefined;
}

function readRequiredString(
  record: Record<string, unknown>,
  key: string,
  label: string
): string {
  const value = readOwnDataProperty(record, key);
  if (typeof value !== 'string' || !value.length) {
    throw invalidParameters(`${label}.${key} must be a non-empty string.`);
  }
  return value;
}

function readOptionalString(
  record: Record<string, unknown>,
  key: string,
  label: string
): string | undefined {
  const value = readOwnDataProperty(record, key);
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || !value.length) {
    throw invalidParameters(`${label}.${key} must be a non-empty string.`);
  }
  return value;
}

function readOptionalPositiveInt(
  record: Record<string, unknown>,
  key: string,
  label: string
): number | undefined {
  const value = readOwnDataProperty(record, key);
  if (value === undefined) return undefined;
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) {
    throw invalidParameters(`${label}.${key} must be a positive integer.`);
  }
  return value;
}

function readOptionalNonNegativeInt(
  record: Record<string, unknown>,
  key: string,
  label: string
): number | undefined {
  const value = readOwnDataProperty(record, key);
  if (value === undefined) return undefined;
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw invalidParameters(`${label}.${key} must be a non-negative integer.`);
  }
  return value;
}

function snapshotStringList(value: unknown, label: string): string[] {
  return failClosed(label, () => {
    if (value === null || typeof value !== 'object' || types.isProxy(value)) {
      throw invalidParameters(`${label} must be a plain array.`);
    }
    if (!Array.isArray(value)) {
      throw invalidParameters(`${label} must be a plain array.`);
    }
    if (Object.getPrototypeOf(value) !== Array.prototype) {
      throw invalidParameters(`${label} must be a plain array.`);
    }
    assertSafeObjectProperties(value, label);
    if (!value.length) {
      throw invalidParameters('At least one mounted image is required.');
    }
    const copy: string[] = [];
    for (let index = 0; index < value.length; index++) {
      const descriptor = Object.getOwnPropertyDescriptor(value, index);
      if (!descriptor) {
        throw invalidParameters(`${label} must not contain sparse holes.`);
      }
      const item = descriptor.value;
      if (typeof item !== 'string' || !item.length) {
        throw invalidParameters(`${label} entries must be non-empty strings.`);
      }
      copy.push(item);
    }
    return copy;
  });
}

export function snapshotSearchParameters(
  parameters: unknown
): KnoloSearchRequest {
  return failClosed('knolo_search parameters', () => {
    const record = assertPlainRecord(parameters, 'knolo_search parameters');
    const query = readRequiredString(
      record,
      'query',
      'knolo_search parameters'
    );
    const rawImageIds = readOwnDataProperty(record, 'imageIds');
    const imageIds =
      rawImageIds === undefined
        ? undefined
        : snapshotStringList(rawImageIds, 'knolo_search parameters.imageIds');
    const limit = readOptionalPositiveInt(
      record,
      'limit',
      'knolo_search parameters'
    );
    return {
      query,
      ...(imageIds !== undefined ? { imageIds } : {}),
      ...(limit !== undefined ? { limit } : {}),
    };
  });
}

export function snapshotGetParameters(parameters: unknown): KnoloGetRequest {
  return failClosed('knolo_get parameters', () => {
    const record = assertPlainRecord(parameters, 'knolo_get parameters');
    const imageId = readRequiredString(
      record,
      'imageId',
      'knolo_get parameters'
    );
    const objectId = readRequiredString(
      record,
      'objectId',
      'knolo_get parameters'
    );
    const stateRoot = readRequiredString(
      record,
      'stateRoot',
      'knolo_get parameters'
    );
    const start = readOptionalNonNegativeInt(
      record,
      'start',
      'knolo_get parameters'
    );
    const end = readOptionalNonNegativeInt(
      record,
      'end',
      'knolo_get parameters'
    );
    return {
      imageId,
      objectId,
      stateRoot,
      ...(start !== undefined ? { start } : {}),
      ...(end !== undefined ? { end } : {}),
    };
  });
}

export function snapshotVerifyImageId(parameters: unknown): string | undefined {
  if (parameters === undefined) return undefined;
  return failClosed('knolo_verify parameters', () => {
    const record = assertPlainRecord(parameters, 'knolo_verify parameters');
    return readOptionalString(record, 'imageId', 'knolo_verify parameters');
  });
}

export function assertStatusParameters(parameters: unknown): void {
  if (parameters === undefined) return;
  failClosed('knolo_status parameters', () => {
    assertPlainRecord(parameters, 'knolo_status parameters');
  });
}
