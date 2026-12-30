---
name: pklproject-lockfiles-and-sandboxed-eval
description: Pin external Pkl packages in PklProject.deps.json and run CI evaluation with strict resource/module allowlists.
---
# Pinned PklProject Dependencies & Sandboxed CI Evaluation

## Operational Guidance
- Commit PklProject and PklProject.deps.json with SHA-256 package checksums so every developer and CI runner resolves identical schema dependencies reproducibly.
- Restrict pkl eval in CI with explicit --allowed-modules and --allowed-resources flags (denying arbitrary env:/http: reads) so configuration evaluation stays pure and hermetic.
