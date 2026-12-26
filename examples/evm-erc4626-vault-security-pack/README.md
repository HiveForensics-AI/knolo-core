# EVM ERC-4626 Vault & DeFi Security Audit Pack

An original Apache-2.0 Knowledge Image for AI coding and security agents auditing or integrating EVM ERC-4626 vaults, bridges, and upgradeable DeFi routers. It covers the five highest-impact EVM DeFi security hazard classes: first-depositor inflation and direct donation attacks (`totalAssets()` / virtual offsets), EIP-4626 mandatory rounding direction invariants (`deposit`/`mint`/`withdraw`/`redeem`), EIP-712 signature replay and multi-signer quorum flaws, read-only reentrancy and ERC-777/ERC-1155 callback hazards, and role over-granting / timelock bypass / proxy upgradeability traps.

All notes were authored from scratch under Apache-2.0 with zero private data, zero secrets, and zero hosted dependencies.

## Pin

| Field | Value |
| --- | --- |
| Scope | `skills` |
| SHA-256 | `7df47fbbe505869d52b93f3feb6a3bc75f008fafaba40fa115a1602fcde2d1e8` |
| State | `sha256-878593081793a859ae9a9d37a6e5fb1a2db816209534f4258fc0a8eb8b843574` |
| Bytes | 20,945 |
| Chunks | 15 |
| License | Apache-2.0 |

The committed image is `verification/skills.v5`, pinned in `verification/pins.json` alongside `verification/policy.json` and `verification/export-report.json`.

## Contents

| Skill | What it covers |
| --- | --- |
| `inflation-and-donation-attacks` | First-depositor share inflation, virtual offset defense, zero-share checks, fee-on-transfer balance deltas |
| `rounding-direction-invariants` | EIP-4626 mandatory Floor/Ceil rules across `deposit`, `mint`, `withdraw`, `redeem`, and Foundry fuzz invariants |
| `eip712-signature-and-bridge-replay` | Dynamic `block.chainid` domain separators, `ecrecover` zero-address & malleable `s` traps, bridge quorum uniqueness |
| `reentrancy-and-erc777-callbacks` | Read-only reentrancy via stale `convertToAssets()` / LP price getters, ERC-777/1155 callbacks, CEI enforcement |
| `timelock-and-access-control-bypass` | Unintended role grants bypassing governance timelocks, UUPS `_disableInitializers()`, ERC-7201 storage layout |

## Rebuild and verify locally

From the repository root, after building workspace packages:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/cli
npm run build --workspace @knolo/box
node examples/evm-erc4626-vault-security-pack/build.mjs
node examples/evm-erc4626-vault-security-pack/verify.mjs
```

`verify.mjs` mounts `verification/skills.v5`, executes `FROM chunk SEARCH "previewWithdraw" LIMIT 5`, exports a redacted `knolo-receipt-bundle-v1` (`verification/search.receipt.json`), runs `knolo receipt verify` and `knolo receipt cite`, and asserts that a tampered bundle is rejected.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/evm-erc4626-vault-security-pack/verification/search.receipt.json \
  --pack examples/evm-erc4626-vault-security-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_4626a1b2c3d4e5f60718293b",
  "byteSha256": "7df47fbbe505869d52b93f3feb6a3bc75f008fafaba40fa115a1602fcde2d1e8",
  "stateRoot": "sha256-878593081793a859ae9a9d37a6e5fb1a2db816209534f4258fc0a8eb8b843574",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```
