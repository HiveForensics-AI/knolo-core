# containerd CRI Configuration & systemd Cgroup Alignment

## Operational Rules
- Set `SystemdCgroup = true` under `[plugins."io.containerd.grpc.v1.cri".containerd.runtimes.runc.options]` on every systemd-based Kubernetes node so kubelet and containerd never fight over cgroup v2 hierarchy ownership.
- Pin the sandbox pause image (`sandbox_image`) to an internal mirrored digest matching the Kubernetes release so node restarts never stall on external registry outages.
- Enable `discard_unpacked_layers = true` only when nodes do not push or export images locally; it significantly reduces root-disk consumption on ephemeral worker nodes.
- Isolate untrusted multi-tenant pods using RuntimeClasses backed by Kata Containers or gVisor shims configured as explicit containerd runtimes.

## Verification Checklist
- Run `containerd config dump` and confirm `SystemdCgroup = true` matches `kubelet --cgroup-driver=systemd`.
- Verify `crictl info` reports healthy runtime status with zero deprecated plugin warnings.\n