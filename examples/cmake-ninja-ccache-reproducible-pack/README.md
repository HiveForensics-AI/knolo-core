# CMake Presets, Ninja Parallelism, ccache Determinism & Out-of-Source Builds Knowledge Pack

Modern C/C++ build-system engineering for target-based CMake, CMakePresets.json workflows, Ninja + ccache acceleration, and reproducible release binaries.

## Included Skills
- `cmake-modern-targets-and-presets` - Target-Scoped Properties, CMakePresets.json & Banning In-Source Builds
- `cmake-ninja-ccache-and-remote-cache` - Ninja Parallelism, ccache Path Normalization & Linker Pool Throttling
- `cmake-reproducible-builds-and-export` - Pinned FetchContent Hashes, SOURCE_DATE_EPOCH & Hardened Release Flags

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: a1b67969de8228cbeda511c5f9cb7d5c8238fe66a34ffa3b6dd34630602effd4`)
- Verified `stateRoot`: `sha256-49b8b41eb6f0db9dd0f7f05a35e4da44d65fd35c681aa5231748e1f821e9e7e9`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/cmake-ninja-ccache-reproducible-pack/build.mjs
node examples/cmake-ninja-ccache-reproducible-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
