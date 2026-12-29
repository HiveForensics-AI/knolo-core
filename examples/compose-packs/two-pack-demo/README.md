# Two-Pack Compose and Attest Demo

This newcomer walkthrough builds two independent Apache-2.0 V5 Knowledge Images
(`refund-policy` and `escalation-sla`) plus a derived host Knowledge Image
(`billing-handbook`) that cites both upstream images through `knolo compose`
and `knolo attest` without changing either upstream image's `stateRoot`.

Built and tested against `@knolo/cli@6.2.14`, `@knolo/box@0.1.4`, and
`@knolo/core@6.2.8` from this repository checkout. Everything runs 100% offline
with no network calls, no live model API keys, and no writes to your real home
directory.

A receipt is an integrity check; it does not mean a claim is proven.
`statement: "cited"` records that the composition sidecar names its upstream
sources; it does not mean `SATISFIED` and does not prove a claim true or false.
Hub `attested: true` is a listing flag and is unrelated to an offline
composition attestation root.

## Packs in this demo

1. `packs/refund-policy/skills/refund-policy/SKILL.md` (Apache-2.0) --
   Upstream pack #1 defining annual 30-day and monthly 14-day refund windows.
2. `packs/escalation-sla/skills/escalation-sla/SKILL.md` (Apache-2.0) --
   Upstream pack #2 defining Tier-2 approval thresholds and outage credit SLAs.
3. `packs/billing-handbook/skills/billing-handbook/SKILL.md` (Apache-2.0) --
   Derived host pack that cites both upstream packs via a Knolo composition
   sidecar while keeping its own distinct `stateRoot`.

## Prerequisites (from the repository root)

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/cli
```

## Quick run

Run the full two-pack build, compose, composed query, attest, and tampered-byte
fail-closed demonstration in one command:

```bash
node examples/compose-packs/two-pack-demo/demo.mjs
```

To inspect the generated `.v5` images, `members.json`, `composition/`, and
`attestation.json` on disk, pass `--out`:

```bash
node examples/compose-packs/two-pack-demo/demo.mjs --out /tmp/knolo-two-pack-demo
```

For machine-readable JSON output:

```bash
node examples/compose-packs/two-pack-demo/demo.mjs --json
```

## Step-by-step commands

If you want to run each CLI step manually from the repository root:

1. Build each of the three V5 Knowledge Images (`refund-policy.v5`,
   `escalation-sla.v5`, and `billing-handbook.v5`) with `knolo-box init` and
   `knolo-box build`, then inspect each image with `knolo inspect` to record its
   `stateRoot`.
2. Write `members.json` (`format: "composition-members-1"`, `version: 1`)
   referencing both `refund-policy.v5` and `escalation-sla.v5` with
   `kind: "v5-image"`.
3. Create and verify the composition sidecar:

```bash
node packages/cli/bin/knolo.mjs compose create   --members /tmp/knolo-two-pack-demo/members.json   --host /tmp/knolo-two-pack-demo/billing-handbook.v5   --out /tmp/knolo-two-pack-demo/composition
node packages/cli/bin/knolo.mjs compose verify /tmp/knolo-two-pack-demo/composition
```

4. Query across the composed members offline:

```bash
node packages/cli/bin/knolo.mjs compose query   --composition /tmp/knolo-two-pack-demo/composition   --eql 'FROM chunk SEARCH "refund" LIMIT 5'   --json
```

5. Create and verify a `cited` attestation over the composition:

```bash
node packages/cli/bin/knolo.mjs attest create   --composition /tmp/knolo-two-pack-demo/composition   --subject composition   --statement cited   --out /tmp/knolo-two-pack-demo/composition/attestation.json
node packages/cli/bin/knolo.mjs attest verify   /tmp/knolo-two-pack-demo/composition/attestation.json   --composition /tmp/knolo-two-pack-demo/composition
```

6. Verify fail-closed behavior: flipping one byte in either copied member under
   `composition/members/*.knolo` causes `knolo compose verify` to exit non-zero
   with `COMPOSITION_DIGEST_MISMATCH`, while the original upstream `.v5` files
   keep their original bytes and `stateRoot` values unchanged.

## Example verified output

Running `node examples/compose-packs/two-pack-demo/demo.mjs` prints:

```text
Knolo Two-Pack Compose and Attest Demo
======================================
Upstream #1 (refund-policy) stateRoot:     sha256-1b7a016849619ec0d95eb3c93e6017e0482efbc81779c160806f12fde0661f8e
Upstream #2 (escalation-sla) stateRoot:    sha256-519a21885ff5a241ed1c27b5ce9ee14bf8fd054f9dec1739effff5af869323ab
Derived Host (billing-handbook) stateRoot: sha256-12ad7fbd8d96c6277efd8e322480bc4cb0930bdc8d88f8667ea3dee4a0ac290a
Composition Root:                          sha256-9716d411a522a9b8746fdc1f9528e3207f137b9f975830dcb97ac629cc7e6ee8
knolo compose verify:                      VERIFIED
knolo compose query (FROM chunk SEARCH "refund" LIMIT 5):
  - escalation-sla: status=queried, hits=1
  - refund-policy: status=queried, hits=2
knolo attest create (statement=cited):     cited
knolo attest verify:                       VERIFIED
Original images unchanged:                 true
Tampered refund-policy fails closed:       true (COMPOSITION_DIGEST_MISMATCH members/refund-policy.knolo does not match bundle.json.)
Tampered escalation-sla fails closed:      true (COMPOSITION_DIGEST_MISMATCH members/escalation-sla.knolo does not match bundle.json.)
Tampered attestation fails closed:         true (ATTESTATION_MISMATCH)

A receipt is an integrity check; it does not mean a claim is proven.
```

## Automated offline tests

Run the automated test suite for this demo:

```bash
node --test examples/compose-packs/two-pack-demo/demo.test.mjs
```

The existing guide smoke test remains untouched and independent:

```bash
node --test examples/compose-packs/smoke.mjs
```

See also the base composition guide in
[`docs/guides/compose-packs.md`](../../../docs/guides/compose-packs.md) and the
[composition contract](../../../docs/composition/README.md).

## License

Apache-2.0
