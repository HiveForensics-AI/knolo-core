# WebAssembly WASI Sandboxing, Fuel Metering & Memory Isolation Knowledge Pack

Original Apache-2.0 engineering runbook covering WASI capability-based filesystem isolation, Wasmtime fuel/epoch interruption, and untrusted plugin ABI hardening.

## Included Skills
- `wasi-capability-preopens` - WASI Capability Preopens & Path Escape Prevention
- `wasm-fuel-and-epoch-interruption` - Wasm Fuel Metering, Epoch Interruption & Linear Memory Caps
- `wasm-component-abi-validation` - WIT Component Model ABI & Hostcall Hardening

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: c30b52f11c46195890b8c9745438cb051f5380f75b9ec24e384f2b51ed7d27a8`)
- Verified `stateRoot`: `sha256-2f2240bc553250f37a33a5599960f1a1eda19dab3e8ab829990ae17cfe62ded0`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/wasm-wasi-sandbox-security-pack/build.mjs
node examples/wasm-wasi-sandbox-security-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
