---
name: butane-strict-compilation-and-version-pinning
description: Author human-readable Butane YAML configs and compile with butane --strict in CI to catch schema errors.
---
# Strict Butane Compilation & Immutable First-Boot Provisioning

## Operational Guidance
- Write host configurations in version-controlled Butane YAML (.bu) with pinned variant/version (for example fcos 1.5.0) and compile to Ignition JSON in CI via butane --strict --files-dir=. so deprecated or invalid fields fail immediately.
- Remember that Ignition executes exclusively in initramfs on first boot and fails the entire boot on error; always validate rendered .ign files with ignition-validate and boot-test in QEMU/VM before rolling node-pool changes.
