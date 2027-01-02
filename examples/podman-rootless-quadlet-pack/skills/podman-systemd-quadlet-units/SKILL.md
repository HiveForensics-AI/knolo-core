# Podman Declarative systemd Quadlets & Dependency Ordering

## Operational Rules
- Author production services as Quadlet `.container`, `.network`, and `.volume` files under `~/.config/containers/systemd/` (or `/etc/containers/systemd/`) instead of deprecated `podman generate systemd` output.
- Pin immutable image digests (`Image=registry.example.com/app@sha256:...`) in Quadlet files and define `HealthCmd`, `HealthInterval`, and `HealthOnFailure=kill` so systemd restarts wedged processes automatically.
- Use `Secret=<name>,type=env,target=API_KEY` backed by `podman secret` instead of hardcoding credentials in `Environment=` directives.
- Set `Restart=on-failure` with `RestartSec=5s` and explicit `After=network-online.target` ordering for network-dependent containers.

## Verification Checklist
- Run `/usr/libexec/podman/quadlet --user --dryrun` in CI or staging to validate generated unit syntax before `systemctl --user daemon-reload`.
- Confirm `systemctl --user status <service>` shows clean active state and healthy readiness checks.\n