# KAR metadata integers

`case.json` is one KAR input whose cited evidence has metadata integers on both
sides of ±9007199254740991 (2^53 − 1). `metadata` is the value every runtime has
to return in `selectedEvidence`: a safe integer is a JSON number, and any other
integer is a decimal string. JavaScript readers round a JSON number past that
range, and [RFC 7493, section 2.2](https://www.rfc-editor.org/rfc/rfc7493#section-2.2)
recommends strings when such a value has to be exact.

The TypeScript, Rust and Python tests read this file. To check that it is
current:

```bash
npm run build --workspace @knolo/core
node conformance/kar/metadata-integers-v1/emit.mjs --check
```

Integers below −2^63 are left out until the Rust CBOR reader accepts them.
