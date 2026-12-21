# Compose and Attest Two Open Packs

This example complements [`docs/guides/compose-packs.md`](../../docs/guides/compose-packs.md) with a self-contained newcomer demo showing how a derived Knowledge Image V5 cites **two independent Apache-2.0 upstream packs** using `knolo compose` and `knolo attest`, without changing either upstream pack's `stateRoot`.

> A composition sidecar (`composition.json`) and its `cited` attestation record integrity and provenance pins (`stateRoot` and `compositionRoot`). They do not prove that claims inside the packs are true, and `SATISFIED` is not produced by composition.

## Packs in This Demo

1. **`sla-baseline.v5`** (Apache-2.0): Incident acknowledgement targets and monthly uptime commitments.
2. **`security-policy.v5`** (Apache-2.0): Credential rotation windows and 72-hour postmortem requirements.
3. **`regional-ops-playbook.v5`** (derived host image, Apache-2.0): Operational Sev-1 checklist synthesizing both upstream baselines.

## What `demo.mjs` Runs (100% Offline)

1. Builds all three V5 Knowledge Images in an isolated temporary directory and records their initial `stateRoot` digests.
2. Writes a `composition-members-1` manifest referencing both `sla-baseline` and `security-policy`.
3. Runs `knolo compose create` and `knolo compose verify`, outputting `VERIFIED` and a deterministic `compositionRoot`.
4. Runs `knolo attest create --subject composition --statement cited` and `knolo attest verify`.
5. Re-mounts all three original `.v5` files to prove neither upstream image's `stateRoot` changed.
6. Flips one byte in the copied `composition/members/security-policy.knolo` member and confirms `knolo compose verify` fails closed with `COMPOSITION_DIGEST_MISMATCH`.

## Run Locally

From the repository root, with `@knolo/core` and `@knolo/box` built (Node.js 20+):

```bash
npm run build --workspace @knolo/core --workspace @knolo/box
node examples/compose-packs/demo.mjs
node --test examples/compose-packs/demo.test.mjs
node --test examples/compose-packs/smoke.mjs
```

No network access or public registry calls are made.

---

## License

Apache-2.0
