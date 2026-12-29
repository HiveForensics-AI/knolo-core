# Fail-Closed Audit Devices and Preventing Disk-Full Outages

Vault's audit subsystem is strictly **fail-closed**: if EVERY enabled audit device fails to write a log record (for example because `/var/log/vault/audit.log` filled its disk partition!), Vault **refuses to return ANY response** to ANY API request — halting the entire cluster!

## Keeping audit logging both tamper-evident and resilient

- Enable **at least TWO independent audit devices** (for example a dedicated rotating `file` audit mount on its own volume PLUS a `socket` / `syslog` remote log shipper) so a single local disk hiccup or syslog glitch does not take Vault down — Vault succeeds as long as at least ONE audit device commits the entry!
- Configure `logrotate` with `copytruncate` or `postrotate` `kill -HUP $(pidof vault)` cleanly AND monitor audit volume free space + Vault `vault.audit.log.request` failure metrics!
- Verify HMAC-SHA256 salting is preserved (never enable `log_raw = true` in production, which dumps plaintext credentials into audit logs!).
