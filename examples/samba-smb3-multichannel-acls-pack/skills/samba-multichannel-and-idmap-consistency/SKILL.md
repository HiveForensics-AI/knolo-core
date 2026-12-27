---
name: samba-multichannel-and-idmap-consistency
description: Scale Samba throughput cleanly with SMB3 Multichannel and keep UID/GID mappings consistent across domain members using idmap_rid or idmap_ad.
---
# Multichannel Scaling & AD Identity Mapping

## Throughput & Identity
- Enable `server multi channel support = yes` only on servers with multiple NICs or RSS-capable 10/25GbE interfaces of matching speeds, verifying with `smbstatus` and PowerShell `Get-SmbMultichannelConnection`.
- On Active Directory domain member servers, configure deterministic `idmap_rid` or `idmap_ad` ranges (non-overlapping with the default `*` `tdb` domain) identically across all file servers so UIDs/GIDs never drift across nodes.
- Back up `/var/lib/samba/` TDB databases consistently using `tdbbackup` (not raw file copy while `smbd` is running).
