# Git Monorepo Scaling, Merge Queues & Build Cache Isolation Knowledge Pack

Original Apache-2.0 engineering runbook covering Git partial clone/sparse-checkout, speculative merge queues, remote build cache poisoning prevention, and flake quarantine.

## Included Skills
- `git-partial-clone-and-sparse-checkout` - Git Partial Clone, Sparse Checkout & Commit-Graph Maintenance
- `merge-queue-batching-and-bisect` - Speculative Merge Queues, Path Filtering & Flaky Test Quarantine
- `remote-build-cache-integrity` - Remote Build Cache Action Digest Hygiene & Read/Write Separation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: bd82c2e647ee6a04375492f4d6f48e8958478088f37922315d1efc5d89fe3ba7`)
- Verified `stateRoot`: `sha256-5268acc746bac485c95d79e8a6bdf2dcbee2608a2032c551f2ca5fd8dc454ca1`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/git-monorepo-merge-queue-ci-pack/build.mjs
node examples/git-monorepo-merge-queue-ci-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
