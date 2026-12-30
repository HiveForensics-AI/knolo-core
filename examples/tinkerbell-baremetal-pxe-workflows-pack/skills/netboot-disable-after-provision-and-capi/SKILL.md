---
name: netboot-disable-after-provision-and-capi
description: Toggle allowPXE=false post-provision cleanly and integrate Cluster API Provider Tinkerbell (CAPT) for K8s fleets.
---
# Safe Post-Provision Netboot Guardrails & CAPI Integration

## Operational Guidance
- Ensure Tinkerbell workflows (or Cluster API Provider Tinkerbell CAPT) flip Hardware spec.interfaces[].netboot.allowPXE=false once OS installation finishes so subsequent kernel reboots boot local disks instead of re-wiping servers.
- Monitor Workflow step status conditions, Smee DHCP/iPXE logs, and Rufio BMC Job failures via Prometheus so failed NIC cables or broken Redfish credentials surface immediately during rack bring-up.
