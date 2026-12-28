---
name: meson-sanitizers-unity-and-tests
description: Catch memory bugs and UB early in Meson CI using built-in -Db_sanitize, -Dwerror=true, -Db_lto=true release presets, and parallel meson test.
---
# Sanitizers, Warnings & Release Flags

## Quality Gates
- Maintain separate out-of-source build directories in CI: `meson setup build-san -Dbuildtype=debugoptimized -Db_sanitize=address,undefined -Dwerror=true` for sanitizer test sweeps, and `build-rel -Dbuildtype=release -Db_lto=true -Db_ndebug=if-release` for shipping artifacts.
- Declare explicit `timeout:` and `is_parallel:` properties on `test()` targets and run `meson test -C build --print-errorlogs --no-rebuild` so CI failures surface exact stderr immediately.
- Use `meson.project_source_root()` / `meson.current_build_dir()` (avoid deprecated `meson.source_root()`) so projects work cleanly both standalone and as subprojects.
