# Integrated Raft Storage, Auto-Unseal, and Recovery Keys

Operating Vault in production requires clear custody over BOTH the storage quorum and the master/seal key lifecycle.

## Storage and seal reliability rules

- Standardize on **Integrated Storage (Raft)** on a 3- or 5-node cluster across availability zones with fast local NVMe disks, automated encrypted hourly snapshots (`vault operator raft snapshot save`), and verified restore drills into an isolated staging cluster.
- Enable **Cloud KMS / HSM Auto-Unseal** so node reboots unseal cleanly without manual human intervention, AND distribute the Shamir **Recovery Keys** (for example 5 shares, threshold 3) separately via PGP-encrypted custodians (NEVER store all recovery shares together in one wiki or S3 bucket!).
- Note: KMS Auto-Unseal creates a hard runtime dependency on that KMS key — NEVER delete or revoke access to the KMS wrapping key without executing a clean `vault operator unseal -migrate` first!
- Disable host swap (`disable_mlock` only when container/OS swap is provably off and encrypted/restricted) and enforce TLS 1.2/1.3 everywhere (`tls_disable = 0`, never plaintext HTTP even on private VPCs).
