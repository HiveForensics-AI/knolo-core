# DKIM Key Hygiene, Canonicalization, and Selector Rotation

DKIM attaches a cryptographic signature (`DKIM-Signature` header) binding selected headers (`h=`) and body hash (`bh=`) to a signing domain (`d=`) and DNS selector (`s=`, queried at `<s>._domainkey.<d>`).

## Signing invariants that survive real-world mail relays

- Use **2048-bit RSA** keys (split across quoted 255-byte TXT chunks cleanly in DNS) or dual-sign with `ed25519-sha256` + `rsa-sha256`; never use 512-bit or 1024-bit RSA keys for new deployments.
- Always use `c=relaxed/relaxed` canonicalization so harmless transit whitespace wrapping or header case normalization by intermediate MTAs does not invalidate the signature.
- Sign security-critical headers explicitly (`From`, `To`, `Subject`, `Date`, `Message-ID`, `MIME-Version`, `Content-Type`, `Reply-To`) AND **oversign** `From` (list `From:From` twice in `h=`) so an attacker cannot prepend a second spoofed `From:` header without breaking the DKIM signature!
- Rotate DKIM keys cleanly using dated selectors (`s=202612`): publish the new DNS TXT record first, wait for TTL propagation, switch signers to the new selector, and keep the previous selector published for 7–14 days while in-flight bounces/queues drain before retiring it.
