---
name: declarative-userdata-and-cattle-node-replacement
description: Provision immutable nodes declaratively via TOML userdata or Butane/Ignition and replace drifted nodes cleanly.
---
# Declarative Node Provisioning & Ephemeral Replacement

## Operational Guidance
- Pin containerd registry mirrors, kubelet eviction thresholds, and sysctl parameters declaratively in Bottlerocket userdata TOML or Flatcar Butane configs stored in Git.
- Treat immutable worker nodes as disposable: never hand-patch files in /etc; update the declarative config/AMI version and cycle Auto Scaling Groups or Cluster API MachineDeployments cleanly.
