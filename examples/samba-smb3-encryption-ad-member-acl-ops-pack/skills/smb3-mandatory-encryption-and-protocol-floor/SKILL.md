---
name: smb3-mandatory-encryption-and-protocol-floor
description: Eliminate SMB1/SMB2 vulnerabilities and enforce encrypted file shares across LAN/WAN.
---
# SMB3 Protocol Floor, Signing & Transport Encryption

## Operational Guidance
- Set server min protocol = SMB3_00, client min protocol = SMB3_00, server signing = mandatory, and server smb encrypt = required (or desired per share) in smb.conf.
- Validate every smb.conf edit with testparm -s before reloading smbd/winbindd and restrict interfaces + bind interfaces only to trusted VLANs.
