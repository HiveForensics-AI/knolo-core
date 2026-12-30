---
name: zero-rebuild-os-patching-with-pack-rebase
description: Patch critical OS CVEs across hundreds of app images in seconds using CNB pack rebase without recompiling.
---
# Instant OS CVE Remediation via CNB pack rebase

## Operational Guidance
- Take advantage of CNB ABI-compatible run-image separation by running pack rebase <app-image> --run-image <patched-run-image> in CI whenever base Ubuntu/Debian OpenSSL or glibc security updates ship.
- Verify rebased images via automated smoke tests and digest-based promotion so zero-rebuild OS patching still passes full staging gates before production rollout.
