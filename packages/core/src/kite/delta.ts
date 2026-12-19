import { parseKiteCertificate } from './certificate.js';
import { KiteError } from './errors.js';
import { parseKiteDelta } from './rules.js';
import {
  KITE_VERDICTS,
  type KiteCertificate,
  type KiteSessionResult,
  type KiteVerdict,
} from './types.js';

type SnappedNextResult = {
  stateRoot: string;
  question: string;
  asOf: string | null;
  semanticRoot: string | null;
  verdict: KiteVerdict;
  obligationIds: string[];
  negativeCollections: string[];
};

const VALID_VERDICTS = new Set<string>(KITE_VERDICTS);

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
  if (!isObjectRecord(input)) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Delta review input must be an object.',
      'input'
    );
  }
  const rawCertificate = ownField(input, 'certificate');
  const rawDelta = ownField(input, 'delta');
  const rawNext = ownField(input, 'next');

  const certificate = parseKiteCertificate(rawCertificate);
  const delta = parseKiteDelta(rawDelta);
  const next = snapshotNextResult(rawNext);

  if (delta.fromStateRoot !== certificate.stateRoot) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Delta fromStateRoot does not match the certificate.',
      'delta.fromStateRoot'
    );
  }
  if (delta.toStateRoot !== next.stateRoot) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Delta toStateRoot does not match the next image.',
      'delta.toStateRoot'
    );
  }
  assertSameContract(certificate, next);
  const invalidated =
    overlaps(delta.changedObligationIds, certificate.obligationIds) ||
    overlaps(delta.retractedSources, certificate.sourcePartitions) ||
    overlaps(delta.insertedCollections, certificate.negativeCollections);
  const fullVerdict = next.verdict;
  const verdict = invalidated ? fullVerdict : certificate.verdict;
  return {
    invalidated,
    verdict,
    fullVerdict,
    same: verdict === fullVerdict,
  };
}

function own(value: object, key: string | number): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function ownField(value: object, key: string | number): unknown {
  return own(value, key)
    ? (value as Record<string | number, unknown>)[key]
    : undefined;
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function snapshotDenseStringList(value: unknown, path: string): string[] {
  if (!Array.isArray(value)) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      `${path} must be a string array.`,
      path
    );
  }
  const copy: string[] = [];
  for (let i = 0; i < value.length; i += 1) {
    if (!own(value, i)) {
      throw new KiteError(
        'KITE_DELTA_INVALID',
        `${path} must not be sparse.`,
        path
      );
    }
    const item = value[i];
    if (typeof item !== 'string') {
      throw new KiteError(
        'KITE_DELTA_INVALID',
        `${path} must contain only strings.`,
        path
      );
    }
    copy.push(item);
  }
  return copy;
}

function snapshotNextResult(value: unknown): SnappedNextResult {
  if (!isObjectRecord(value)) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Next result must be an object.',
      'next'
    );
  }
  const stateRoot = ownField(value, 'stateRoot');
  if (typeof stateRoot !== 'string' || stateRoot.length === 0) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Next result stateRoot must be a non-empty string.',
      'next.stateRoot'
    );
  }
  const question = ownField(value, 'question');
  if (typeof question !== 'string') {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Next result question must be a string.',
      'next.question'
    );
  }
  const asOf = ownField(value, 'asOf');
  if (asOf !== null && typeof asOf !== 'string') {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Next result asOf must be a string or null.',
      'next.asOf'
    );
  }
  const semanticRoot = ownField(value, 'semanticRoot');
  if (semanticRoot !== null && typeof semanticRoot !== 'string') {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Next result semanticRoot must be a string or null.',
      'next.semanticRoot'
    );
  }
  const verdict = ownField(value, 'verdict');
  if (typeof verdict !== 'string' || !VALID_VERDICTS.has(verdict)) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Next result verdict must be a valid KITE verdict.',
      'next.verdict'
    );
  }
  const dependencies = ownField(value, 'dependencies');
  if (!isObjectRecord(dependencies)) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Next result dependencies must be an object.',
      'next.dependencies'
    );
  }
  const obligationIds = snapshotDenseStringList(
    ownField(dependencies, 'obligationIds'),
    'next.obligationIds'
  );
  const negativeCollections = snapshotDenseStringList(
    ownField(dependencies, 'negativeCollections'),
    'next.negativeCollections'
  );
  return {
    stateRoot,
    question,
    asOf,
    semanticRoot,
    verdict: verdict as KiteVerdict,
    obligationIds,
    negativeCollections,
  };
}

/**
 * A reused verdict is only meaningful for the same question, asOf,
 * semanticRoot, and obligation/negative-collection sets. Otherwise the
 * certificate answers a different contract.
 */
function assertSameContract(
  certificate: KiteCertificate,
  next: SnappedNextResult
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
  if (next.semanticRoot !== certificate.semanticRoot) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Next result uses a different semanticRoot than the certificate.',
      'next.semanticRoot'
    );
  }
  if (!sameList(next.obligationIds, certificate.obligationIds)) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Next result checks different obligations than the certificate.',
      'next.obligationIds'
    );
  }
  if (!sameList(next.negativeCollections, certificate.negativeCollections)) {
    throw new KiteError(
      'KITE_DELTA_INVALID',
      'Next result uses different negative collections than the certificate.',
      'next.negativeCollections'
    );
  }
}

function sameList(left: readonly string[], right: readonly string[]): boolean {
  if (left.length !== right.length) return false;
  for (let i = 0; i < left.length; i += 1) {
    if (left[i] !== right[i]) return false;
  }
  return true;
}

function overlaps(left: readonly string[], right: readonly string[]): boolean {
  const known = new Set(right);
  return left.some((item) => known.has(item));
}
