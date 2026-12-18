import { canonicalize } from './canonicalize.js';
import { evaluateKarProjection } from './evaluate.js';
import { prepareImage } from './graph.js';
import { validatePlan } from './plan.js';
import { createKarSession, evaluateKar, type KarSession } from './session.js';
import {
  KAR_API,
  KAR_VERSION,
  KarError,
  karStatusCode,
  type KarEvaluation,
  type KarResult,
  type KarSelectedEvidence,
  type Status,
} from './types.js';
import { hasOwn, isPlainObject, isStrictJsonValue, rawCertificateOf } from './validate.js';
import type { KarImageInput } from './v5.js';

export type KarVerification = {
  ok: boolean;
  code: string;
  reason: string;
  status?: Status;
};

const RESULT_FIELDS = ['version', 'status', 'evidenceIds', 'choices', 'frontiers', 'witnesses', 'decision', 'roots'] as const;
const ROOT_FIELDS = [
  'knowledgeRoot', 'semanticRoot', 'queryRoot', 'planRoot', 'anchorRoot', 'frontierRoot',
  'frontierWitnessRoot', 'evidenceSetRoot', 'decisionRoot', 'karRoot',
] as const;
const ENVELOPE_FIELDS = [
  'experimental', 'api', 'version', 'status', 'code', 'proposition', 'plan',
  'image', 'frontiers', 'selectedEvidence', 'witnesses', 'certificate',
] as const;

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
  let session: KarSession;
  try {
    session = createKarSession({ image: input.image, graph: input.graph });
  } catch (error) {
    if (error instanceof KarError) return { ok: false, code: error.code, reason: error.message };
    throw error;
  }
  const actual = evaluateKar(session, { proposition: input.proposition, plan: input.plan });
  return compareClaim(actual, input.result, input.proposition);
}

/** Recompute the frozen research certificate. This is the differential verifier. */
export function verifyKarProjection(image: unknown, graph: unknown, proposition: unknown, plan: unknown, result: unknown): KarVerification {
  const actual = evaluateKarProjection(image, graph, proposition, plan);
  if (!isPlainObject(result) || !isStrictJsonValue(result)) {
    return { ok: false, code: 'KAR_RESULT_INVALID', reason: 'The claimed result is not a KAR certificate.', status: actual.status };
  }
  const isEnvelope = hasOwn(result, 'certificate');
  if (isEnvelope) {
    const inner = result.certificate;
    if (!isPlainObject(inner) || hasOwn(inner, 'certificate')) {
      return { ok: false, code: 'KAR_RESULT_INVALID', reason: 'The claimed result is not a KAR certificate.', status: actual.status };
    }
    const claimed = rawCertificateOf(inner);
    if (!claimed) {
      return { ok: false, code: 'KAR_RESULT_INVALID', reason: 'The claimed result is not a KAR certificate.', status: actual.status };
    }
    if (canonicalize(actual) !== canonicalize(claimed)) {
      return { ok: false, code: 'KAR_RESULT_MISMATCH', reason: mismatchReason(actual, claimed), status: actual.status };
    }
    const prepared = prepareImage(image);
    const choiceById = new Map(actual.choices.map((choice) => [choice.evidenceId, choice]));
    const expectedSelectedEvidence: KarSelectedEvidence[] = actual.evidenceIds.map((id) => {
      const row: KarSelectedEvidence = { id, frontiers: choiceById.get(id)?.frontiers ?? [] };
      const text = prepared?.texts.get(id);
      if (text !== undefined) row.text = text;
      return row;
    });
    return verifyEnvelopeFields(result, {
      proposition,
      plan: validatePlan(plan),
      image: {
        stateRoot: null,
        knowledgeRoot: actual.roots.knowledgeRoot,
        objectRoot: null,
        commitDigest: null,
      },
      selectedEvidence: expectedSelectedEvidence,
      code: karStatusCode(actual.status),
      status: actual.status,
      frontiers: actual.frontiers,
      witnesses: actual.witnesses,
    });
  }
  const claimed = rawCertificateOf(result);
  if (!claimed) return { ok: false, code: 'KAR_RESULT_INVALID', reason: 'The claimed result is not a KAR certificate.' };
  if (canonicalize(actual) !== canonicalize(claimed)) {
    return { ok: false, code: 'KAR_RESULT_MISMATCH', reason: mismatchReason(actual, claimed), status: actual.status };
  }
  return { ok: true, code: 'VERIFIED', reason: '', status: actual.status };
}

