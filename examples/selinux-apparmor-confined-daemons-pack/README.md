# SELinux Enforcing Labels, audit2allow Hygiene & Confined Daemon Policies Knowledge Pack

Linux Mandatory Access Control (MAC) operations for keeping SELinux Enforcing, persistent semanage fcontext labels, boolean tuning, and minimal policy modules.

## Included Skills
- `selinux-enforcing-fcontext-and-restorecon` - Persistent semanage fcontext Labels, restorecon vs chcon & Port Binding
- `selinux-booleans-and-minimal-audit2allow` - Scoped SELinux Booleans, Reviewing audit2allow Output & Permissive Domains
- `apparmor-profile-complain-and-enforce` - AppArmor Complain-Mode Profiling, Explicit Abstractions & Container Profiles

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: f701e49ee122b5e7abc487502f7687441d13961e0cf5396e164abeccc3f80829`)
- Verified `stateRoot`: `sha256-03fedc3375ac6e28d3bf925a13303c051c8b4768ea0afc3927bac3d0adcee36e`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/selinux-apparmor-confined-daemons-pack/build.mjs
node examples/selinux-apparmor-confined-daemons-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
