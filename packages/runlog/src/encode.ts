import {
  V5_MAX_CBOR_DEPTH,
  canonicalCbor,
  digestDomain,
  type CborValue,
} from '@knolo/core';
import {
  KNOLO_RUNLOG_ANSWER_DOMAIN,
  KNOLO_RUNLOG_BYTES_DOMAIN,
  KNOLO_RUNLOG_ENTRY_DOMAIN,
  KNOLO_RUNLOG_ENTRY_KINDS,
  KNOLO_RUNLOG_FIELD_DOMAIN_PREFIX,
  KNOLO_RUNLOG_SALT_BYTES,
  KNOLO_RUNLOG_VERSION,
  RunLogError,
  type Digest,
  type RunLogEncodedBytesValue,
  type RunLogEntryKind,
  type RunLogEntryV1,
  type RunLogSaltedField,
  type RunLogVerificationReport,
} from './types.js';

const DIGEST_PATTERN = /^sha256-[0-9a-f]{64}$/;
const HEX_64_PATTERN = /^[0-9a-f]{64}$/;
const FIELD_TOKEN_PATTERN = /^[a-z0-9][a-z0-9._-]*$/;
const RUN_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const encoder = new TextEncoder();
const fatalUtf8Decoder = new TextDecoder('utf-8', {
  fatal: true,
  ignoreBOM: false,
});

function hasOwn(target: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(target, key);
}

export function hasLoneSurrogate(value: string): boolean {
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

export function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i]!.toString(16).padStart(2, '0');
  }
  return out;
}

export function assertValidString(
  value: unknown,
  label: string,
  { allowEmpty = false }: { allowEmpty?: boolean } = {}
): string {
  if (typeof value !== 'string') {
    throw new RunLogError('RUNLOG_INVALID_INPUT', `${label} must be a string.`);
  }
  if (hasLoneSurrogate(value)) {
    throw new RunLogError(
      'RUNLOG_UNSUPPORTED_VALUE',
      `${label} contains an unpaired UTF-16 surrogate.`
    );
  }
  if (!allowEmpty && value.trim().length === 0) {
    throw new RunLogError(
      'RUNLOG_INVALID_INPUT',
      `${label} must be a non-empty string.`
    );
  }
  return value;
}

export function assertRunId(value: unknown, label = 'runId'): string {
  const text = assertValidString(value, label);
  if (!RUN_ID_PATTERN.test(text)) {
    throw new RunLogError(
      'RUNLOG_INVALID_INPUT',
      `${label} contains unsupported identifier characters.`
    );
  }
  return text;
}

export function assertPrefixedDigest(value: unknown, label: string): Digest {
  const text = assertValidString(value, label);
  if (!DIGEST_PATTERN.test(text)) {
    throw new RunLogError(
      'RUNLOG_INVALID_INPUT',
      `${label} must be a sha256-<64 lowercase hex> digest.`
    );
  }
  return text;
}

export function assertHexOrPrefixedDigest(
  value: unknown,
  label: string
): string {
  const text = assertValidString(value, label);
  if (!DIGEST_PATTERN.test(text) && !HEX_64_PATTERN.test(text)) {
    throw new RunLogError(
      'RUNLOG_INVALID_INPUT',
      `${label} must be a 64-character lowercase hex or sha256-<hex> digest.`
    );
  }
  return text;
}

export function assertNonNegativeSafeInt(
  value: unknown,
  label: string
): number {
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    Object.is(value, -0) ||
    value < 0
  ) {
    throw new RunLogError(
      'RUNLOG_UNSUPPORTED_VALUE',
      `${label} must be a non-negative safe integer.`
    );
  }
  return value;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  if (ArrayBuffer.isView(value) || value instanceof ArrayBuffer) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) {
    return false;
  }
  if (typeof (value as { toJSON?: unknown }).toJSON === 'function') {
    return false;
  }
  return true;
}

/**
 * Normalize an arbitrary JSON-compatible value into canonical `CborValue`:
 * - Only safe integers are permitted as numbers (no NaN, Infinity, -0, or floats;
 *   fractional model parameters like temperature must be passed as decimal strings).
 * - Rejects undefined array items, sparse arrays, cycles, lone surrogates,
 *   non-plain objects, functions, symbols, and bigints.
 * - Sorts object keys lexicographically so key insertion order never alters bytes or digests.
 */
