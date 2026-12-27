---
name: cmake-reproducible-builds-and-export
description: Ship reproducible, hardened C/C++ artifacts by pinning dependency hashes, scrubbing absolute paths, and enabling stack/PIE/RELRO mitigations.
---
# Reproducible & Hardened C/C++ Releases

## Security & Reproducibility
- Pin every `FetchContent_Declare` / vcpkg / Conan dependency by exact commit SHA or `URL_HASH SHA256=...`—never floating branch names like `main`.
- Strip build-host path leakage (`-ffile-prefix-map`, `-fdebug-prefix-map`), set `SOURCE_DATE_EPOCH`, and enable binary hardening flags (`-fstack-protector-strong`, `-D_FORTIFY_SOURCE=2`, `-fPIE -pie`, `-Wl,-z,relro,-z,now`) on Linux release builds.
- Separate debug symbols (`objcopy --only-keep-debug` / `strip`) for symbolication servers while keeping production binaries lean.
