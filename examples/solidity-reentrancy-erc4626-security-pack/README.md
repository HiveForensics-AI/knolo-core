# Solidity Reentrancy CEI, ERC-4626 Inflation & Oracle Safety Knowledge Pack

Apache-2.0 smart-contract security pack for Checks-Effects-Interactions, ERC-4626 vault first-depositor inflation defenses, TWAP/Chainlink oracle staleness checks, and proxy storage safety.

## Included Skills
- `solidity-cei-reentrancy-guard` - Solidity CEI Pattern, Cross-Function Reentrancy & Read-Only Reentrancy
- `solidity-erc4626-inflation-rounding` - ERC-4626 VaultInflationOffset, Rounding Direction & Fee-on-Transfer Safety
- `solidity-oracles-upgradeable-storage` - Oracle Staleness/L2-Sequencer Checks & Upgradeable Storage Gaps

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 3cff305fdd442dc66b0c5804d0ef88bba94084c1301a54f5ef1934ae2ce32792`)
- Verified `stateRoot`: `sha256-76db01855bbfa81a2c882ad89350d07ebd6311d64b104601d041fdb9385f7afa`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/solidity-reentrancy-erc4626-security-pack/build.mjs
node examples/solidity-reentrancy-erc4626-security-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
