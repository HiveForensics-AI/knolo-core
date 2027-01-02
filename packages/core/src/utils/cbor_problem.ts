import { V5_MAX_CBOR_DEPTH } from '../cbor.js';
import { copyNonDetachedUint8Array } from './uint8_array.js';

const MAX_CBOR_UINT = (1n << 64n) - 1n;
const MIN_CBOR_NINT = -(1n << 64n);
const PLAIN_KEY = /^[A-Za-z_$][\w$]{0,39}$/;
const MAX_STEPS = 8;

/** The plain-record check of the caller, so that a state has only one. */
type IsPlainRecord = (value: unknown) => value is Record<string, unknown>;
/** `steps` lead to the value, the innermost one first. */
type CborProblem = { steps: string[]; reason: string };

/**
 * Why the host value `name` is not a record that canonical CBOR can store, as a
 * sentence with the path of the first bad value: `state.score is 0.7. ...`.
 * `undefined` for a good record. Each value is read once.
 */
export function cborRecordProblem(
  value: unknown,
  name: string,
  isPlainRecord: IsPlainRecord
): string | undefined {
  if (!isPlainRecord(value))
    return `${name} is ${describe(value).kind}, not a plain object.`;
  const problem = findProblem(value, 1, isPlainRecord);
  if (!problem) return undefined;
  const steps = problem.steps.reverse();
  const path = steps.slice(0, MAX_STEPS).join('');
  return `${name}${path}${steps.length > MAX_STEPS ? '…' : ''} ${problem.reason}`;
}

function findProblem(
  value: unknown,
  depth: number,
  isPlainRecord: IsPlainRecord
): CborProblem | undefined {
  if (value === null || typeof value === 'boolean') return undefined;
  if (typeof value === 'string')
    // With the u flag, only a surrogate without its other half matches.
    return /[\uD800-\uDFFF]/u.test(value)
      ? bad(
          'has a lone surrogate, the half of a cut emoji. Cut a string between whole characters.'
        )
      : undefined;
  if (typeof value === 'number') return numberProblem(value);
  if (typeof value === 'bigint')
    return value >= MIN_CBOR_NINT && value <= MAX_CBOR_UINT
      ? undefined
      : bad('is a bigint that needs more than 64 bits. Store it as a string.');
  if (copyNonDetachedUint8Array(value)) return undefined;
  // undefined, a function and a symbol are refused at every level.
  if (typeof value === 'object' && depth > V5_MAX_CBOR_DEPTH)
    return bad(
      `is more than ${V5_MAX_CBOR_DEPTH} levels deep, or it contains itself.`
    );
  try {
    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i += 1) {
        const problem = Object.prototype.hasOwnProperty.call(value, i)
          ? findProblem(value[i], depth + 1, isPlainRecord)
          : bad('is a hole in the array. Use null.');
        if (problem) return at(problem, `[${i}]`);
      }
      return undefined;
    }
    if (!isPlainRecord(value)) {
      const { kind, hint } = describe(value);
      return bad(`is ${kind}. ${hint}`);
    }
    for (const key of Object.keys(value)) {
      const problem = findProblem(value[key], depth + 1, isPlainRecord);
      if (problem)
        return at(
          problem,
          PLAIN_KEY.test(key)
            ? `.${key}`
            : `[${JSON.stringify(key.slice(0, 40))}]`
        );
    }
    return undefined;
  } catch {
    return bad('cannot be read. A getter or a Proxy in it threw an error.');
  }
}

function numberProblem(value: number): CborProblem | undefined {
  if (Object.is(value, -0)) return bad('is -0. Use 0.');
  if (Number.isSafeInteger(value)) return undefined;
  if (!Number.isFinite(value)) return bad(`is ${value}, not a whole number.`);
  return Number.isInteger(value)
    ? bad(
        `is ${value}, outside the range of safe integers. Store it as a bigint or a string.`
      )
    : bad(
        `is ${value}. Numbers must be whole: store it as a string or in smaller units.`
      );
}

function bad(reason: string): CborProblem {
  return { steps: [], reason };
}

function at(problem: CborProblem, step: string): CborProblem {
  problem.steps.push(step);
  return problem;
}

/** What a value is that cannot be stored, and what to store instead. */
function describe(value: unknown): { kind: string; hint: string } {
  if (value === null) return { kind: 'null', hint: '' };
  if (value === undefined)
    return { kind: 'undefined', hint: 'Leave the field out or use null.' };
  if (typeof value !== 'object')
    return {
      kind: typeof value === 'function' ? 'a function' : `a ${typeof value}`,
      hint: 'It cannot be stored.',
    };
  try {
    if (Array.isArray(value)) return { kind: 'an array', hint: '' };
    // A value with bytes is stored, so this one is detached.
    if (value instanceof Uint8Array)
      return { kind: 'a Uint8Array', hint: 'Its buffer was transferred away.' };
    if (value instanceof Date)
      return { kind: 'a Date', hint: 'Store its toISOString().' };
    if (value instanceof Map)
      return { kind: 'a Map', hint: 'Use a plain object.' };
    if (value instanceof Set) return { kind: 'a Set', hint: 'Use an array.' };
    if (value instanceof Promise)
      return { kind: 'a Promise', hint: 'Wait for it with await.' };
    if (ArrayBuffer.isView(value) || value instanceof ArrayBuffer)
      return {
        kind: 'binary data of another type',
        hint: 'Use a Uint8Array.',
      };
  } catch {
    return { kind: 'an object that cannot be read', hint: '' };
  }
  return { kind: 'an object of a class', hint: 'Use a plain object.' };
}
