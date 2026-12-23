# Vault / OpenBao PKI Hierarchy and Short-Lived Leaf Certificates

Generating a self-signed Root CA directly inside an online Vault mount exposes your root private key to every online cluster compromise. Keep the Root CA offline and let Vault operate strictly as an Intermediate Issuing CA!

## Production PKI engine invariants

- Generate the Root CA offline (HSM or air-gapped key ceremony), generate a CSR inside Vault's intermediate PKI mount (`pki_int/intermediate/generate/internal` so the intermediate private key NEVER leaves Vault!), sign the intermediate CSR offline with a bounded path-length constraint (`max_path_length=0`), and import the signed intermediate chain back into Vault.
- Configure narrow per-service PKI roles (`allowed_domains`, `allow_subdomains=false` unless needed, `allow_bare_domains`, `allow_any_name=false`, `allow_ip_sans=false` unless explicitly required, `enforce_hostnames=true`).
- Issue **short-lived leaf certificates** (`ttl=24h` to `72h`, `max_ttl=168h`) with `no_store=true` (when revocation lists are unnecessary thanks to short TTLs!) so high-churn Kubernetes pods and microservices never bloat Raft storage with millions of expired certificate leases!
