# EVM & DeFi Smart-Contract Security Audit Knowledge Pack

An Apache-2.0, local-first Knolo Knowledge Image (`verification/skills.v5`) covering six high-impact EVM and DeFi smart-contract security audit domains, with portable `knolo-receipt-bundle-v1` verification and citation proofs.

## License

Apache License 2.0 (compatible with `HiveForensics-AI/knolo-core`). All six skill modules are original audit reference guides containing no secrets, credentials, private memory, or private transcripts (`knolo-box export --license Apache-2.0` reports zero findings).

## Contents

| Skill Module | Coverage |
|---|---|
| `skills/erc4626-rounding-and-inflation/SKILL.md` | ERC-4626 directional rounding (`deposit`/`mint`/`withdraw`/`redeem`), first-depositor & re-emptied vault donation inflation, `_decimalsOffset()` virtual shares |
| `skills/reentrancy-and-eip1153/SKILL.md` | Read-only (view) reentrancy, callback state drift, EIP-1153 `tstore`/`tload` lock hygiene across multicall/flash-loan/ERC-4337 batches, Uniswap v4 hook settlement |
| `skills/oracle-staleness-and-l2-sequencer/SKILL.md` | Spot AMM reserve prohibition, Chainlink `latestRoundData` freshness & min/max circuit breakers, L2 Sequencer Uptime Feed + grace window, Pyth confidence width, multi-hop decimal scaling |
| `skills/proxy-storage-and-erc7201/SKILL.md` | UUPS `_disableInitializers()` & `_authorizeUpgrade`, `__gap` preservation, ERC-7201 namespaced storage slots, EIP-1967 slots, post-Dencun EIP-6780 `selfdestruct` |
| `skills/weird-erc20-and-accounting/SKILL.md` | Fee-on-transfer balance-delta accounting, rebasing wrappers, USDT `forceApprove` & missing return booleans, USDC/USDT blocklist DoS pull-payment pattern |
| `skills/eip7702-and-signature-replay/SKILL.md` | Pectra EIP-7702 delegated EOA `tx.origin`/`extcodesize` breakage, EIP-712 dynamic `chainid`, `s`-malleability, ERC-1271 cross-wallet replay, EIP-2612 `permit` front-run fallback |

## Pinned Image Digests

- **Image:** `verification/skills.v5` (`34,702` bytes, `28` chunks)
- **SHA-256 (`byteSha256`):** `88d6b724d904b4353a7dd51ebf22f685c0d2bf152f693835c2106edabd4c2418`
- **State Root (`stateRoot`):** `sha256-1f56f13efb8cb7ad950ffc2a6d3acd4944ad278b8dcb396f381e6d01a926599d`
- **Receipt Bundle SHA-256 (`bundleSha256`):** `sha256-bb75342304f65b63c27bbfd70d851e347777076c925a61b9e9180800c1a57551`

## Rebuild and Verify Locally

From the repository root (after `npm run build --workspace @knolo/core --workspace @knolo/cli --workspace @knolo/box`):

```bash
# Verify the committed V5 image, all 6 domain queries, receipt export/verify/cite, and tamper rejection
node examples/evm-defi-security-pack/verify.mjs

# Or rebuild verification/skills.v5 from skills/ and re-verify
node examples/evm-defi-security-pack/build.mjs
node examples/evm-defi-security-pack/verify.mjs
```

You can also run the CLI commands directly on the committed artifacts:

```bash
node packages/cli/bin/knolo.mjs verify examples/evm-defi-security-pack/verification/skills.v5
node packages/cli/bin/knolo.mjs receipt verify examples/evm-defi-security-pack/verification/search.receipt.json --pack examples/evm-defi-security-pack/verification/skills.v5
node packages/cli/bin/knolo.mjs receipt cite examples/evm-defi-security-pack/verification/search.receipt.json --pack examples/evm-defi-security-pack/verification/skills.v5
```

## Verified Receipt Output

### `knolo receipt verify` (`verification/search.verify.json`)

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_4626e1f2a3b4c5d60718293b",
  "byteSha256": "88d6b724d904b4353a7dd51ebf22f685c0d2bf152f693835c2106edabd4c2418",
  "stateRoot": "sha256-1f56f13efb8cb7ad950ffc2a6d3acd4944ad278b8dcb396f381e6d01a926599d",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

### `knolo receipt cite` (`verification/search.cite.json`)

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-bb75342304f65b63c27bbfd70d851e347777076c925a61b9e9180800c1a57551",
  "pack": {
    "byteSha256": "88d6b724d904b4353a7dd51ebf22f685c0d2bf152f693835c2106edabd4c2418",
    "stateRoot": "sha256-1f56f13efb8cb7ad950ffc2a6d3acd4944ad278b8dcb396f381e6d01a926599d"
  }
}
```

> Note: A receipt is an integrity check proving which pinned pack and query produced the returned chunks. It does not mean an external audit claim is proven without running code-level verification.
