---
name: hmac-raw-body-and-timing
description: Verify webhook HMAC signatures over exact raw request bytes using constant-time comparison and rotation-safe secret lists.
---

# Webhook HMAC Raw-Body and Timing Checks

## Hazard

Re-serializing a parsed JSON body (`JSON.stringify(req.body)`) before computing
an HMAC almost never matches the sender's bytes because whitespace, key order,
Unicode escaping, and number formatting differ. Comparing MAC digests with
`===` or calling `crypto.timingSafeEqual` without normalizing buffer lengths
either leaks timing information or throws `RangeError` on malformed headers.

## Rules

1. Capture the exact raw UTF-8/binary request bytes before any JSON parser runs
   (for example via a dedicated raw-body middleware on the webhook route).
2. Compute the expected digest over the exact signed payload format specified by
   the sender (commonly `${timestamp}.${rawBody}` or raw body bytes directly)
   using HMAC-SHA256.
3. Parse the candidate digest into raw bytes (strict hex or base64 decoding,
   rejecting non-canonical or truncated strings) and compare with
   `crypto.timingSafeEqual` only after confirming equal byte lengths:

```js
import { createHmac, timingSafeEqual } from 'node:crypto';

export function verifyHmacSha256Hex(rawBody, signatureHex, secrets) {
  if (!/^[0-9a-f]{64}$/i.test(signatureHex)) return false;
  const candidate = Buffer.from(signatureHex, 'hex');
  for (const secret of secrets) {
    // An empty secret is a valid key that anyone can sign with.
    if (!secret) throw new Error('Webhook secret is empty');
    const expected = createHmac('sha256', secret).update(rawBody).digest();
    if (
      candidate.length === expected.length &&
      timingSafeEqual(candidate, expected)
    ) {
      return true;
    }
  }
  return false;
}
```

4. Support multiple active signing secrets (current + previous during rotation)
   and multiple versioned signatures in the signature header so key rotation
   never causes a delivery outage.
5. Reject requests with missing, empty, or unsupported signature scheme
   prefixes instead of falling back to unsigned processing.

## Checklist

- [ ] Webhook route receives unparsed `Buffer` bytes, never `JSON.stringify(req.body)`.
- [ ] Digest comparison uses `timingSafeEqual` on decoded fixed-length byte buffers.
- [ ] Key rotation accepts both active and retiring secrets for a bounded overlap window.
- [ ] A missing or empty secret stops the check instead of becoming the key.
- [ ] Signature header parsing rejects malformed hex/base64 and unknown versions fail-closed.
