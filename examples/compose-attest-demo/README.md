# compose-attest-demo

A newcomer-friendly Apache-2.0 demo showing how one derived Knowledge Image
(`derived-bridge`) cites **two** independent upstream Apache-2.0 packs
(`sol-checks` and `evm-checks`) using `knolo compose` and `knolo attest`,
without mutating any image's `stateRoot`.

See [docs/guides/compose-packs.md](../../docs/guides/compose-packs.md) for the
underlying CLI reference.

## Packs included

- `packs/sol-checks`: Solana token mint/freeze authority pinning checklist.
- `packs/evm-checks`: ERC-4626 first-depositor vault share inflation checklist.
- `packs/derived-bridge`: Cross-chain bridge audit checklist citing both
  upstream packs.

## Run the demo smoke

From the repository root, with `@knolo/core` and `@knolo/box` built:

```bash
node --test examples/compose-attest-demo/smoke.mjs
node --test examples/compose-packs/smoke.mjs
```

The smoke builds all three V5 images in a temporary workspace, records each
`stateRoot`, writes a `composition-members-1` `members.json` naming both
`sol-checks` and `evm-checks`, and runs:

1. `knolo compose create` -> produces `composition.json` with a distinct
   `compositionRoot` while keeping `sol-checks`, `evm-checks`, and
   `derived-bridge` `stateRoot` digests unchanged.
2. `knolo compose verify` -> prints `VERIFIED`.
3. `knolo attest create --subject composition --statement cited` -> creates a
   portable `attestation.json` anchored to `compositionRoot`.
4. `knolo attest verify` -> prints `VERIFIED`.
5. Tamper test: flips one byte in `composition/members/sol-checks.knolo` and
   asserts `knolo compose verify` fails closed with `COMPOSITION_DIGEST_MISMATCH`.

### Sample CLI output

```text
# knolo compose create
sha256-d4094ae0e848fabb5e30b59e8898a199578a950687d47299316c3ebae1ea5043

# knolo compose verify
VERIFIED

# knolo attest create --subject composition --statement cited
sha256-49f763bd6394fe233a04c0bab70cb9b548506380a8cec87a1e84ab21be66a5d6

# knolo attest verify
VERIFIED
```

A `cited` attestation records that the composition sidecar names its upstream
members and matches `compositionRoot`; it is an integrity check, not a claim of
truth.

---

## License

Apache-2.0
