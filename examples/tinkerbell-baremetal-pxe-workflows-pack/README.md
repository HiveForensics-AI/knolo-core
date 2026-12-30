# CNCF Tinkerbell Bare-Metal Provisioning, Boots/Smee iPXE, Templates & Hardware CRDs Knowledge Pack

Original Apache-2.0 engineering runbook covering Tinkerbell Hardware/Template/Workflow CRDs, Rufio BMC power control, HookOS in-memory Linux, and declarative bare-metal GitOps.

## Included Skills
- `hardware-crds-and-bmc-rufio-isolation` - Declarative Hardware CRDs & Out-of-Band BMC Isolation
- `idempotent-workflow-templates-and-hookos` - Checksum-Verified OS Streaming & Idempotent Workflow Templates
- `netboot-disable-after-provision-and-capi` - Safe Post-Provision Netboot Guardrails & CAPI Integration

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: fc13f3c3e29bb03918ae6372547714c581f2de98b96236982ff040182c988133`)
- Verified `stateRoot`: `sha256-8c9aa87e7f7a6c402050c0a5aaab27a53c806b885b80ebbf6b642f0f96e09d82`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/tinkerbell-baremetal-pxe-workflows-pack/build.mjs
node examples/tinkerbell-baremetal-pxe-workflows-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
