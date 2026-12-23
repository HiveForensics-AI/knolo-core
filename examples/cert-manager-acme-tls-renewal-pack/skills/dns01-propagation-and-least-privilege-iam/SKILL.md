# DNS-01 Wildcard Challenges & Scoped DNS Credentials

## Reliable Propagation Without Over-Privileged Keys
- Use `DNS-01` solvers for wildcard certificates (`*.example.com`) and private/internal endpoints unreachable from public `HTTP-01` validators.
- Scope DNS provider credentials (Route53 IAM role via IRSA/Workload Identity, Cloudflare scoped Zone Token) strictly to `TXT` record writes on the delegated `_acme-challenge` zone; delegate `_acme-challenge.<domain>` via CNAME to a dedicated challenge zone so production apex DNS records are never writable by cluster workloads.
- Configure `--dns01-recursive-nameservers=1.1.1.1:53,8.8.8.8:53 --dns01-recursive-nameservers-only` when split-horizon internal CoreDNS hides public authoritative TXT records and causes stuck `Pending` challenges.\n