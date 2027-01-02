---
name: deno-least-privilege-permissions
description: Realize Deno's security sandbox in production by replacing -A/--allow-all with explicit host, path, and env-var allowlists plus --deny-* overrides.
---
# Deno Least-Privilege Permission Sandbox

## Sandbox Discipline
- Never run production `deno` services with `-A` / `--allow-all` (which completely disables the sandbox); enumerate exact allowlists such as `--allow-net=api.stripe.com:443,127.0.0.1:5432 --allow-read=./static --allow-env=DATABASE_URL,PORT`.
- Use explicit `--deny-net=169.254.169.254` and `--deny-run` / `--deny-ffi` flags to block cloud metadata SSRF and subprocess execution even when broader permissions are needed.
- Pin permission sets inside `deno.json` `tasks` and container `CMD` so security posture is code-reviewed and reproducible.