export function normalizeRunLogValue(
  value: unknown,
  label = 'value',
  seen = new Set<object>(),
  depth = 1
): CborValue {
  if (depth > V5_MAX_CBOR_DEPTH) {
    throw new RunLogError(
      'RUNLOG_UNSUPPORTED_VALUE',
      `${label} exceeds maximum canonical nesting depth (${V5_MAX_CBOR_DEPTH}).`
    );
  }
  if (value === null || typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'string') {
    if (hasLoneSurrogate(value)) {
      throw new RunLogError(
        'RUNLOG_UNSUPPORTED_VALUE',
        `${label} contains an unpaired UTF-16 surrogate.`
      );
    }
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new RunLogError(
        'RUNLOG_UNSUPPORTED_VALUE',
        `${label} must not be NaN or Infinity.`
      );
    }
    if (Object.is(value, -0)) {
      throw new RunLogError(
        'RUNLOG_UNSUPPORTED_VALUE',
        `${label} must not be negative zero (-0).`
      );
    }
    if (!Number.isInteger(value)) {
      throw new RunLogError(
        'RUNLOG_UNSUPPORTED_VALUE',
        `${label} contains a fractional number; encode fractional parameters such as temperature as decimal strings.`
      );
    }
    if (!Number.isSafeInteger(value)) {
      throw new RunLogError(
        'RUNLOG_UNSUPPORTED_VALUE',
        `${label} exceeds JavaScript safe integer bounds.`
      );
    }
    return value;
  }
  if (
    value === undefined ||
    typeof value === 'bigint' ||
    typeof value === 'function' ||
    typeof value === 'symbol'
  ) {
    throw new RunLogError(
      'RUNLOG_UNSUPPORTED_VALUE',
      `${label} contains an unsupported non-JSON value (${typeof value}).`
    );
  }
  if (typeof value !== 'object') {
    throw new RunLogError(
      'RUNLOG_UNSUPPORTED_VALUE',
      `${label} contains an unsupported value.`
    );
  }
  if (seen.has(value)) {
    throw new RunLogError(
      'RUNLOG_UNSUPPORTED_VALUE',
      `${label} contains a circular reference.`
    );
  }
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      const out: CborValue[] = new Array(value.length);
      for (let i = 0; i < value.length; i += 1) {
        if (!hasOwn(value, i) || value[i] === undefined) {
          throw new RunLogError(
            'RUNLOG_UNSUPPORTED_VALUE',
            `${label}[${i}] is sparse or undefined.`
          );
        }
        out[i] = normalizeRunLogValue(
          value[i],
          `${label}[${i}]`,
          seen,
          depth + 1
        );
      }
      return out;
    }
    if (!isPlainRecord(value)) {
      throw new RunLogError(
        'RUNLOG_UNSUPPORTED_VALUE',
        `${label} must be a plain JSON object.`
      );
    }
    const keys = Object.keys(value).sort();
    const out: Record<string, CborValue> = {};
    for (const key of keys) {
      if (hasLoneSurrogate(key)) {
        throw new RunLogError(
          'RUNLOG_UNSUPPORTED_VALUE',
          `${label} contains an object key with an unpaired surrogate.`
        );
      }
      const entry = value[key];
      if (entry === undefined) {
        throw new RunLogError(
          'RUNLOG_UNSUPPORTED_VALUE',
          `${label}.${key} must not be undefined.`
        );
      }
      Object.defineProperty(out, key, {
        value: normalizeRunLogValue(entry, `${label}.${key}`, seen, depth + 1),
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

export function encodeObservedBytes(
  input: Uint8Array | string,
  label: string
): { rawBytes: Uint8Array; encoded: RunLogEncodedBytesValue; digest: Digest } {
  let rawBytes: Uint8Array;
  if (typeof input === 'string') {
    assertValidString(input, label, { allowEmpty: true });
    rawBytes = encoder.encode(input);
    return {
      rawBytes,
      encoded: {
        encoding: 'utf8',
        data: input,
        byteLength: rawBytes.byteLength,
      },
      digest: digestDomain(KNOLO_RUNLOG_BYTES_DOMAIN, rawBytes),
    };
  }
  if (!(input instanceof Uint8Array)) {
    throw new RunLogError(
      'RUNLOG_INVALID_INPUT',
      `${label} must be a Uint8Array or UTF-8 string.`
    );
  }
  try {
    rawBytes = Uint8Array.from(input);
  } catch {
    throw new RunLogError(
      'RUNLOG_INVALID_INPUT',
      `${label} buffer is detached.`
    );
  }
  let encoded: RunLogEncodedBytesValue;
  try {
    const decoded = fatalUtf8Decoder.decode(rawBytes);
    encoded = {
      encoding: 'utf8',
      data: decoded,
      byteLength: rawBytes.byteLength,
    };
  } catch {
    encoded = {
      encoding: 'hex',
      data: bytesToHex(rawBytes),
      byteLength: rawBytes.byteLength,
    };
  }
  return {
    rawBytes,
    encoded,
    digest: digestDomain(KNOLO_RUNLOG_BYTES_DOMAIN, rawBytes),
  };
}

export function computeAnswerDigest(answerText: string): Digest {
  const checked = assertValidString(answerText, 'answer', { allowEmpty: true });
  const normalizedLf = checked.replace(/\r\n?/g, '\n');
  return digestDomain(KNOLO_RUNLOG_ANSWER_DOMAIN, encoder.encode(normalizedLf));
}

export function commitRunLogField<T extends CborValue>(
  fieldName: string,
  value: T,
  saltBytes: Uint8Array
): RunLogSaltedField<T> {
  if (!FIELD_TOKEN_PATTERN.test(fieldName)) {
    throw new RunLogError(
      'RUNLOG_INVALID_INPUT',
      `Invalid salted field name: ${fieldName}.`
    );
  }
  if (
    !(saltBytes instanceof Uint8Array) ||
    saltBytes.byteLength !== KNOLO_RUNLOG_SALT_BYTES
  ) {
    throw new RunLogError(
      'RUNLOG_INVALID_INPUT',
      `Salted field ${fieldName} requires a ${KNOLO_RUNLOG_SALT_BYTES}-byte Uint8Array salt.`
    );
  }
  const saltHex = bytesToHex(Uint8Array.from(saltBytes));
  const canonicalValue = normalizeRunLogValue(value, fieldName) as T;
  const commitment = digestDomain(
    `${KNOLO_RUNLOG_FIELD_DOMAIN_PREFIX}${fieldName}`,
    canonicalCbor({ salt: saltHex, value: canonicalValue })
  );
  return {
    commitment,
    disclosure: {
      salt: saltHex,
      value: canonicalValue,
    },
  };
}

export function redactRunLogField<T>(
  field: RunLogSaltedField<T>
): RunLogSaltedField<T> {
  assertPrefixedDigest(field?.commitment, 'field.commitment');
  return { commitment: field.commitment };
}

export function verifyRunLogField<T extends CborValue>(
  fieldName: string,
  field: unknown
): RunLogSaltedField<T> {
  if (!isPlainRecord(field)) {
    throw new RunLogError(
      'RUNLOG_VERIFICATION_FAILED',
      `Salted field ${fieldName} must be an object.`
    );
  }
  const keys = Object.keys(field);
  for (const key of keys) {
    if (key !== 'commitment' && key !== 'disclosure') {
      throw new RunLogError(
        'RUNLOG_VERIFICATION_FAILED',
        `Salted field ${fieldName} has unknown property ${key}.`
      );
    }
  }
  const commitment = assertPrefixedDigest(
    field.commitment,
    `${fieldName}.commitment`
  );
  if (!hasOwn(field, 'disclosure') || field.disclosure === undefined) {
    return { commitment };
  }
  if (!isPlainRecord(field.disclosure)) {
    throw new RunLogError(
      'RUNLOG_VERIFICATION_FAILED',
      `Salted field ${fieldName}.disclosure must be an object.`
    );
  }
  for (const key of Object.keys(field.disclosure)) {
    if (key !== 'salt' && key !== 'value') {
      throw new RunLogError(
        'RUNLOG_VERIFICATION_FAILED',
        `Salted field ${fieldName}.disclosure has unknown property ${key}.`
      );
    }
  }
  const salt = assertValidString(field.disclosure.salt, `${fieldName}.salt`);
  if (!HEX_64_PATTERN.test(salt)) {
    throw new RunLogError(
      'RUNLOG_VERIFICATION_FAILED',
      `Salted field ${fieldName}.salt must be 64 lowercase hex characters.`
    );
  }
  if (!hasOwn(field.disclosure, 'value')) {
    throw new RunLogError(
      'RUNLOG_VERIFICATION_FAILED',
      `Salted field ${fieldName}.disclosure is missing value.`
    );
  }
  const canonicalValue = normalizeRunLogValue(
    field.disclosure.value,
    `${fieldName}.value`
  ) as T;
  const expected = digestDomain(
    `${KNOLO_RUNLOG_FIELD_DOMAIN_PREFIX}${fieldName}`,
    canonicalCbor({ salt, value: canonicalValue })
  );
  if (expected !== commitment) {
    throw new RunLogError(
      'RUNLOG_VERIFICATION_FAILED',
      `Salted field ${fieldName} commitment mismatch.`
    );
  }
  return {
    commitment,
    disclosure: { salt, value: canonicalValue },
  };
}

function isSaltedFieldEnvelope(value: Record<string, CborValue>): boolean {
  const keys = Object.keys(value);
  if (
    keys.length === 2 &&
    hasOwn(value, 'commitment') &&
    hasOwn(value, 'disclosure') &&
    typeof value.commitment === 'string' &&
    DIGEST_PATTERN.test(value.commitment) &&
    isPlainRecord(value.disclosure) &&
    hasOwn(value.disclosure, 'salt') &&
    hasOwn(value.disclosure, 'value')
  ) {
    return true;
  }
  return false;
}

function stripDisclosuresFromData(value: CborValue): CborValue {
  if (
    value === null ||
    typeof value === 'boolean' ||
    typeof value === 'number' ||
    typeof value === 'string' ||
    typeof value === 'bigint' ||
    value instanceof Uint8Array
  ) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(stripDisclosuresFromData);
  }
  const record = value as Record<string, CborValue>;
  if (isSaltedFieldEnvelope(record)) {
    return { commitment: record.commitment };
  }
  const out: Record<string, CborValue> = {};
  for (const key of Object.keys(record).sort()) {
    out[key] = stripDisclosuresFromData(record[key]!);
  }
  return out;
}

export function assertEntryKind(kind: unknown): RunLogEntryKind {
  if (
    typeof kind !== 'string' ||
    !(KNOLO_RUNLOG_ENTRY_KINDS as readonly string[]).includes(kind)
  ) {
    throw new RunLogError(
      'RUNLOG_UNKNOWN_KIND',
      `Unknown runlog entry kind: ${String(kind)}.`
    );
  }
  return kind as RunLogEntryKind;
}

export function computeRunLogEntryDigest(
  entryWithoutDigest: Omit<RunLogEntryV1, 'entryDigest'>
): Digest {
  assertEntryKind(entryWithoutDigest.kind);
  const canonicalData = stripDisclosuresFromData(
    normalizeRunLogValue(entryWithoutDigest.data, 'entry.data')
  );
  const payload: CborValue = {
    clock: entryWithoutDigest.clock,
    data: canonicalData,
    kind: entryWithoutDigest.kind,
    parentStepId: entryWithoutDigest.parentStepId,
    prevEntryDigest: entryWithoutDigest.prevEntryDigest,
    recordedAt: assertNonNegativeSafeInt(
      entryWithoutDigest.recordedAt,
      'entry.recordedAt'
    ),
    runId: assertRunId(entryWithoutDigest.runId, 'entry.runId'),
    seq: assertNonNegativeSafeInt(entryWithoutDigest.seq, 'entry.seq'),
    stepId:
      entryWithoutDigest.stepId === null
        ? null
        : assertValidString(entryWithoutDigest.stepId, 'entry.stepId'),
    version: KNOLO_RUNLOG_VERSION,
  };
  return digestDomain(KNOLO_RUNLOG_ENTRY_DOMAIN, canonicalCbor(payload));
}

export function serializeRunLogEntryJsonl(entry: RunLogEntryV1): string {
  const canonical = normalizeRunLogValue(entry, 'entry');
  return `${JSON.stringify(canonical)}\n`;
}

const EXPECTED_SALTS_BY_KIND: Record<
  RunLogEntryKind,
  Array<{ key: string; fieldName: string; optional?: boolean }>
> = {
  'run.started': [{ key: 'input', fieldName: 'run.input' }],
  'step.started': [],
  'step.completed': [],
  'model.call': [
    { key: 'prompt', fieldName: 'model.prompt' },
    { key: 'response', fieldName: 'model.response' },
  ],
  'tool.call': [{ key: 'input', fieldName: 'tool.input' }],
  'tool.result': [{ key: 'output', fieldName: 'tool.output' }],
  retrieval: [],
  approval: [{ key: 'reason', fieldName: 'approval.reason', optional: true }],
  'run.completed': [{ key: 'answer', fieldName: 'run.answer' }],
  'run.failed': [{ key: 'answer', fieldName: 'run.answer' }],
};

export function verifyRunLogEntries(
  entries: readonly unknown[]
): RunLogVerificationReport {
  if (!Array.isArray(entries) || entries.length === 0) {
    throw new RunLogError(
      'RUNLOG_VERIFICATION_FAILED',
      'Run log must contain at least one entry.'
    );
  }
  const allowedEnvelopeKeys = new Set([
    'version',
    'runId',
    'seq',
    'stepId',
    'parentStepId',
    'kind',
    'recordedAt',
    'clock',
    'data',
    'prevEntryDigest',
    'entryDigest',
  ]);

  let expectedRunId: string | null = null;
  let prevDigest: Digest | null = null;
  let completed = false;
  let finalStatus: 'ok' | 'error' | null = null;
  const seenToolCalls = new Set<string>();
  const resolvedToolCalls = new Set<string>();
  const retrievalSeqs = new Set<number>();

  for (let idx = 0; idx < entries.length; idx += 1) {
    const raw = entries[idx];
    if (!isPlainRecord(raw)) {
      throw new RunLogError(
        'RUNLOG_VERIFICATION_FAILED',
        `Entry ${idx} must be a plain object.`
      );
    }
    for (const k of Object.keys(raw)) {
      if (!allowedEnvelopeKeys.has(k)) {
        throw new RunLogError(
          'RUNLOG_VERIFICATION_FAILED',
          `Entry ${idx} contains unknown field ${k}.`
        );
      }
    }
    if (completed) {
      throw new RunLogError(
        'RUNLOG_VERIFICATION_FAILED',
        `Entry ${idx} appears after run completion.`
      );
    }
    if (raw.version !== KNOLO_RUNLOG_VERSION) {
      throw new RunLogError(
        'RUNLOG_VERIFICATION_FAILED',
        `Entry ${idx} has unsupported version ${String(raw.version)}.`
      );
    }
    const kind = assertEntryKind(raw.kind);
    const seq = assertNonNegativeSafeInt(raw.seq, `entries[${idx}].seq`);
    if (seq !== idx) {
      throw new RunLogError(
        'RUNLOG_VERIFICATION_FAILED',
        `Entry ${idx} has non-contiguous seq ${seq}.`
      );
    }
    if (idx === 0 && kind !== 'run.started') {
      throw new RunLogError(
        'RUNLOG_VERIFICATION_FAILED',
        'First runlog entry must be run.started.'
      );
    }
    if (idx > 0 && kind === 'run.started') {
      throw new RunLogError(
        'RUNLOG_VERIFICATION_FAILED',
        'run.started may only appear at seq 0.'
      );
    }
    const runId = assertRunId(raw.runId, `entries[${idx}].runId`);
    if (expectedRunId === null) expectedRunId = runId;
    else if (runId !== expectedRunId) {
      throw new RunLogError(
        'RUNLOG_VERIFICATION_FAILED',
        `Entry ${idx} runId mismatch.`
      );
    }
    if (raw.clock !== 'local') {
      throw new RunLogError(
        'RUNLOG_VERIFICATION_FAILED',
        `Entry ${idx} has unsupported clock ${String(raw.clock)}.`
      );
    }
    if (idx === 0) {
      if (raw.prevEntryDigest !== null) {
        throw new RunLogError(
          'RUNLOG_VERIFICATION_FAILED',
          'Genesis entry prevEntryDigest must be null.'
        );
      }
    } else if (raw.prevEntryDigest !== prevDigest) {
      throw new RunLogError(
        'RUNLOG_VERIFICATION_FAILED',
        `Entry ${idx} prevEntryDigest chain mismatch.`
      );
    }

    if (!isPlainRecord(raw.data)) {
      throw new RunLogError(
        'RUNLOG_VERIFICATION_FAILED',
        `Entry ${idx} data must be an object.`
      );
    }
    for (const spec of EXPECTED_SALTS_BY_KIND[kind]) {
      const fieldVal = raw.data[spec.key];
      if (spec.optional && fieldVal === null) continue;
      verifyRunLogField(spec.fieldName, fieldVal);
    }

    if (kind === 'tool.call') {
      const callId = assertValidString(raw.data.callId, 'tool.call.callId');
      if (seenToolCalls.has(callId)) {
        throw new RunLogError(
          'RUNLOG_VERIFICATION_FAILED',
          `Duplicate tool callId ${callId}.`
        );
      }
      seenToolCalls.add(callId);
    } else if (kind === 'tool.result') {
      const callId = assertValidString(raw.data.callId, 'tool.result.callId');
      if (!seenToolCalls.has(callId) || resolvedToolCalls.has(callId)) {
        throw new RunLogError(
          'RUNLOG_VERIFICATION_FAILED',
          `tool.result references unknown or already-resolved callId ${callId}.`
        );
      }
      resolvedToolCalls.add(callId);
    } else if (kind === 'approval') {
      const callId = assertValidString(raw.data.callId, 'approval.callId');
      if (!seenToolCalls.has(callId)) {
        throw new RunLogError(
          'RUNLOG_VERIFICATION_FAILED',
          `approval references unknown callId ${callId}.`
        );
      }
    } else if (kind === 'retrieval') {
      retrievalSeqs.add(seq);
    } else if (kind === 'run.completed' || kind === 'run.failed') {
      const refs = raw.data.retrievalSeqs;
      if (!Array.isArray(refs)) {
        throw new RunLogError(
          'RUNLOG_VERIFICATION_FAILED',
          `${kind} retrievalSeqs must be an array.`
        );
      }
      for (const ref of refs) {
        if (typeof ref !== 'number' || !retrievalSeqs.has(ref)) {
          throw new RunLogError(
            'RUNLOG_VERIFICATION_FAILED',
            `${kind} references non-retrieval seq ${String(ref)}.`
          );
        }
      }
      completed = true;
      finalStatus = kind === 'run.completed' ? 'ok' : 'error';
    }

    const entryDigest = assertPrefixedDigest(
      raw.entryDigest,
      `entries[${idx}].entryDigest`
    );
    const { entryDigest: _ignored, ...withoutDigest } =
      raw as unknown as RunLogEntryV1;
    const expectedDigest = computeRunLogEntryDigest(withoutDigest);
    if (entryDigest !== expectedDigest) {
      throw new RunLogError(
        'RUNLOG_VERIFICATION_FAILED',
        `Entry ${idx} entryDigest mismatch.`
      );
    }
    prevDigest = entryDigest;
  }

  return {
    ok: true,
    version: KNOLO_RUNLOG_VERSION,
    runId: expectedRunId!,
    entryCount: entries.length,
    completed,
    finalStatus,
    root: prevDigest!,
  };
}

export function verifyRunLogJsonl(jsonlText: string): RunLogVerificationReport {
  const checked = assertValidString(jsonlText, 'runlog JSONL');
  const lines = checked
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  if (lines.length === 0) {
    throw new RunLogError(
      'RUNLOG_VERIFICATION_FAILED',
      'Run log JSONL contains no entries.'
    );
  }
  const parsed = lines.map((line, index) => {
    try {
      return JSON.parse(line) as unknown;
    } catch (error) {
      throw new RunLogError(
        'RUNLOG_VERIFICATION_FAILED',
        `Run log line ${index + 1} is invalid JSON.`,
        { cause: error }
      );
    }
  });
  return verifyRunLogEntries(parsed);
}
