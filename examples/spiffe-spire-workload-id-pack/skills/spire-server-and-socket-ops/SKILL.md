# SPIRE Server Resilience and Outage Triage

Because SVIDs are short-lived, a prolonged SPIRE Server outage stops SVID renewals once existing leaf certificates hit expiry.

## High availability and key custody

- Run multiple stateless SPIRE Server replicas backed by HA PostgreSQL/MySQL and an external `UpstreamAuthority` (AWS PCA, Vault PKI, cert-manager, or HSM-backed CA) so SPIRE Server nodes never hold the offline root key directly.
- Set `ca_ttl` and `default_x509_svid_ttl` with clear outage runway (for example `1h`–`4h` SVID TTL gives 30m–2h after the 50% renewal mark to recover a server outage before workloads drop connections).

## Fast triage checklist on mTLS handshake failures

- Verify clock sync (`chrony`/`ntpd`) across SPIRE Server, Agent, and workloads — even 60s of clock skew causes `not yet valid` X.509-SVID rejections because certificates are backdated only briefly.
- Inspect `spire-server entry show` and `spire-agent api fetch x509` to verify selector matching, parent ID linkage, and trust bundle serial parity across federated domains.
