# Verifying SLSA Provenance v1 Predicates

Valid cryptographic signature verification proves only WHO signed the envelope — policy verification must check WHAT the builder actually built and WHERE the source came from.

## Required SLSA v1 policy assertions

- `runDetails.builder.id`: match against an explicit allowlist of trusted hosted/isolated build platforms (for example exact GitHub Actions SLSA generator builder URI) AND confirm the signing identity/OIDC certificate actually belongs to that builder (not an arbitrary developer laptop signing a forged `builder.id` string!).
- `buildDefinition.buildType`: confirm the expected build workflow template URI.
- `buildDefinition.externalParameters`: verify the source repository URI, exact ref (`refs/tags/v...` or `refs/heads/main`), and workflow path match policy — never allow pull-request or fork refs to satisfy a release policy!
- `buildDefinition.resolvedDependencies`: audit pinned commit SHA digests (`gitCommit` / `sha1` / `sha256`) rather than mutable branch names.
