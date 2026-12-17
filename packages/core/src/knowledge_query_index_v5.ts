import {
  mountKnowledgeImageV5,
  type KnowledgeImageV5,
} from './knowledge_image_v5.js';
import {
  candidateObjectIdsForKnowledgeQueryIndexV1,
  createKnowledgeQueryIndexV5 as createKnowledgeQueryIndexFromImage,
  deserializeKnowledgeQueryIndexV1,
  queryIndexFromKnowledgeImageV5 as queryIndexFromMountedImage,
  serializeCompressedKnowledgeQueryIndexV1,
  serializeKnowledgeQueryIndexV1,
  verifyKnowledgeQueryIndexV5 as verifyMountedKnowledgeQueryIndexV5,
  type KnowledgeQueryIndexV1,
} from './knowledge_query_index_logic.js';

export type { KnowledgeQueryIndexV1 };
export {
  candidateObjectIdsForKnowledgeQueryIndexV1,
  deserializeKnowledgeQueryIndexV1,
  serializeCompressedKnowledgeQueryIndexV1,
  serializeKnowledgeQueryIndexV1,
};

export function createKnowledgeQueryIndexV5(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array
): KnowledgeQueryIndexV1 {
  return createKnowledgeQueryIndexFromImage(asImage(input));
}

export function verifyKnowledgeQueryIndexV5(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
  index: KnowledgeQueryIndexV1
): void {
  verifyMountedKnowledgeQueryIndexV5(asImage(input), index);
}

export function queryIndexFromKnowledgeImageV5(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array
): KnowledgeQueryIndexV1 | undefined {
  return queryIndexFromMountedImage(asImage(input));
}

function isBinaryInput(input: unknown): input is ArrayBufferLike | Uint8Array {
  return (
    input instanceof Uint8Array ||
    input instanceof ArrayBuffer ||
    (typeof SharedArrayBuffer !== 'undefined' &&
      input instanceof SharedArrayBuffer)
  );
}

function asImage(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array
): KnowledgeImageV5 {
  if (isBinaryInput(input)) {
    return mountKnowledgeImageV5(input);
  }
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    !Object.prototype.hasOwnProperty.call(input, 'bytes') ||
    !Object.prototype.hasOwnProperty.call(input, 'stateRoot') ||
    !Object.prototype.hasOwnProperty.call(input, 'objects') ||
    !(input.bytes instanceof Uint8Array)
  ) {
    throw new Error('Malformed or tampered V5 knowledge image.');
  }
  const mounted = mountKnowledgeImageV5(input.bytes);
  if (
    input.stateRoot !== mounted.stateRoot ||
    !Array.isArray(input.objects) ||
    input.objects.length !== mounted.objects.length
  ) {
    throw new Error('Malformed or tampered V5 knowledge image.');
  }
  for (let i = 0; i < mounted.objects.length; i++) {
    const candidate = input.objects[i];
    const expected = mounted.objects[i];
    if (
      !Object.prototype.hasOwnProperty.call(input.objects, i) ||
      !candidate ||
      typeof candidate !== 'object' ||
      candidate.id !== expected.id ||
      candidate.kind !== expected.kind
    ) {
      throw new Error('Malformed or tampered V5 knowledge image.');
    }
  }
  if (Object.prototype.hasOwnProperty.call(input, 'segments')) {
    if (
      !Array.isArray(input.segments) ||
      input.segments.length !== mounted.segments.length
    ) {
      throw new Error('Malformed or tampered V5 knowledge image.');
    }
    for (let i = 0; i < mounted.segments.length; i++) {
      const candidate = input.segments[i];
      const expected = mounted.segments[i];
      if (
        !Object.prototype.hasOwnProperty.call(input.segments, i) ||
        !candidate ||
        typeof candidate !== 'object' ||
        candidate.kind !== expected.kind ||
        candidate.offset !== expected.offset ||
        candidate.length !== expected.length ||
        candidate.digest !== expected.digest
      ) {
        throw new Error('Malformed or tampered V5 knowledge image.');
      }
    }
  }
  return mounted;
}
