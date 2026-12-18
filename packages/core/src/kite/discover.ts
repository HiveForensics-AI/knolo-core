import { resolveCortexPolicy } from '../cortex/policy.js';
import {
  mountCortexImage,
  retrieveHits,
  type CortexMounted,
} from '../cortex/retrieve.js';
import { KiteError } from './errors.js';
import type { KiteObligation, KiteRetrieval } from './types.js';

const RETRIEVAL_POLICY = resolveCortexPolicy({
  maxRounds: 1,
  maxCandidatesPerRound: 20,
});

/**
 * One bounded V5 chunk search for one obligation.
 * A retrieval without an obligation id is a failure.
 */
export function namedRetrieval(
  obligationId: string,
  query: string,
  normalizedQuery: string,
  hitIds: readonly string[]
): KiteRetrieval {
  if (typeof obligationId !== 'string' || obligationId.trim().length === 0) {
    throw new KiteError(
      'KITE_OBLIGATION_UNBOUND',
      'A retrieval must name an obligation.',
      'obligationId'
    );
  }
  if (typeof query !== 'string' || query.trim().length === 0) {
    throw new KiteError(
      'KITE_OBLIGATION_UNBOUND',
      'A retrieval must provide a non-empty query.',
      'query'
    );
  }
  if (typeof normalizedQuery !== 'string' || normalizedQuery.trim().length === 0) {
    throw new KiteError(
      'KITE_OBLIGATION_UNBOUND',
      'A retrieval must provide a non-empty normalized query.',
      'normalizedQuery'
    );
  }
  if (!Array.isArray(hitIds)) {
    throw new KiteError(
      'KITE_OBLIGATION_UNBOUND',
      'A retrieval hitIds list must be an array of non-empty strings.',
      'hitIds'
    );
  }
  const copied: string[] = [];
  for (let i = 0; i < hitIds.length; i += 1) {
    if (
      !Object.prototype.hasOwnProperty.call(hitIds, i) ||
      typeof hitIds[i] !== 'string' ||
      hitIds[i].length === 0
    ) {
      throw new KiteError(
        'KITE_OBLIGATION_UNBOUND',
        'A retrieval hitIds list must contain only non-empty strings.',
        'hitIds'
      );
    }
    copied.push(hitIds[i]);
  }
  return {
    obligationId,
    query,
    normalizedQuery,
    hitIds: copied,
  };
}

export async function discoverObligation(
  mounted: CortexMounted,
  obligation: KiteObligation
): Promise<{ hitIds: string[]; sources: string[]; retrieval: KiteRetrieval }> {
  if (!mounted.v5) {
    throw new KiteError(
      'KITE_IMAGE_INVALID',
      'KITE phase 1 reads a V5 Knowledge Image.',
      'image'
    );
  }
  const retrieved = await retrieveHits(
    mounted,
    RETRIEVAL_POLICY,
    obligation.term,
    undefined
  );
  const hitIds = retrieved.hits.map((hit) => hit.id);
  const sources = [
    ...new Set(
      retrieved.hits.flatMap((hit) => (hit.source ? [hit.source] : []))
    ),
  ].sort();
  return {
    hitIds,
    sources,
    retrieval: namedRetrieval(
      obligation.id,
      obligation.term,
      retrieved.normalizedQuery,
      hitIds
    ),
  };
}

export function mountKiteImage(image: Uint8Array | ArrayBuffer): CortexMounted {
  if (!(image instanceof Uint8Array) && !(image instanceof ArrayBuffer)) {
    throw new KiteError(
      'KITE_IMAGE_INVALID',
      'KITE image input must be a Uint8Array or ArrayBuffer.',
      'image'
    );
  }
  try {
    const mounted = mountCortexImage(image);
    if (!mounted.v5) {
      throw new KiteError(
        'KITE_IMAGE_INVALID',
        'KITE phase 1 reads a V5 Knowledge Image.',
        'image'
      );
    }
    return mounted;
  } catch (error) {
    if (error instanceof KiteError) throw error;
    const message =
      error instanceof Error ? error.message : 'Image is invalid.';
    throw new KiteError('KITE_IMAGE_INVALID', message, 'image', error);
  }
}
