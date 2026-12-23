# MinIO Erasure Coding Parity & Quorum Guarantees

## Planning ErasureParityQuorum Safely
MinIO splits each object across an erasure set of `N` drives into `K` data blocks and `M` parity blocks (`EC:M`), where `N = K + M`.
- **Write Quorum:** Requires `K + 1` healthy drives (or `N/2 + 1` when `M = N/2`) to commit writes safely (`ErasureParityQuorum`); **Read Quorum:** requires `K` drives.
- Never deploy single-drive or `EC:0` pools for durable production data; target `EC:4` on 12–16 drive sets so simultaneous drive failures plus an active heal do not lose write quorum.
- Keep drive capacities homogeneous inside each server pool and mount direct-attached XFS volumes with `noatime` rather than software RAID underneath MinIO.\n