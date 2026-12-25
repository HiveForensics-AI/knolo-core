# Solana Anchor PDA Signer Verification, CPI Reload & Account Closing Knowledge Pack

Apache-2.0 Solana program security pack for Anchor account owner/signer/PDA checks, post-CPI account reload, revival-proof account closing, and integer-overflow hygiene.

## Included Skills
- `solana-pda-owner-signer-checks` - Solana Anchor Signer, Owner, Canonical Bump & Duplicate-Account Checks
- `solana-cpi-reload-program-pinning` - Solana AnchorPostCpiReload & Arbitrary CPI Program ID Pinning
- `solana-close-revival-checked-math` - Solana Revival-Proof Account Closing & Checked Arithmetic

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: ee11c7ff01eba20f3d38fc3e3c8b02f01df9996ed749f9608b958edc2279d026`)
- Verified `stateRoot`: `sha256-83619b29e7fb2abb209e761da3fd0e54252357802e1b56e1fa7216269873a960`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/solana-anchor-pda-cpi-security-pack/build.mjs
node examples/solana-anchor-pda-cpi-security-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
