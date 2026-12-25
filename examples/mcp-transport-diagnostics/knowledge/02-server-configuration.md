# MCP server configuration

A stdio client configuration has three parts that matter: `command`, `args`, and `env`. The client starts `command` directly, normally without a shell. Shell features such as `~`, `$VAR`, globs, `&&` and aliases are therefore not expanded unless the client documents that it does so.

```json
{
  "command": "/absolute/path/to/node",
  "args": ["/absolute/path/to/server.mjs", "--config", "/absolute/config.json"],
  "env": { "MY_SETTING": "value" }
}
```

Source: https://modelcontextprotocol.io/docs/tools/debugging

## spawn ENOENT: the command was not found

`spawn <command> ENOENT` in Node.js, or `FileNotFoundError` in Python, means the program itself could not be found. The server never ran, so it has no log.

The usual cause is a desktop application whose PATH differs from your terminal's. Version managers such as nvm add Node.js to PATH from a shell profile that a desktop application may never read.

Run `command -v node` in a terminal and use that absolute path as `command`. If the command is `npx`, use the absolute path of `npx`, and remember that `npx` itself needs `node` on PATH.

Lab: `launch-command-missing`

## Cannot find module: the script path is wrong

The command started, but its script did not exist. Node.js prints `Cannot find module` to stderr and exits. The client reports only `Connection closed`.

Relative paths are the usual cause. They resolve against the working directory chosen by the client, which may be `/`. Use absolute paths for the script, for configuration files, and for data directories.

Lab: `launch-script-missing`

Source: https://modelcontextprotocol.io/docs/tools/debugging

## Environment variables are not inherited

A variable exported in your shell can be missing in the server. Both official SDKs pass a short allow-list to a stdio child instead of the whole environment. On macOS and Linux it is HOME, LOGNAME, PATH, SHELL, TERM and USER. Windows has its own list.

Set every variable the server needs in the `env` block. Those entries are added to the allow-list; they do not replace it.

Test it: a server that works in a terminal and fails in a client is often missing a variable.

Do not put secrets in a configuration file that is committed to a repository.

Lab: `launch-env-not-inherited`

Source: https://py.sdk.modelcontextprotocol.io/client/transports/

## Connection closed: the server exited during startup

`Connection closed` means the process ended before it answered. It does not say why. The reason is on the server's stderr.

Run the exact command and arguments by hand, from a different directory, with a minimal environment:

```bash
cd / && env -i HOME="$HOME" PATH="$PATH" /absolute/node /absolute/server.mjs
```

A healthy stdio server waits silently for input. If it prints an error and returns to the prompt, that error is the cause.

Lab: `launch-exits-early`

## Validate a client configuration before restarting

1. Parse it: `python3 -m json.tool < config.json`. Trailing commas and comments are errors in plain JSON.
2. Check that `command` is an absolute path to an executable file.
3. Check that every path in `args` is absolute and exists.
4. Check that `args` is a list with one item per argument. `"--config /a/b"` as a single item is one argument, not two.
5. Restart the client completely. Many clients read the file only at startup.

A server should reject a bad configuration and exit rather than guess. `@knolo/mcp` refuses a relative `--config` path with `QUERY_INVALID: --config requires an absolute path.`

Lab: `knolo-config-relative`
