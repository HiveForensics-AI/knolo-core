# Landlock LSM ABI Negotiation and Ruleset Construction

Landlock is an unprivileged Linux Security Module (Linux 5.13+) that restricts ambient filesystem and (from ABI v4+) TCP port access by real kernel object identity rather than racy path strings.

## Best-effort ABI probing vs strict fail-closed

- Query the running kernel's supported ABI via `landlock_create_ruleset(NULL, 0, LANDLOCK_CREATE_RULESET_VERSION)`.
- Mask requested `handled_access_fs` and `handled_access_net` bitmasks to the supported ABI version (for example `LANDLOCK_ACCESS_FS_REFER` requires ABI v2, `LANDLOCK_ACCESS_FS_TRUNCATE` requires ABI v3, TCP `BIND_TCP`/`CONNECT_TCP` requires ABI v4, `LANDLOCK_ACCESS_FS_IOCTL_DEV` requires ABI v5).
- Decide explicitly at design time whether an unsupported kernel (`ENOSYS` / `EOPNOTSUPP`) degrades gracefully or fails closed; security-critical sandboxes must refuse to start unisolated when isolation is required.

## Building rulesets cleanly

- Declare ALL relevant access rights in `ruleset_attr.handled_access_fs` so any path NOT granted by a rule is automatically denied.
- Open allowed directories and files with `O_PATH | O_CLOEXEC`, attach exact least-privilege masks (`LANDLOCK_ACCESS_FS_READ_FILE | LANDLOCK_ACCESS_FS_READ_DIR` for read-only data; never grant `MAKE_CHAR`, `MAKE_BLOCK`, or `EXECUTE` on writable temp directories), call `landlock_add_rule`, close the `O_PATH` FDs, then call `landlock_restrict_self(ruleset_fd, 0)`.
