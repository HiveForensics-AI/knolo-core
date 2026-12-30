---
name: kbld-digest-pinning-and-imgpkg-bundles
description: Resolve mutable image tags into immutable SHA-256 digests with Carvel kbld and ship air-gapped imgpkg bundles.
---
# Immutable Digest Resolution with kbld & imgpkg Bundles

## Operational Guidance
- Pipe rendered manifests through kbld --imgpkg-lock-output to pin every container tag to an immutable SHA-256 digest and record exact provenance in .imgpkg/images.yml.
- Package multi-component releases as Carvel imgpkg bundles so air-gapped clusters can relocate both Kubernetes manifests and every referenced container image atomically with imgpkg copy.
