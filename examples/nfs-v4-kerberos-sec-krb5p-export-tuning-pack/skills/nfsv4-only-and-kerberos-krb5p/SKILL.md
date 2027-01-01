---
name: nfsv4-only-and-kerberos-krb5p
description: Disable legacy NFSv2/v3 RPC daemons and authenticate mounts cryptographically with Kerberos.
---
# NFSv4-Only Port 2049 Lockdown & sec=krb5p Encryption

## Operational Guidance
- Disable NFSv2 and NFSv3 in /etc/nfs.conf (vers2=n, vers3=n, vers4=y) so only TCP/2049 is exposed with zero rpcbind/mountd/statd firewall surface.
- Enforce sec=krb5p (or krb5i) with root_squash and explicit client CIDRs in /etc/exports so spoofed client IPs cannot forge UID 0 access.
