---
name: cmake-modern-targets-and-presets
description: Keep C/C++ CMake builds maintainable and uniform across dev and CI by using target_* commands, CMakePresets.json, and out-of-source build dirs.
---
# Modern Target-Based CMake & Presets

## Build Hygiene
- Use target-scoped commands (`target_include_directories`, `target_compile_options`, `target_link_libraries` with explicit `PRIVATE`/`PUBLIC`/`INTERFACE`) instead of global `include_directories()` or `add_compile_options()` that pollute third-party subprojects.
- Commit `CMakePresets.json` defining canonical `dev`, `asan-ubsan`, and `release` presets (selecting `-G Ninja`, compiler flags, and `binaryDir: "${sourceDir}/build/${presetName}"`) so developers and CI run identical invocations.
- Enforce out-of-source builds and avoid `file(GLOB ...)` without `CONFIGURE_DEPENDS` (better yet, list source files explicitly so adding/removing `.cpp` files triggers deterministic reconfiguration).
