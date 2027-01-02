import { canonicalCbor, digestDomain, type CborValue } from '@knolo/core';

export function manifestRoot(value: unknown): string {
  return digestDomain(
    'case-timeline-manifest',
    canonicalCbor(value as CborValue)
  );
}

export function imageByteSha256(bytes: Uint8Array): string {
  return digestDomain('case-timeline-image', bytes);
}