function compareClaim(actual: KarEvaluation, claimedInput: unknown, proposition: string): KarVerification {
  if (!isPlainObject(claimedInput) || !isStrictJsonValue(claimedInput)) {
    return { ok: false, code: 'KAR_RESULT_INVALID', reason: 'The claimed result is not a KAR certificate.', status: actual.status };
  }
  const isEnvelope = hasOwn(claimedInput, 'certificate');
  if (isEnvelope) {
    const inner = claimedInput.certificate;
    if (!isPlainObject(inner) || hasOwn(inner, 'certificate')) {
      return { ok: false, code: 'KAR_RESULT_INVALID', reason: 'The claimed result is not a KAR certificate.', status: actual.status };
    }
    const claimed = rawCertificateOf(inner);
    if (!claimed) {
      return { ok: false, code: 'KAR_RESULT_INVALID', reason: 'The claimed result is not a KAR certificate.', status: actual.status };
    }
    if (canonicalize(actual.certificate) !== canonicalize(claimed)) {
      return { ok: false, code: 'KAR_RESULT_MISMATCH', reason: mismatchReason(actual.certificate, claimed), status: actual.status };
    }
    return verifyEnvelopeFields(claimedInput, {
      proposition,
      plan: actual.plan,
      image: actual.image,
      selectedEvidence: actual.selectedEvidence,
      code: actual.code,
      status: actual.status,
      frontiers: actual.frontiers,
      witnesses: actual.witnesses,
    });
  }
  const claimed = rawCertificateOf(claimedInput);
  if (!claimed) return { ok: false, code: 'KAR_RESULT_INVALID', reason: 'The claimed result is not a KAR certificate.', status: actual.status };
  if (canonicalize(actual.certificate) !== canonicalize(claimed)) {
    return { ok: false, code: 'KAR_RESULT_MISMATCH', reason: mismatchReason(actual.certificate, claimed), status: actual.status };
  }
  return { ok: true, code: 'VERIFIED', reason: '', status: actual.status };
}

function verifyEnvelopeFields(
  envelope: Record<string, unknown>,
  expected: {
    proposition: unknown;
    plan: unknown;
    image: unknown;
    selectedEvidence: unknown;
    code: string | null;
    status: Status;
    frontiers: unknown;
    witnesses: unknown;
  },
): KarVerification {
  for (const key of Object.keys(envelope)) {
    if (!(ENVELOPE_FIELDS as readonly string[]).includes(key)) {
      return { ok: false, code: 'KAR_RESULT_MISMATCH', reason: `unexpected envelope field ${key}`, status: expected.status };
    }
  }
  if (hasOwn(envelope, 'experimental') && envelope.experimental !== true) {
    return { ok: false, code: 'KAR_RESULT_MISMATCH', reason: 'experimental flag mismatch', status: expected.status };
  }
  if (hasOwn(envelope, 'api') && envelope.api !== KAR_API) {
    return { ok: false, code: 'KAR_RESULT_MISMATCH', reason: 'api mismatch', status: expected.status };
  }
  if (hasOwn(envelope, 'version') && envelope.version !== KAR_VERSION) {
    return { ok: false, code: 'KAR_RESULT_MISMATCH', reason: 'version mismatch', status: expected.status };
  }
  if (hasOwn(envelope, 'proposition') && envelope.proposition !== expected.proposition) {
    return { ok: false, code: 'KAR_RESULT_MISMATCH', reason: 'proposition mismatch', status: expected.status };
  }
  if (hasOwn(envelope, 'plan') && canonicalize(envelope.plan) !== canonicalize(expected.plan)) {
    return { ok: false, code: 'KAR_RESULT_MISMATCH', reason: 'plan mismatch', status: expected.status };
  }
  if (hasOwn(envelope, 'image') && canonicalize(envelope.image) !== canonicalize(expected.image)) {
    return { ok: false, code: 'KAR_RESULT_MISMATCH', reason: 'image identity mismatch', status: expected.status };
  }
  if (hasOwn(envelope, 'selectedEvidence') && canonicalize(envelope.selectedEvidence) !== canonicalize(expected.selectedEvidence)) {
    return { ok: false, code: 'KAR_RESULT_MISMATCH', reason: 'selected evidence mismatch', status: expected.status };
  }
  if (hasOwn(envelope, 'code') && envelope.code !== expected.code) {
    return { ok: false, code: 'KAR_RESULT_MISMATCH', reason: 'status code mismatch', status: expected.status };
  }
  if (hasOwn(envelope, 'status') && envelope.status !== expected.status) {
    return { ok: false, code: 'KAR_RESULT_MISMATCH', reason: 'status mismatch', status: expected.status };
  }
  if (hasOwn(envelope, 'frontiers') && canonicalize(envelope.frontiers) !== canonicalize(expected.frontiers)) {
    return { ok: false, code: 'KAR_RESULT_MISMATCH', reason: 'frontier mismatch', status: expected.status };
  }
  if (hasOwn(envelope, 'witnesses') && canonicalize(envelope.witnesses) !== canonicalize(expected.witnesses)) {
    return { ok: false, code: 'KAR_RESULT_MISMATCH', reason: 'witness mismatch', status: expected.status };
  }
  return { ok: true, code: 'VERIFIED', reason: '', status: expected.status };
}

function mismatchReason(actual: KarResult, claimed: KarResult): string {
  for (const field of RESULT_FIELDS) {
    if (canonicalize(actual[field]) === canonicalize(claimed[field])) continue;
    if (field === 'roots') {
      for (const root of ROOT_FIELDS) {
        if (actual.roots[root] !== claimed.roots[root]) return `root mismatch ${root}`;
      }
    }
    if (field === 'status') return `status ${actual.status} did not match ${claimed.status}`;
    return `field mismatch ${field}`;
  }
  return 'certificate mismatch';
}
