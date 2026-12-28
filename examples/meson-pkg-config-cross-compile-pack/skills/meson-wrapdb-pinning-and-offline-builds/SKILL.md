---
name: meson-wrapdb-pinning-and-offline-builds
description: Make Meson native builds reproducible and air-gap safe by pinning WrapDB source_hash SHA-256 digests and enforcing --wrap-mode=nodownload in CI.
---
# Meson Dependency Pinning & Offline Hermeticity

## Dependency Governance
- Commit `subprojects/*.wrap` files with explicit `source_hash` / `patch_hash` SHA-256 digests in `meson` (never unpinned `revision = head`) and pre-populate `subprojects/packagecache/` for air-gapped CI builds using `--wrap-mode=nodownload`.
- Control system vs fallback dependency resolution intentionally via `--wrap-mode=nofallback` (distro/package builds requiring system `pkg-config` libs) vs `--force-fallback-for=...` (hermetic static releases).
- Keep `PKG_CONFIG_PATH` / `PKG_CONFIG_LIBDIR` explicit and clean when building against custom sysroots so host `/usr/lib/pkgconfig` files never leak into builds.
