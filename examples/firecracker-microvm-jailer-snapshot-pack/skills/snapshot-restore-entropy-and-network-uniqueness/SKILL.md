# Snapshot Restore RNG Uniqueness & Network Identity Safety

## Preventing SnapshotRngUniqueness Collisions
Cloned Firecracker microVM snapshots boot in milliseconds, but every clone resumes with identical guest RAM state — including kernel CSPRNG state, TCP sequence numbers, and TLS session keys.
- Always attach a `virtio-rng` entropy device and trigger guest RNG reseeding (or kernel `VMGENID` / host-injected fresh seed via MMDS/vsock) immediately upon snapshot resume (`SnapshotRngUniqueness`) before generating any TLS nonces, UUIDs, or cryptographic keys.
- Never reuse the same TAP device, MAC address, or guest IP across simultaneous snapshot clones; isolate each restored VM in its own network namespace with NAT/eBPF egress rules and drop host-metadata routes except explicit MMDS v2 (`169.254.169.254`) with session tokens.
- Open snapshot memory files read-only (`MAP_PRIVATE` / copy-on-write) or via UFFD handler so one tenant's memory writes can never mutate the shared golden snapshot file.\n