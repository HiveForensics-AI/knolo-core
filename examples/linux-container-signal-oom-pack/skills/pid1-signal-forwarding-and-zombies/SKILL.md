---
name: pid1-signal-forwarding-and-zombies
description: Trace a missed container stop signal and identify which parent must reap exited children.
---

# Trace the process that actually gets the signal

Use this when a service handles Ctrl+C in development but needs the full stop timeout in a container, or when a worker pool slowly exhausts its task allowance. Establish the PID namespace and the process tree before changing shutdown code.

## Find the signal recipient

The runtime normally sends the stop signal to the container's initial process. In a private Linux PID namespace this is PID 1. A Pod with a shared process namespace can have a different namespace init. Inspect the container start command and the tree from the same namespace. A process number seen on the host can differ from the one in the container.

Linux gives namespace init special protection. Ordinary signals such as SIGTERM and SIGINT with their default terminating disposition can be ignored by PID 1. Install explicit handlers in the service or run it behind an init. A runtime outside the namespace can still force termination with SIGKILL. When namespace init exits, Linux kills the remaining members of that namespace. A launcher that exits as soon as it forwards TERM can therefore interrupt cleanup.

## Review the image and the deployed command together

- Shell-form `ENTRYPOINT` or a shell-form `CMD` used as the main command can leave `/bin/sh -c` between the runtime and the service. Forwarding to the child depends on the shell and script. Interactive Ctrl+C typically signals a foreground process group, which can hide this error.
- For a single service, use exec form. Docker appends the exec-form `CMD` defaults to the entrypoint. Check orchestration overrides as well. In Kubernetes, `command` replaces the entrypoint and `args` replaces the default arguments.

```dockerfile
ENTRYPOINT ["/usr/local/bin/service"]
CMD ["serve", "--port", "8080"]
```

- If initialization needs a shell, finish the script with `exec /usr/local/bin/service "$@"`. This replaces the shell, preserves argument boundaries and leaves any PID 1 responsibilities with the service.
- Docker `--init` or an explicitly installed `tini` can receive signals and reap adopted descendants. With `ENTRYPOINT ["/sbin/tini", "--", "/usr/local/bin/service"]`, verify that path exists in the image. Tini normally forwards to its immediate child. Consider its `-g` option only when the intended workers share that child's process group. A worker that starts a new session needs separate supervision.

## Assign ownership of child exits

A zombie has already exited. Its parent still owes the kernel a wait for the status. Sending signals to a zombie cannot release the slot. A living parent that never waits keeps its own zombies even with Tini present. Orphans pass to a qualifying subreaper or namespace init.

Use the runtime's child lifecycle API or a dedicated wait loop. If handling SIGCHLD directly, wake a reaper and drain `waitpid(-1, ..., WNOHANG)` until it returns zero or reports no children. Retry interruptions. Several exits can share one notification. Keep a single owner for each child's status so a competing waiter cannot consume it. During shutdown, stop new forks, signal the workers, collect their statuses and report an appropriate exit code.

References for review include [Linux PID namespaces](https://man7.org/linux/man-pages/man7/pid_namespaces.7.html), [waitpid](https://man7.org/linux/man-pages/man2/waitpid.2.html), [Dockerfile entrypoints](https://docs.docker.com/reference/dockerfile/#entrypoint) and [Tini](https://github.com/krallin/tini).

See the [incident runbook](knowledge/trace-the-parent.md).

When using this guidance, cite the pinned state root and query receipt ID. A receipt is an integrity check. It does not mean a claim is proven. Include the observations that support the diagnosis.
