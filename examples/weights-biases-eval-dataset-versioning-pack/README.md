# Weights & Biases (W&B) Artifact Lineage, Sweep Budgets & Offline Sync Hygiene Knowledge Pack

ML experiment-tracking standards for Weights & Biases immutable dataset/model Artifacts, bounded hyperparameter Sweeps, offline air-gapped logging, and PII hygiene.

## Included Skills
- `wandb-artifact-lineage-and-aliases` - Immutable Dataset/Model Artifacts, SHA-256 Digest Pinning & Stage Aliases
- `wandb-sweeps-distributed-rank0-and-budgets` - Rank-0-Only DDP Logging, Sweep Run Caps, Hyperband Early Terminate & Metric Step Hygiene
- `wandb-offline-mode-secrets-and-cleanup` - WANDB_MODE=offline Syncing, Scrubbing Credentials from Config & Retention Pruning

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 09fe6c5ddc4a8c69f33a21478e5abdd7f4c4954b0907e4aa59bd9ec3f3db3e8b`)
- Verified `stateRoot`: `sha256-bfcdc7018443a9f51bd383a33b09ea189b8adff9f22f5286749a0e2601fb68de`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/weights-biases-eval-dataset-versioning-pack/build.mjs
node examples/weights-biases-eval-dataset-versioning-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
