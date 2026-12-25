import {
  asBytes,
  mountKnowledgeImageV5,
  type KnowledgeImageV5,
} from './knowledge_image_v5.js';

const verifiedImages = new WeakMap<KnowledgeImageV5, KnowledgeImageV5>();

/**
 * Mounts `input`, or returns the image mounted for the same object before.
 *
 * A caller can change a mounted image, so reads must not trust its objects and
 * start again from its bytes. What a mount returns depends on the bytes alone:
 * the earlier mount is still right when every byte is still the same.
 *
 * The result is shared between calls. Do not change it or hand it out.
 */
export function mountVerifiedImage(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array
): KnowledgeImageV5 {
  if (!isKnowledgeImage(input)) return mountKnowledgeImageV5(input);
  // A private copy, with the same type check as a mount.
  const bytes = asBytes(input.bytes);
  const known = verifiedImages.get(input);
  if (known && sameBytes(known.bytes, bytes)) return known;
  const mounted = mountKnowledgeImageV5(bytes);
  verifiedImages.set(input, mounted);
  return mounted;
}

export function isKnowledgeImage(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array
): input is KnowledgeImageV5 {
  return (
    typeof input === 'object' &&
    input !== null &&
    'stateRoot' in input &&
    'objects' in input
  );
}

/** Both arrays own their whole buffer, so four bytes compare at a time. */
function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  const words = a.length >>> 2;
  const left = new Uint32Array(a.buffer, 0, words);
  const right = new Uint32Array(b.buffer, 0, words);
  for (let i = 0; i < words; i++) if (left[i] !== right[i]) return false;
  for (let i = words * 4; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
