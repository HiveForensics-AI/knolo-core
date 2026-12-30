---
name: windows-rust-gnu-toolchain
description: Keep Rust cargo build and cargo test reproducible on Windows using the stable-x86_64-pc-windows-gnu toolchain without MSVC Build Tools.
---

# Windows Rust GNU Toolchain Checks

## Failure Symptoms

- `cargo test` fails during link with `link.exe not found` on machines without Visual Studio C++ Build Tools.
- Switching to `x86_64-pc-windows-gnu` fails with `dlltool.exe` or `gcc.exe` errors when an incompatible MinGW bin directory appears earlier on `PATH`.
- Integration tests spawn `target/debug/<bin>` without `.exe` or assume POSIX dynamic library paths.

## Root Cause

The default Rust Windows target is `x86_64-pc-windows-msvc`, which requires MSVC `link.exe` and the Windows SDK. The GNU target bundles its own MinGW linker stubs for core crates, but C-backed crates (`-sys` crates, crypto, compression) invoke the first `gcc.exe`, `ar.exe`, or `dlltool.exe` found on `PATH`.

## Recommended Fixes

1. Verify which toolchain and linker are active before diagnosing crate failures:
   - Run `rustup show active-toolchain` and `where.exe gcc dlltool cargo` (or `Get-Command cargo` in PowerShell).
   - Pin explicit targets in CI matrices when both MSVC and GNU are supported.
2. Build binary paths with `std::env::consts::EXE_SUFFIX` (or `env!("CARGO_BIN_EXE_<name>")` inside Rust integration tests) instead of hardcoding `target/debug/app`.
3. Keep unit and parity test fixtures free of Unix-only commands (`sh`, `chmod`, `/tmp`). Use `std::env::temp_dir()` and `std::path::PathBuf::join`.
4. Avoid `#[cfg(unix)]` silently dropping entire verification suites; provide a platform-neutral helper or verify both GNU and MSVC paths when Windows support is advertised.

## Verification

- Record the exact `cargo test` summary line (passed/failed/ignored counts) and active host triple (`x86_64-pc-windows-gnu` or `x86_64-pc-windows-msvc`) in CI logs.
- Never claim Windows GNU parity from a Linux-only test run.
