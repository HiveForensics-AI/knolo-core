import type { VqfByteReader } from './byte_reader.js';
import type { VqfByteWriter } from './byte_writer.js';
import { writeUVarint } from './varint.js';

/**
 * Strictly increasing unsigned integers: first value plus one, then positive
 * deltas, with an explicit count. Bounds are checked before arithmetic.
 */
export function writeIncreasingUIntList(
  values: number[],
  writer: VqfByteWriter
): void {
  if (!Array.isArray(values)) throw new Error('Expected VQF integer list.');
  const encoded: number[] = [];
  writeUVarint(values.length, encoded);
  let previous = -1;
  for (let i = 0; i < values.length; i++) {
    if (!Object.prototype.hasOwnProperty.call(values, i)) {
      throw new RangeError('Invalid VQF integer list value.');
    }
    const value = values[i];
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new RangeError('Invalid VQF integer list value.');
    }
    if (i === 0) {
      if (value === Number.MAX_SAFE_INTEGER) {
        throw new RangeError('VQF integer list first value overflows.');
      }
      writeUVarint(value + 1, encoded);
    } else {
      if (value <= previous) {
        throw new Error('VQF integer list is not strictly increasing.');
      }
      writeUVarint(value - previous, encoded);
    }
    previous = value;
  }
  writer.writeBytes(Uint8Array.from(encoded));
}

export function readIncreasingUIntList(
  reader: VqfByteReader,
  options: { maxCount: number; maxValue: number }
): number[] {
  if (!options || typeof options !== 'object' || Array.isArray(options)) {
    throw new Error('Expected VQF integer list options.');
  }
  const maxCount = Object.prototype.hasOwnProperty.call(options, 'maxCount')
    ? options.maxCount
    : undefined;
  const maxValue = Object.prototype.hasOwnProperty.call(options, 'maxValue')
    ? options.maxValue
    : undefined;
  if (
    typeof maxCount !== 'number' ||
    !Number.isSafeInteger(maxCount) ||
    maxCount < 0
  ) {
    throw new RangeError('Invalid VQF integer list count limit.');
  }
  if (
    typeof maxValue !== 'number' ||
    !Number.isSafeInteger(maxValue) ||
    maxValue < 0
  ) {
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
