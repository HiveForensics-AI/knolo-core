# Tekton Pipelines, Triggers, Results & Chains SLSA Provenance Supply-Chain CI Knowledge Pack

Original Apache-2.0 engineering runbook covering Tekton Task/PipelineRun isolation, PVC/emptyDir workspace performance, Tekton Chains Cosign attestations, and Results archiving.

## Included Skills
- `hermetic-tasks-and-digest-pinned-bundles` - Digest-Pinned Tekton Bundles & Least-Privilege ServiceAccounts
- `tekton-chains-slsa-provenance-signing` - Tekton Chains KMS Signing & OCI SLSA Provenance Attestations
- `triggers-cel-validation-and-results-pruning` - Webhook HMAC Validation & Tekton Results Etcd Hygiene

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 4a060c02b1ab629cb66e7938126d22e877516d46da872f2e8b6855a418082b20`)
- Verified `stateRoot`: `sha256-0394370fec2c055b5279d08f1a20c539d1ffc8cbd1b122ac7c90d79fde3c986e`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/tekton-pipelines-chains-provenance-ci-pack/build.mjs
node examples/tekton-pipelines-chains-provenance-ci-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
