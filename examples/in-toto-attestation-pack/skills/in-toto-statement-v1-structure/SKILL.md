# in-toto Statement v1 Structure and Subject Binding

An in-toto Statement v1 (`_type: "https://in-toto.io/Statement/v1"`) binds one or more software artifacts (`subject`) to a typed machine-readable claim (`predicateType` + `predicate`).

## Mandatory verification invariants on the Statement layer

- Verify `_type` equals literally `"https://in-toto.io/Statement/v1"` BEFORE inspecting `predicateType` or `predicate`.
- Verify `subject` is a non-empty array and locate the exact target artifact by cryptographic digest (`digest.sha256` or `digest.sha512`) computed over the artifact bytes you are actually deploying — NEVER match solely on `subject[].name` (names are advisory metadata and can collide or be spoofed across registries).
- Reject weak or unapproved digest algorithms (`md5`, `sha1`) during verification and verify `predicateType` matches the exact expected URI (for example `https://slsa.dev/provenance/v1`) before trusting predicate fields.
