# Virtio Disk/Network Rate Limiters & Ephemeral Rootfs Hygiene

## Eliminating Noisy-Neighbor I/O Exhaustion
- Configure token-bucket `rate_limiter` budgets (`bandwidth` + `ops`) on both `virtio-block` drives and `virtio-net` interfaces so a single rogue sandbox cannot saturate host NVMe queues or NIC bandwidth.
- Mount shared base rootfs images read-only (`is_read_only: true`) with per-VM thin-provisioned dm-thin/overlay scratch volumes, and securely zero or discard ephemeral thin snapshots immediately after VM teardown.
- Enforce explicit memory ballooning (`deflate_on_oom: true`) only with tested guest kernels, and monitor host `/dev/kvm` fd counts and jailer chroot cleanup on abrupt worker restarts.\n