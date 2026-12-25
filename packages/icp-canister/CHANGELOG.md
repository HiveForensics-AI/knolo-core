# Changelog

All notable changes to the ICP canister adapter will be documented in this file.

## [5.5.0] - 2026-09-06

### Changed

- Aligned the ICP adapter and bundled Rust template with the V5.5.0 release
  metadata and VQF-aware reader contract.

## [5.1.0] - 2026-09-01

### Changed

- Coordinated the ICP adapter and bundled Rust template with the V5.1.0
  release line.
- Preserved the documented legacy pack Candid profile while the native V5
  verifier remains in the Rust core boundary.

## [5.0.0] - 2026-08-28

### Added
- Initial Rust ICP canister adapter for Knolo retrieval under `packages/icp-canister`.
- Candid-exposed `set_pack`, `clear_pack`, `pack_info`, `search`, and `health` methods.
- Thread-local in-memory pack caching with friendly status DTOs and lexical-only retrieval via the Rust core.
- Unit tests for pack loading, empty-query behavior, cached state handling, and DTO mapping.
- Stable-memory persistence for `.knolo` bytes and pack label, with upgrade restore hooks.
- Persistence helper tests covering snapshot encode/decode, clear behavior, and post-upgrade remounting.
- Phase 3 local `dfx` example under `examples/icp-knowledge-canister`, including a minimal `dfx.json`, sample pack generator, upload script, query script, and checked-in demo knowledge files.
- Phase 4 browser frontend under `examples/icp-knowledge-canister/frontend`, using a direct Vite React client with `@dfinity/agent` and no middleware API route.
- Phase 5 `knolo icp` CLI commands for local ICP init, pack build, upload, and query flows, plus a bundled ICP scaffold template shipped with `@knolo/cli`.
- Phase 6 local ICP end-to-end script at `scripts/e2e-icp-local.sh`, covering Rust builds, `dfx` startup and deploy, sample pack upload, lexical query assertion, and clean replica shutdown.
- Controller-only authorization for `set_pack` and `clear_pack` so anonymous callers cannot mutate packs.
- Hard `MAX_PACK_BYTES` (2 MiB) rejection for oversized uploads, with unit coverage.
- Local manual harness under `tests/icp-local` (generated seed data gitignored) with REST gateway for Postman and CLI testing.
- `knolo icp health|info|clear` operator commands.

### Changed
- Added the `knolo_icp.did` interface definition for the new canister package.
- Added a package-local `Cargo.lock` for reproducible Rust dependency resolution.
- Fixed pack position encoding and Rust block parsing so JS-built `.knolo` packs query correctly through the canister.
- End-to-end script now re-deploys after upload and asserts pack persistence across upgrade.

### Notes
- Phase 2 now persists `.knolo` bytes and label across upgrades.
- Write methods require the caller to be a canister controller (local `dfx` identity qualifies after deploy).
# Unreleased

- `set_pack` accepts V4 packs. The shared Rust reader checks the magic and header, the section-directory bounds and every SHA-256 digest before it uses the content, and again when a pack is restored after an upgrade.
- `knolo icp build-pack --format 4` writes a V4 pack. The default stays V3, because canisters deployed before this change refuse V4.
- Phase 3 note: analyzer profiles and retrieval-plan hashes are TypeScript-core features; the canister does not use them.
- Phase 4 note: receipt generation/verification is currently a TypeScript-core capability; ICP support should follow its resource-limit profile.
- Phase 5 note: TrustBench currently certifies only the TypeScript runtime.
