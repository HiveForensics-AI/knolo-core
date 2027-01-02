# Double-Entry Ledger Invariants Pack (Apache-2.0)

An original Apache-2.0 Knolo Knowledge Pack covering five production invariants for double-entry accounting ledgers, paired with a standalone zero-dependency Node.js verification oracle (`verify-ledger-oracle.mjs`) and a pinned V5 image (`verification/skills.v5`) with verified portable receipts.

## Included Skills

| Skill | Focus |
| --- | --- |
| `skills/balanced-journal-entries/SKILL.md` | Per-currency zero-sum debits/credits, normal-balance equations (`Assets + Expenses === Liabilities + Equity + Revenue`), positive `BigInt` minor-unit guards |
| `skills/append-only-reversals/SKILL.md` | Immutable journal history, linked contra reversals, compensating adjustments, anti-double-reversal uniqueness fences |
| `skills/idempotency-and-lock-ordering/SKILL.md` | Idempotency keys bound to SHA-256 payload digests, canonical ascending account-ID lock ordering, serialized overdraft fences |
| `skills/exact-split-allocation/SKILL.md` | Exact `BigInt` largest-remainder (Hamilton) allocation conserving every minor unit, deterministic tie-breaking, ISO-4217 exponents (`0`, `2`, `3` decimals) |
| `skills/multi-currency-fx-clearing/SKILL.md` | Per-currency FX clearing accounts, exact rational `BigInt` `half-even` conversion, three-way settlement reconciliation |

## Pinned Verification Artifacts

| Artifact | Value |
| --- | --- |
| `verification/skills.v5` `sha256` | `ac0e1980b49a380dae988658dc73a281e898ec9c9aa014920588bf5db90b0698` |
| `verification/skills.v5` `stateRoot` | `sha256-7924c2a2d6c32dc74ae17482630c2ad2017837afabbb2f0c4b36f2e888dd7728` |
| `verification/search.receipt.json` `receiptId` | `qr_1ed9e401a2b3c4d5e6f70819` |
| `verification/search.receipt.json` `bundleSha256` | `sha256-677075fa50d3a3f6f382956e6f38abfd1b7f54223c6912d209793b210b6cbf5f` |
| `export-report.json` publish check | `ok: true`, `license: Apache-2.0`, `findings: []` |

## Run Locally

```bash
# 1. Run the standalone zero-dependency mathematical & ledger oracle (54 entries, 1,000 seeded Hamilton splits, USD/VND/KWD trial balance)
node examples/double-entry-ledger-invariants-pack/verify-ledger-oracle.mjs

# 2. Verify oracle, pinned V5 digest/stateRoot, policy search across all 5 skills, portable receipt replay, and fail-closed tamper checks
node examples/double-entry-ledger-invariants-pack/verify.mjs

# 3. Verify the committed redacted portable receipt directly with the Knolo CLI
node packages/cli/bin/knolo.mjs receipt verify \
  examples/double-entry-ledger-invariants-pack/verification/search.receipt.json \
  --pack examples/double-entry-ledger-invariants-pack/verification/skills.v5

# 4. Rebuild verification/skills.v5 from skills/ and regenerate verification artifacts
node examples/double-entry-ledger-invariants-pack/build.mjs
node examples/double-entry-ledger-invariants-pack/verify.mjs --write
```

## Integrity Scope

- Verified portable receipts confirm **record-and-replay integrity** against the pinned V5 image digest and state root, not universal correctness of prose claims.
- `verify-ledger-oracle.mjs` independently exercises and asserts the ledger, reversal, idempotency, lock-ordering, Hamilton split conservation, and multi-currency FX invariants locally in Node.js with zero external dependencies.

## License

Apache-2.0.
