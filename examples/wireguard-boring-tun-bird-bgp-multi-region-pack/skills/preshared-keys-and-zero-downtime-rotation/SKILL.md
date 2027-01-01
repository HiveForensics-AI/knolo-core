---
name: preshared-keys-and-zero-downtime-rotation
description: Add symmetric post-quantum defense-in-depth and rotate WireGuard keys without severing links.
---
# Post-Quantum PresharedKeys & Staged Key Rotation

## Operational Guidance
- Generate unique per-peer PresharedKey values (wg genpsk) stored in 0600 root-only configs or injected via PostUp/systemd credentials.
- Rotate gateway keys cleanly by standing up a secondary wg1 interface on an adjacent UDP port, cutting traffic over, and decommissioning wg0 after active handshakes drain.
