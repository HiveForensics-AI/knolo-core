import { parseKiteCertificate } from './certificate.js';
import { KiteError } from './errors.js';
import { parseKiteDelta } from './rules.js';
import type {
  KiteCertificate,
  KiteSessionResult,
  KiteVerdict,
} from './types.js';

export function reviewKiteDelta(input: {
  certificate: unknown;
  delta: unknown;
  next: KiteSessionResult;
}): {
  invalidated: boolean;
  verdict: KiteVerdict;
  fullVerdict: KiteVerdict;
  same: boolean;
} {
  const certificate = parseKiteCertificate(input.certificate);
  const delta = parseKiteDelta(input.delta);
  if (delta.fromStateRoot !== certificate.stateRoot) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Delta fromStateRoot does not match the certificate.',
      'delta.fromStateRoot'
    );
  }
  if (delta.toStateRoot !== input.next.stateRoot) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Delta toStateRoot does not match the next image.',
      'delta.toStateRoot'
    );
  }
  assertSameContract(certificate, input.next);
  const invalidated =
    overlaps(delta.changedObligationIds, certificate.obligationIds) ||
    overlaps(delta.retractedSources, certificate.sourcePartitions) ||
    overlaps(delta.insertedCollections, certificate.negativeCollections);
  const fullVerdict = input.next.verdict;
  const verdict = invalidated ? fullVerdict : certificate.verdict;
  return {
    invalidated,
    verdict,
    fullVerdict,
    same: verdict === fullVerdict,
  };
}

/**
 * A reused verdict is only meaningful for the same question, asOf, and
 * obligation set. Otherwise the certificate answers a different contract.
 */
function assertSameContract(
  certificate: KiteCertificate,
  next: KiteSessionResult
): void {
  if (next.question !== certificate.question) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Next result answers a different question than the certificate.',
      'next.question'
    );
  }
  if (next.asOf !== certificate.asOf) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Next result uses a different asOf than the certificate.',
      'next.asOf'
    );
  }
  if (!sameList(next.dependencies.obligationIds, certificate.obligationIds)) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Next result checks different obligations than the certificate.',
      'next.obligationIds'
    );
  }
  if (
    !sameList(
      next.dependencies.negativeCollections,
      certificate.negativeCollections
    )
  ) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Next result uses different negative collections than the certificate.',
      'next.negativeCollections'
    );
  }
}

function sameList(left: readonly string[], right: readonly string[]): boolean {
  return (
    left.length === right.length &&
    left.every((item, index) => item === right[index])
  );
}

function overlaps(left: readonly string[], right: readonly string[]): boolean {
  const known = new Set(right);
  return left.some((item) => known.has(item));
}
