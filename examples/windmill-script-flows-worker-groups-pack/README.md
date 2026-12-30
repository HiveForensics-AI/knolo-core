# Windmill Script & Flow Orchestration, Dedicated Worker Groups & Secret Scoping Knowledge Pack

Original Apache-2.0 engineering runbook covering Windmill Git-synced scripts, pinned dependency lockfiles, dedicated worker-group isolation, and folder-scoped secrets.

## Included Skills
- git-sync-and-pinned-script-lockfiles - Git-Synced Flows & Deterministic Dependency Lockfiles
- worker-groups-and-dedicated-workers - Worker-Group Isolation & Dedicated Low-Latency Workers
- folder-scoped-secrets-and-approval-steps - Folder-Scoped Secrets & Suspend/Approval Flow Gates

## Verification Artifacts
- Pinned V5 Knowledge Image: verification/skills.v5 (sha256: e6d83c0f42c4a3a01810bb83f2b1d12464aadc2e6b2b35e3dfa337e4e697bef8)
- Verified stateRoot: sha256-6643d70683ccd56174b6dcd1c5b66a81822049318a2e94b18cdd8e2cde048e3a
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under verification/.

## Reproducible Commands
node examples/windmill-script-flows-worker-groups-pack/build.mjs
node examples/windmill-script-flows-worker-groups-pack/verify.mjs

## License
Apache-2.0 (see LICENSE).
