---
name: hsm-key-ceremony-and-zero-downtime-rotation
description: Execute auditable M-of-N HSM key ceremonies and multi-phase KEK/DEK rotations without service interruption.
---
# Auditable Key Ceremonies & Multi-Phase Rotation

## Rotation Lifecycle
- Separate key rotation into three phases: (1) publish new `kek_vN+1` for decrypt-capable validation, (2) switch all new wraps to `kek_vN+1`, and (3) run background re-wrap workers before retiring `kek_vN`.
- Enforce M-of-N quorum approval (smartcards or PED tokens) for master key generation, backup cloning, and destruction.
- Ship tamper-evident HSM audit logs to an append-only SIEM sink independent of application hosts.
