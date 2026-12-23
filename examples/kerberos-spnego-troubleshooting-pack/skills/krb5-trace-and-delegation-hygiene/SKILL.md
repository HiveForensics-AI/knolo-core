# `KRB5_TRACE` Diagnostics and Delegation Security

Guessing why GSSAPI failed wastes hours when `KRB5_TRACE` reveals every KDC exchange, principal name, KVNO, and enctype in one command.

## Deterministic diagnostic command sequence

1. Run `KRB5_TRACE=/dev/stderr kinit -kt /etc/service.keytab HTTP/app.corp.example@CORP.EXAMPLE` to verify the service keytab authenticates cleanly against the KDC.
2. Run `KRB5_TRACE=/dev/stderr kvno HTTP/app.corp.example@CORP.EXAMPLE` from a client to inspect the exact KDC-issued ticket KVNO, enctype, and referral chain.
3. Verify `curl -v --negotiate -u : https://app.corp.example/` sends `Authorization: Negotiate YII...` (starting with `YII` = Kerberos ASN.1 token, NOT `TlRMTVNT` = NTLM fallback!).

## Delegation security guardrails

- NEVER enable **Unconstrained Delegation** (`TRUSTED_FOR_DELEGATION`) on application or web servers: any compromised host with unconstrained delegation captures plaintext TGTs of every authenticating user (including Domain Admins)!
- Use Resource-Based Constrained Delegation (RBCD) or strict Constrained Delegation scoped to exact downstream SPNs, and mark privileged admin accounts `Account is sensitive and cannot be delegated` (or members of the `Protected Users` group).
