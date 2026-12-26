# Transparent Node-to-Node Encryption & Safe Upgrades

## Zero-Disruption Cilium Rollouts
- Enable `encryption.enabled=true` with `encryption.type=wireguard` (and `nodeEncryption=true` where required) for kernel-speed pod-to-pod encryption while adjusting Pod MTU by -60/-80 bytes to prevent IP fragmentation.
- Run `cilium connectivity test` on staging after kernel or Cilium minor upgrades and always drain/upgrade DaemonSet pods with `maxUnavailable: 1` while verifying `cilium status --wait`.\n