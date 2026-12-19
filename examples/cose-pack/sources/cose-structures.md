# COSE message structures (RFC 9052)

COSE (CBOR Object Signing and Encryption) is a CBOR-based family of message formats
for signing, MACing, and encrypting. This note is an original summary of RFC 9052
section 4. It is not the RFC text.

## The four base structures

Each structure is a CBOR array with a fixed element order:

| Name | Array |
| --- | --- |
| `COSE_Sign` | `[headers, payload, signature_1, ..., signature_n]` |
| `COSE_Sign1` | `[protected, unprotected, payload, signature]` |
| `COSE_Encrypt0` | `[protected, unprotected, ciphertext]` |
| `COSE_Mac0` | `[protected, unprotected, payload, tag]` |

A tag (16 for `COSE_Encrypt0`, 18 for `COSE_Sign1`, 17 for `COSE_Mac0`) may wrap the
array. `COSE_Sign` and `COSE_Encrypt` carry a list of recipients.

## Protected versus unprotected headers

Headers are split in two:

- **protected**: a bstr whose content is a serialized CBOR map. It is covered by the
  signature or tag.
- **unprotected**: a map that is *not* covered.

`COSE_Sign1` has one of each; `COSE_Encrypt` has a protected bucket plus one
unprotected bucket per recipient.

## The to-be-signed bytes

The signature is not over the message directly. It is over a `Sig_structure`:

```
Sig_structure = [
  context : "Signature1" | "Signature" | "CounterSignature",
  body_protected : bstr,
  sign_protected : bstr,
  external_aad : bstr,
  payload : bstr
]
```

For `COSE_Sign1` the context is `Signature1`, `sign_protected` is empty, and
`external_aad` is supplied by the application. A verifier must rebuild these bytes
exactly: the protected header is the raw bstr, so even a re-encoded but equivalent
map changes the signature input.

## Detached payload

`payload` may be `nil` (detached). The application supplies the bytes in the
`Sig_structure`, and the message no longer carries them.
