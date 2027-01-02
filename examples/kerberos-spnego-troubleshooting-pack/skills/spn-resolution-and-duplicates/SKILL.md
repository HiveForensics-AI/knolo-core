# Service Principal Name (SPN) Resolution and Duplicate SPN Faults

The #1 cause of HTTP SPNEGO (`Negotiate`) silently falling back to NTLM or failing with `KDC_ERR_S_PRINCIPAL_UNKNOWN` is a mismatch between the SPN requested by the client and the SPN registered in Active Directory / MIT KDC.

## Canonical SPN rules (`HTTP/<fqdn>@REALM`)

- Browsers and `curl --negotiate` construct the SPN from the URL hostname (`HTTP/app.corp.example@CORP.EXAMPLE`); check `rdns` / `dns_canonicalize_hostname` in `krb5.conf`: when `rdns = true`, a DNS `CNAME` or mismatched reverse `PTR` record rewrites the requested SPN to the backend host's A/PTR name, causing immediate `Server not found in Kerberos database` errors behind load balancers!
- In Active Directory, NEVER register the exact same SPN on two separate user/computer accounts: duplicate SPNs break Kerberos ticket issuance for BOTH accounts silently (`setspn -X` detects duplicates forest-wide).
- Verify exact case-sensitive realm matching (`CORP.EXAMPLE`) and `[domain_realm]` mappings in `/etc/krb5.conf` so hostnames in `.corp.example` map unambiguously to the target realm.
