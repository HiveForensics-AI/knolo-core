---
name: meson-cross-files-and-native-binaries
description: Cross-compile C/C++ cleanly with Meson using versioned --cross-file definitions, native:true host tools, and isolated build vs host machine flags.
---
# Meson Cross-Compilation Standards

## Cross-Build Hygiene
- Define explicit, version-controlled `--cross-file` INI manifests specifying `[binaries]`, `[built-in options]`, `[properties]` (`sys_root`, `pkg_config_libdir`), and `[host_machine]` (`system`, `cpu_family`, `cpu`, `endian`).
- Always mark build-time code generators (protobuf compilers, lexer generators, custom scripts) with `native: true` in `dependency()` / `executable()` so Meson compiles them for the build machine rather than the target CPU.
- Never probe runtime behavior via `cc.run()` without providing a cross-file property fallback or compile-time `cc.sizeof()` / `cc.compiles()` check.
