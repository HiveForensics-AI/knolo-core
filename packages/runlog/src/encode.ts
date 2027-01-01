import {
  canonicalCbor,
  digestDomain,
  type CborValue,
  type Digest,
} from '@knolo/core';

import {
  KNOLO_RUNLOG_VERSION,
  RUNLOG_ENTRY_DOMAIN,
  RUNLOG_FIELD_DOMAIN,
  RUNLOG_KINDS,
  type RunLogEntryV1,
  type RunLogKindV1,
} from './types.js';

const DIGEST = /^sha256-[a-f0-9]{64}$/;
const HEX_64 = /^[a-f0-9]{64}$/;
const RUN_ID = /^run_[a-f0-9]{24}$/;
const STEP_ID = /^step_[a-f0-9]{24}$/;
const ENTRY_KEYS = [
  'clock',
  'data',
  'entryDigest',
  'kind',
  'parentStepId',
  'prevEntryDigest',
  'recordedAt',
  'runId',
  'seq',
  'stepId',
  'version',
] as const;

export function canonicalJson(value: unknown): string {
  return JSON.stringify(canonicalizeJson(value));
}

export function canonicalizeJson(value: unknown): unknown {
  assertCanonicalValue(value, 'value');
  if (Array.isArray(value)) return value.map(canonicalizeJson);
  if (value && typeof value === 'object') {
    const source = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(source).sort()) {
      sorted[key] = canonicalizeJson(source[key]);
    }
    return sorted;
  }
  return value;
}

export function assertCanonicalValue(value: unknown, label: string): void {
  walkCanonical(value, label, new Set<object>());
}

export function toCborValue(value: unknown, label: string): CborValue {
  assertCanonicalValue(value, label);
  return value as CborValue;
}

export function digestEntry(entry: Omit<RunLogEntryV1, 'entryDigest'>): Digest {
  return digestDomain(
    RUNLOG_ENTRY_DOMAIN,
    canonicalCbor(toCborValue(entry, 'run log entry'))
  );
}

export function commitRunField(
  ctx: { runId: string; seq: number; field: string },
  value: unknown,
  salt: string
): Digest {
  if (!RUN_ID.test(ctx.runId)) {
    throw new Error('Run log run id is invalid.');
  }
  if (!Number.isSafeInteger(ctx.seq) || ctx.seq < 0) {
    throw new Error('Run log sequence is invalid.');
  }
  if (typeof ctx.field !== 'string' || !ctx.field.trim()) {
    throw new Error('Run log field name is invalid.');
  }
  if (typeof salt !== 'string' || !HEX_64.test(salt)) {
    throw new Error('Run log field salt is invalid.');
  }
  return digestDomain(
    RUNLOG_FIELD_DOMAIN,
    canonicalCbor(
      toCborValue(
        {
          runId: ctx.runId,
          seq: ctx.seq,
          field: ctx.field,
          salt,
          value,
        },
        'run log field'
      )
    )
  );
}

export function bytesToHex(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('hex');
}

export function hexId(prefix: 'run' | 'step', bytes: Uint8Array): string {
  if (bytes.byteLength < 12) {
    throw new Error('Run log random bytes are too short.');
  }
  return `${prefix}_${bytesToHex(bytes.subarray(0, 12))}`;
}

export function saltHex(bytes: Uint8Array): string {
  if (bytes.byteLength !== 32) {
    throw new Error('Run log salt must be 32 bytes.');
  }
  return bytesToHex(bytes);
}

export function parseDigest(value: unknown, label: string): Digest {
  if (typeof value !== 'string' || !DIGEST.test(value)) {
    throw new Error(`${label} is invalid.`);
  }
  return value;
}

export function parseKind(value: unknown): RunLogKindV1 {
  if (
    typeof value !== 'string' ||
    !(RUNLOG_KINDS as readonly string[]).includes(value)
  ) {
    throw new Error('Run log entry kind is unknown.');
  }
  return value as RunLogKindV1;
}

export function assertEntryShape(entry: Record<string, unknown>): void {
  const keys = Object.keys(entry).sort();
  if (keys.join(',') !== [...ENTRY_KEYS].sort().join(',')) {
    throw new Error('Run log entry has unknown or missing fields.');
  }
  if (entry.version !== KNOLO_RUNLOG_VERSION) {
    throw new Error('Run log version is unknown.');
  }
  if (typeof entry.runId !== 'string' || !RUN_ID.test(entry.runId)) {
    throw new Error('Run log run id is invalid.');
  }
  if (!Number.isSafeInteger(entry.seq) || (entry.seq as number) < 0) {
    throw new Error('Run log sequence is invalid.');
  }
  if (typeof entry.stepId !== 'string' || !STEP_ID.test(entry.stepId)) {
    throw new Error('Run log step id is invalid.');
  }
  if (
    entry.parentStepId !== null &&
    (typeof entry.parentStepId !== 'string' ||
      !STEP_ID.test(entry.parentStepId))
  ) {
    throw new Error('Run log parent step id is invalid.');
  }
  parseKind(entry.kind);
  if (typeof entry.recordedAt !== 'string' || !entry.recordedAt.trim()) {
    throw new Error('Run log recordedAt is invalid.');
  }
  if (entry.clock !== 'local') {
    throw new Error('Run log clock is invalid.');
  }
  if (
    !entry.data ||
    typeof entry.data !== 'object' ||
    Array.isArray(entry.data)
  ) {
    throw new Error('Run log data is invalid.');
  }
  assertCanonicalValue(entry.data, 'run log data');
  if (entry.prevEntryDigest !== null) {
    parseDigest(entry.prevEntryDigest, 'Run log previous digest');
  }
  parseDigest(entry.entryDigest, 'Run log entry digest');
}

function walkCanonical(
  value: unknown,
  label: string,
  active: Set<object>
): void {
  if (
    value === null ||
    typeof value === 'boolean' ||
    typeof value === 'string'
  ) {
    if (typeof value === 'string' && hasLoneSurrogate(value)) {
      throw new Error(`${label} must be exact UTF-8.`);
    }
    return;
  }
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || Object.is(value, -0)) {
      throw new Error(`${label} must be a safe integer.`);
    }
    return;
  }
  if (typeof value !== 'object') {
    throw new Error(`${label} is not a canonical run log value.`);
  }
  if (active.has(value)) {
    throw new Error(`${label} contains a cycle.`);
  }
  active.add(value);
  try {
    if (Array.isArray(value)) {
      for (let index = 0; index < value.length; index += 1) {
        if (!Object.prototype.hasOwnProperty.call(value, index)) {
          throw new Error(`${label} contains a sparse array.`);
        }
        if (value[index] === undefined) {
          throw new Error(`${label} contains an undefined array item.`);
        }
        walkCanonical(value[index], label, active);
      }
      return;
    }
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      throw new Error(`${label} is not a canonical run log value.`);
    }
    for (const key of Object.keys(value)) {
      const item = (value as Record<string, unknown>)[key];
      if (item === undefined) {
        throw new Error(`${label} contains an undefined field.`);
      }
      walkCanonical(item, label, active);
    }
  } finally {
    active.delete(value);
  }
}

function hasLoneSurrogate(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return true;
      index += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true;
    }
  }
  return false;
}
