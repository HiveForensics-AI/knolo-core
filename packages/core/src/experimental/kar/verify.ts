import { hasBuiltInSlot } from '../../utils/builtin_slots.js';
import { canonicalize } from './canonicalize.js';
import { evaluateKarProjection } from './evaluate.js';
import { createKarSession, evaluateKar, type KarSession } from './session.js';
import { KarError, type KarEvaluation, type KarResult, type Status } from './types.js';
import { certificateOf } from './validate.js';
import type { KarImageInput } from './v5.js';

export type KarVerification = {
  ok: boolean;
  code: string;
  reason: string;
  status?: Status;
};

const RESULT_FIELDS = [
  'version',
  'status',
  'evidenceIds',
  'choices',
  'frontiers',
  'witnesses',
  'decision',
  'roots',
] as const;
const ROOT_FIELDS = [
  'knowledgeRoot',
  'semanticRoot',
  'queryRoot',
  'planRoot',
  'anchorRoot',
  'frontierRoot',
  'frontierWitnessRoot',
  'evidenceSetRoot',
  'decisionRoot',
  'karRoot',
] as const;

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const ERROR_IS_ERROR =
  typeof (Error as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;

type ReadFieldResult =
  | { ok: true; present: boolean; value: unknown }
  | { ok: false };

function readOwnField(record: object, key: string): ReadFieldResult {
  try {
    if (!REFLECT_APPLY(HAS_OWN, record, [key])) {
      return { ok: true, present: false, value: undefined };
    }
    return {
      ok: true,
      present: true,
      value: (record as Record<string, unknown>)[key],
    };
  } catch {
    return { ok: false };
  }
}

function hasBuiltinBrand(value: object): boolean {
  // hasBuiltInSlot does not cover errors, and a tag can hide one.
  return (
    ERROR_IS_ERROR?.(value) ||
    value instanceof Error ||
    REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag]) ||
    REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]' ||
    hasBuiltInSlot(value)
  );
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) {
      const grandProto = OBJ_GET_PROTOTYPE_OF(proto);
      if (grandProto !== null) return false;
      if (REFLECT_APPLY(HAS_OWN, proto, [Symbol.toStringTag])) return false;
    }
    if (hasBuiltinBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function safeCanonicalize(value: unknown): { ok: true; value: string } | { ok: false } {
  try {
    return { ok: true, value: canonicalize(value) };
  } catch {
    return { ok: false };
  }
}

/**
 * Recompute a certificate from image bytes, the sidecar, the proposition, and the plan.
 * Caller indexes are not accepted. A mounted image is remounted from its bytes.
 */
export function verifyKar(input: {
  image: KarImageInput;
  graph: unknown;
  proposition: string;
  plan: unknown;
  result: unknown;
}): KarVerification {
  if (!isPlainRecord(input)) {
    return {
      ok: false,
      code: 'KAR_INPUT_INVALID',
      reason: 'Verification input must be a plain object.',
    };
  }
  const imageField = readOwnField(input, 'image');
  const graphField = readOwnField(input, 'graph');
  const propositionField = readOwnField(input, 'proposition');
  const planField = readOwnField(input, 'plan');
  const resultField = readOwnField(input, 'result');
  if (
    !imageField.ok ||
    !graphField.ok ||
    !propositionField.ok ||
    !planField.ok ||
    !resultField.ok
  ) {
    return {
      ok: false,
      code: 'KAR_INPUT_INVALID',
      reason: 'Verification input fields could not be read.',
    };
  }
  let session: KarSession;
  try {
    session = createKarSession({
      image: imageField.value as KarImageInput,
      graph: graphField.value,
    });
  } catch (error) {
    if (error instanceof KarError) {
      return { ok: false, code: error.code, reason: error.message };
    }
    throw error;
  }
  const actual = evaluateKar(session, {
    proposition: propositionField.value as string,
    plan: planField.value,
  });
  return compareClaim(actual, resultField.value, propositionField.value as string);
}

/** Recompute the frozen research certificate. This is the differential verifier. */
export function verifyKarProjection(
  image: unknown,
  graph: unknown,
  proposition: unknown,
  plan: unknown,
  result: unknown
): KarVerification {
  const actual = evaluateKarProjection(image, graph, proposition, plan);
  if (!isPlainRecord(result)) {
    return {
      ok: false,
      code: 'KAR_RESULT_INVALID',
      reason: 'The claimed result is not a KAR certificate.',
      status: actual.status,
    };
  }
  let claimed: KarResult | null;
  try {
    claimed = certificateOf(result);
  } catch {
    return {
      ok: false,
      code: 'KAR_RESULT_INVALID',
      reason: 'The claimed result is not a KAR certificate.',
    };
  }
  if (!claimed) {
    return {
      ok: false,
      code: 'KAR_RESULT_INVALID',
      reason: 'The claimed result is not a KAR certificate.',
    };
  }
  const actualCanon = safeCanonicalize(actual);
  const claimedCanon = safeCanonicalize(claimed);
  if (!actualCanon.ok || !claimedCanon.ok) {
    return {
      ok: false,
      code: 'KAR_RESULT_INVALID',
      reason: 'The claimed result could not be canonicalized.',
      status: actual.status,
    };
  }
  if (actualCanon.value !== claimedCanon.value) {
    return {
      ok: false,
      code: 'KAR_RESULT_MISMATCH',
      reason: mismatchReason(actual, claimed),
      status: actual.status,
    };
  }
  return { ok: true, code: 'VERIFIED', reason: '', status: actual.status };
}

function compareClaim(
  actual: KarEvaluation,
  claimedInput: unknown,
  proposition: string
): KarVerification {
  if (!isPlainRecord(claimedInput)) {
    return {
      ok: false,
      code: 'KAR_RESULT_INVALID',
      reason: 'The claimed result is not a KAR certificate.',
      status: actual.status,
    };
  }
  const certField = readOwnField(claimedInput, 'certificate');
  if (!certField.ok) {
    return {
      ok: false,
      code: 'KAR_RESULT_INVALID',
      reason: 'The claimed result envelope could not be read.',
      status: actual.status,
    };
  }
  const isEnvelope = certField.present;
  if (isEnvelope && !isPlainRecord(certField.value)) {
    return {
      ok: false,
      code: 'KAR_RESULT_INVALID',
      reason: 'The claimed result is not a KAR certificate.',
      status: actual.status,
    };
  }
  const claimTarget = isEnvelope ? certField.value : claimedInput;
  let claimed: KarResult | null;
  try {
    claimed = certificateOf(claimTarget);
  } catch {
    return {
      ok: false,
      code: 'KAR_RESULT_INVALID',
      reason: 'The claimed result is not a KAR certificate.',
      status: actual.status,
    };
  }
  if (!claimed || claimed !== claimTarget) {
    return {
      ok: false,
      code: 'KAR_RESULT_INVALID',
      reason: 'The claimed result is not a KAR certificate.',
      status: actual.status,
    };
  }
  const actualCanon = safeCanonicalize(actual.certificate);
  const claimedCanon = safeCanonicalize(claimed);
  if (!actualCanon.ok || !claimedCanon.ok) {
    return {
      ok: false,
      code: 'KAR_RESULT_INVALID',
      reason: 'The claimed result could not be canonicalized.',
      status: actual.status,
    };
  }
  if (actualCanon.value !== claimedCanon.value) {
    return {
      ok: false,
      code: 'KAR_RESULT_MISMATCH',
      reason: mismatchReason(actual.certificate, claimed),
      status: actual.status,
    };
  }
  if (!isEnvelope) {
    return { ok: true, code: 'VERIFIED', reason: '', status: actual.status };
  }

  const envelope = claimedInput;
  const experimentalField = readOwnField(envelope, 'experimental');
  const propositionField = readOwnField(envelope, 'proposition');
  const planField = readOwnField(envelope, 'plan');
  const imageField = readOwnField(envelope, 'image');
  const selectedEvidenceField = readOwnField(envelope, 'selectedEvidence');
  const codeField = readOwnField(envelope, 'code');
  const statusField = readOwnField(envelope, 'status');
  const frontiersField = readOwnField(envelope, 'frontiers');
  const witnessesField = readOwnField(envelope, 'witnesses');

  if (
    !experimentalField.ok ||
    !propositionField.ok ||
    !planField.ok ||
    !imageField.ok ||
    !selectedEvidenceField.ok ||
    !codeField.ok ||
    !statusField.ok ||
    !frontiersField.ok ||
    !witnessesField.ok
  ) {
    return {
      ok: false,
      code: 'KAR_RESULT_INVALID',
      reason: 'The claimed result envelope could not be read.',
      status: actual.status,
    };
  }

  if (
    experimentalField.present &&
    experimentalField.value !== undefined &&
    experimentalField.value !== true
  ) {
    return {
      ok: false,
      code: 'KAR_RESULT_MISMATCH',
      reason: 'experimental flag mismatch',
      status: actual.status,
    };
  }
  if (
    propositionField.present &&
    propositionField.value !== undefined &&
    propositionField.value !== proposition
  ) {
    return {
      ok: false,
      code: 'KAR_RESULT_MISMATCH',
      reason: 'proposition mismatch',
      status: actual.status,
    };
  }
  const canonicalChecks: Array<
    [ReadFieldResult & { ok: true }, unknown, string]
  > = [
    [planField, actual.plan, 'plan mismatch'],
    [imageField, actual.image, 'image identity mismatch'],
    [selectedEvidenceField, actual.selectedEvidence, 'selected evidence mismatch'],
    [frontiersField, actual.frontiers, 'frontier mismatch'],
    [witnessesField, actual.witnesses, 'witness mismatch'],
  ];
  for (const [field, expected, reason] of canonicalChecks) {
    if (!field.present || field.value === undefined) continue;
    const fieldCanon = safeCanonicalize(field.value);
    if (!fieldCanon.ok) {
      return {
        ok: false,
        code: 'KAR_RESULT_INVALID',
        reason,
        status: actual.status,
      };
    }
    const expectedCanon = safeCanonicalize(expected);
    if (!expectedCanon.ok || fieldCanon.value !== expectedCanon.value) {
      return {
        ok: false,
        code: 'KAR_RESULT_MISMATCH',
        reason,
        status: actual.status,
      };
    }
  }
  if (
    codeField.present &&
    codeField.value !== undefined &&
    codeField.value !== actual.code
  ) {
    return {
      ok: false,
      code: 'KAR_RESULT_MISMATCH',
      reason: 'status code mismatch',
      status: actual.status,
    };
  }
  if (
    statusField.present &&
    statusField.value !== undefined &&
    statusField.value !== actual.status
  ) {
    return {
      ok: false,
      code: 'KAR_RESULT_MISMATCH',
      reason: 'status mismatch',
      status: actual.status,
    };
  }
  return { ok: true, code: 'VERIFIED', reason: '', status: actual.status };
}

function mismatchReason(actual: KarResult, claimed: KarResult): string {
  for (const field of RESULT_FIELDS) {
    const claimedFieldRead = readOwnField(claimed, field);
    if (!claimedFieldRead.ok) {
      return `field mismatch ${field}`;
    }
    const actualField = safeCanonicalize(actual[field]);
    const claimedField = safeCanonicalize(claimedFieldRead.value);
    if (actualField.ok && claimedField.ok && actualField.value === claimedField.value) {
      continue;
    }
    if (field === 'roots' && isPlainRecord(claimedFieldRead.value)) {
      for (const root of ROOT_FIELDS) {
        const claimedRoot = readOwnField(claimedFieldRead.value, root);
        if (!claimedRoot.ok || actual.roots[root] !== claimedRoot.value) {
          return `root mismatch ${root}`;
        }
      }
    }
    if (field === 'status') {
      return `status ${actual.status} did not match ${String(claimedFieldRead.value)}`;
    }
    return `field mismatch ${field}`;
  }
  return 'certificate mismatch';
}
