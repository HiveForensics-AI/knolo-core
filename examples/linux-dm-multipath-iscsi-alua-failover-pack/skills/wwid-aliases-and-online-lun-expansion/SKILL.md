---
name: wwid-aliases-and-online-lun-expansion
description: Prevent device-name drift across reboots and expand SAN volumes cleanly online.
---
# Deterministic WWID Aliases & Zero-Downtime LUN Resize

## Operational Guidance
- Pin multipaths aliases by hardware WWID in /etc/multipath.conf instead of relying on /dev/sdX ordering or unpinned user_friendly_names.
- After expanding a SAN LUN, rescan SCSI paths, run multipathd resize map <alias>, and then grow LVM/PV/filesystem without unmounting.
