# Consul Default-Deny ACLs & Least-Privilege Token Scoping

## Operational Rules
- Configure `acl.enabled = true` with `acl.default_policy = "deny"` and `acl.enable_token_persistence = true` on every cluster before registering production services.
- Never distribute the initial management bootstrap token to applications; issue narrow agent tokens, service registration tokens, and KV prefix policies per workload identity.
- Enable TLS for RPC, Serf gossip encryption (`encrypt`), and `verify_incoming` / `verify_outgoing` / `verify_server_hostname` across all servers and clients.
- Rotate gossip encryption keys safely using `consul keyring -install`, `-use`, and `-remove` without cluster downtime.

## Verification Checklist
- Confirm unauthenticated HTTP API requests to `/v1/kv/` return HTTP 403 Permission Denied.
- Verify `consul keyring -list` shows active gossip encryption across WAN and LAN pools.\n