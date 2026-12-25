/** The answer of a signature check when WebCrypto has no Ed25519. */
export const ED25519_UNSUPPORTED =
  'WebCrypto in this runtime does not support Ed25519, so the signature was not checked.';

/**
 * WebCrypto refuses an algorithm that it does not know with NotSupportedError.
 * That says nothing about the signature, so it must not look like a wrong one.
 */
export function isUnsupportedAlgorithm(error: unknown): boolean {
  try {
    return (error as { name?: unknown }).name === 'NotSupportedError';
  } catch {
    return false;
  }
}
