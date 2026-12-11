---
name: mcp-refuses-to-start
description: Why knolo-mcp exits at startup, and what each message means.
---

# mcp-refuses-to-start

`knolo-mcp` checks its whole config before it serves a single request. If any
check fails it prints one line to stderr and exits with a non-zero code. It
never starts in a half-working state. A host usually shows this as "server
failed to start" or "connection closed", so read the server's stderr first.

## The messages

| stderr line                                                             | Cause                                                 |
| ----------------------------------------------------------------------- | ----------------------------------------------------- |
| `QUERY_INVALID: Knolo MCP config path must be absolute.`                | `--config` or `KNOLO_MCP_CONFIG` is a relative path   |
| `IMAGE_INVALID: Image <id> does not match its SHA-256 pin.`             | The file's bytes differ from the mount's `sha256`     |
| `IMAGE_INVALID: Image <id> does not match its state-root pin.`          | The bytes are a valid image, but not the pinned state |
| `IMAGE_INVALID: agentId <x> is not listed in any mount's agents array.` | `agentId` is missing from every mount's `agents`      |

Every path in the config (`auditDir`, `grokHome`, each mount's `path` and
`policyPath`, KAR graph paths) must be absolute too.

## Why a host trips the relative-path check

A host starts the server from its own working directory, which is rarely your
project folder. `./knolo-mcp.json` that works in your shell resolves
somewhere else under the host, so the server refuses it instead of guessing.
Put the absolute path in the host config. On Windows, use forward slashes or
double every backslash in JSON.

## Pin errors are the feature, not the bug

The SHA-256 error and the state-root error mean different things:

- SHA-256 mismatch: the bytes on disk are not the bytes you pinned. A partial
  copy, a CRLF conversion, a re-export, or tampering all look the same.
- State-root mismatch with a matching SHA-256 cannot normally happen, since
  the bytes decide the root. If you see only this one, the pin in the config
  was edited by hand. Copy both values from `pins.json` instead.

Do not paste the new hash into the config to make the error go away. First run
`knolo verify <image>`. If it passes, the image is intact and you are pinning
a different, intact image: decide that on purpose. If it fails, see
`tampered-image-triage`.

## Check list, in order

1. Is the config path absolute?
2. Does `knolo verify <mount path>` pass?
3. Do the config's `sha256` and `stateRoot` equal `pins.json` (or the
   publisher's receipt)?
4. Is the `agentId` listed in `agents` on at least one mount?
5. Does `policyPath` exist, and is the file the policy that built the image?
