import type { VqfByteReader } from './byte_reader.js';
import type { VqfByteWriter } from './byte_writer.js';
import { writeUVarint } from './varint.js';

function isUnsignedSafeInteger(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    !Object.is(value, -0)
  );
}

/**
 * Strictly increasing unsigned integers: first value plus one, then positive
 * deltas, with an explicit count. Encodes into a single buffer before writing
 * so invalid lists or insufficient writer capacity leave the writer untouched.
 */
export function writeIncreasingUIntList(
  values: number[],
  writer: VqfByteWriter
): void {
  if (!Array.isArray(values)) throw new Error('Expected VQF integer list.');
  if (!writer || typeof writer.writeBytes !== 'function') {
    throw new TypeError('Expected VQF byte writer.');
  }
  const count = values.length;
  const encoded: number[] = [];
  writeUVarint(count, encoded);
  let previous = -1;
  for (let i = 0; i < count; i++) {
    if (!Object.prototype.hasOwnProperty.call(values, i)) {
      throw new RangeError('Invalid VQF integer list value.');
    }
    const value = values[i];
    if (!isUnsignedSafeInteger(value)) {
      throw new RangeError('Invalid VQF integer list value.');
    }
    let delta: number;
    if (i === 0) {
      if (value === Number.MAX_SAFE_INTEGER) {
        throw new RangeError('VQF integer list first value overflows.');
      }
      delta = value + 1;
    } else {
      if (value <= previous) {
        throw new Error('VQF integer list is not strictly increasing.');
      }
      delta = value - previous;
    }
    writeUVarint(delta, encoded);
    previous = value;
  }
  writer.writeBytes(Uint8Array.from(encoded));
}

export function readIncreasingUIntList(
  reader: VqfByteReader,
  options: { maxCount: number; maxValue: number }
): number[] {
  if (
    !reader ||
    typeof reader.readUVarintNumber !== 'function' ||
    typeof reader.remaining !== 'number'
  ) {
    throw new TypeError('Expected VQF byte reader.');
  }
  if (options === null || typeof options !== 'object') {
    throw new TypeError('VQF integer list options must be an object.');
  }
  let maxCount: unknown;
  let maxValue: unknown;
  try {
    if (Array.isArray(options)) {
      throw new TypeError('VQF integer list options must be an object.');
    }
    maxCount = options.maxCount;
    maxValue = options.maxValue;
  } catch (err) {
    if (err instanceof TypeError) throw err;
    throw new TypeError('VQF integer list options could not be read.');
  }
  if (!isUnsignedSafeInteger(maxCount)) {
    throw new RangeError('Invalid VQF integer list count limit.');
  }
  if (!isUnsignedSafeInteger(maxValue)) {
    throw new RangeError('Invalid VQF integer list value limit.');
  }
  const count = reader.readUVarintNumber(maxCount);
  if (count > reader.remaining) throw new Error('Truncated VQF integer list.');
  const values: number[] = [];
  let previous = -1;
  for (let i = 0; i < count; i++) {
    const delta = reader.readUVarintNumber();
    if (delta < 1) throw new Error('Invalid VQF integer list delta.');
    let value: number;
    if (i === 0) value = delta - 1;
    else {
      if (previous > Number.MAX_SAFE_INTEGER - delta) {
        throw new RangeError('VQF integer list value overflows.');
      }
      value = previous + delta;
    }
    if (value > maxValue) {
      throw new RangeError('VQF integer list value exceeds its limit.');
    }
    values.push(value);
    previous = value;
  }
  return values;
}
