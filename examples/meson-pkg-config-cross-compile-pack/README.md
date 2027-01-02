# Meson Build Cross-Files, WrapDB Subproject Pinning & pkg-config Hermeticity Knowledge Pack

Modern C/C++/Rust native build engineering for Meson cross-compilation files, WrapDB SHA-256 pinning, sanitizer buildtypes, and pkg-config isolation.

## Included Skills
- `meson-wrapdb-pinning-and-offline-builds` - WrapDB SHA-256 Checksums, --wrap-mode=nodownload CI & pkg-config Priority
- `meson-cross-files-and-native-binaries` - Declarative Cross-Files, native:true Code Generators & Sysroot Separation
- `meson-sanitizers-unity-and-tests` - Built-in b_sanitize=address,undefined, Debugoptimized Builds & meson test Suites

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 66f6a969f6e887c707b9d44a8d0aa20c6dbb3aa5b66a33ef5d5805123596d191`)
- Verified `stateRoot`: `sha256-9ee2dbd6e5ed76931379fcf43d5d6a142c808402870ef78f2255e65929597a9b`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/meson-pkg-config-cross-compile-pack/build.mjs
node examples/meson-pkg-config-cross-compile-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
