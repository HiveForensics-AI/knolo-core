# DSSE Envelope Verification and Pre-Authentication Encoding (PAE)

Dead Simple Signing Envelope (DSSE) wraps the raw Statement bytes (`payload` base64-encoded) together with `payloadType` (`"application/vnd.in-toto+json"`) and `signatures[]`.

## Preventing payload-type confusion via PAE

- Signatures inside a DSSE envelope are NEVER computed over raw `payload` bytes alone; they MUST be verified over the canonical Pre-Authentication Encoding:
  `PAE(type, body) = "DSSEv1 " + len(type) + " " + type + " " + len(body) + " " + body` (where lengths are decimal ASCII byte lengths).
- Binding `payloadType` inside PAE stops an attacker from taking a valid signature over a non-attestation blob and re-interpreting it as an in-toto Statement.
- Check `payloadType === "application/vnd.in-toto+json"` explicitly BEFORE base64-decoding and JSON-parsing `payload`.
- Remember that `signatures[].keyid` is UNTRUSTED hint metadata — always verify cryptographic signature validity against your local trusted key/certificate store or Sigstore Fulcio/Rekor root of trust, never blindly fetch keys from URLs inside the envelope.
