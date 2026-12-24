# containerd Registry Mirrors via hosts.toml & TLS Pinning

## Operational Rules
- Migrate away from deprecated inline `registry.mirrors` blocks in `config.toml` and use `config_path = "/etc/containerd/certs.d"` with per-registry `hosts.toml` files so mirror edits take effect without restarting containerd.
- Configure pull-through cache mirrors with `capabilities = ["pull", "resolve"]` and explicit CA certificate paths; never enable `skip_verify = true` in production.
- Pin critical base images by immutable `@sha256:...` digest in pod specs so mirror resolution cannot serve unexpectedly mutated tags.
- Enforce image pull rate-limit headroom by caching Docker Hub and public registries through an internal Harbor or Zot mirror.

## Verification Checklist
- Test pulling a fresh image tag with `ctr image pull --hosts-dir /etc/containerd/certs.d` and confirm traffic hits the local mirror.
- Audit `/etc/containerd/certs.d/*/hosts.toml` to ensure zero `skip_verify = true` entries exist.\n