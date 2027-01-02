# Linux io_uring, NVMe Queue Depth & Direct I/O Durability Knowledge Pack

Original Apache-2.0 engineering runbook covering Linux io_uring submission/completion rings, O_DIRECT alignment, fsync durability barriers, and NVMe namespace tuning.

## Included Skills
- `io-uring-rings-and-sqpoll` - io_uring Submission Batching, Registered Buffers & Security
- `odirect-alignment-and-fsync-barriers` - O_DIRECT Sector Alignment, Write Barriers & fsync Durability
- `nvme-queue-depth-and-scheduler` - NVMe Queue Depth, Scheduler Choice & Write Amplification Control

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 61fb5112044648077c031f076d51d8ea7dd71c2e225fda4a49fd72e07b13a3f2`)
- Verified `stateRoot`: `sha256-176abed6752b015f752f9782a4e1270c1d2efe49e903bcffed342a0fdf2dd264`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/linux-io-uring-nvme-storage-pack/build.mjs
node examples/linux-io-uring-nvme-storage-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
