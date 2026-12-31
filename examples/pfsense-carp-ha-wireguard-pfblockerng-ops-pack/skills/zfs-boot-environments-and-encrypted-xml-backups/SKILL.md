---
name: zfs-boot-environments-and-encrypted-xml-backups
description: Leverage pfSense ZFS boot snapshots before upgrades and maintain encrypted off-box config.xml backups.
---
# ZFS Upgrade Snapshots & Encrypted Off-Box Config Backups

## Operational Guidance
- Create a named ZFS Boot Environment snapshot immediately before upgrading pfSense or major packages so kernel or driver regressions revert in one reboot.
- Enable encrypted AutoConfigBackup (or automated pull backups of config.xml) with the recovery key escrowed offline so bare-metal rebuilds restore identical rulesets and certificates rapidly.
