# Local search and branch replay in Pi

This [Pi extension](https://docs.pi.dev/latest/extensions) connects one local V5 Knowledge Image to `knolo_search`. It also registers a human command, `/knolo-replay`. When you switch branches in Pi's session tree, the command follows the branch you selected. It checks the receipt for that branch's most recent search without running another model turn.

## Try the offline test

From this directory with Node 22.19+ and npm, run

```sh
npm install --ignore-scripts --no-fund --no-audit
npm test
```

The test uses Pi 1.10.0's extension loader and in-memory session manager. It invokes the registered tool directly, records two results and switches back to the first branch. The command must select the earlier receipt. The test also swaps in another valid receipt, changes the saved bytes, changes the mount and policy settings and blocks the audit directory. It uses synthetic transit notes. No model, account or network is needed after installation.

## Try it in Pi

To generate a temporary demo with two public sample notes, run

```sh
node smoke.mjs --demo
```

Set `KNOLO_PI_CONFIG` to the absolute filename printed by that command. For example, with a POSIX shell and an installed Pi client, run

```sh
export KNOLO_PI_CONFIG="$(node smoke.mjs --demo)"
pi -e ./index.mjs
```

In PowerShell, use `$env:KNOLO_PI_CONFIG = node smoke.mjs --demo` before launching Pi. Each demo invocation creates a fresh temporary directory containing the image, policy and config. Delete the directory when finished.

Ask Pi to use `knolo_search` for `ferry`. The excerpt says that ferry passes are blue. Run `/knolo-replay` to check the saved receipt. Repeat with `tram`, then return to the earlier turn using `/tree` and replay again. The two receipt IDs should differ. Normal agent turns use your configured model and can send excerpts to its provider.

## Use your own image

Start from the demo config and replace the paths, pins and principal with your own values. The file uses the [Knolo tools configuration](../../packages/knolo-tools/README.md) with one mount, absolute paths for the image, policy and audit directory, and an `agents` list including `pi`. The principal needs permission to query chunks. Keep the config, trusted pins and audit directory under the operator's control, outside untrusted projects. Use a dedicated audit directory and keep it private. Receipts contain query text.

Only `query` is a tool argument. The extension loads the configured mount for every call, checks the caller, searches locally and replays the receipt before returning excerpts. The tool result includes the matching object IDs, byte ranges and roots. Its Pi details store a receipt ID and SHA-256 of the exact receipt file.

The replay command checks the most recent search on the active branch against the current mount and the saved digest. A missing, changed or expired receipt cannot pass. If the latest invocation failed, the command warns instead of falling back to an older success. Keep both session history and receipts for as long as you need this check. A successful replay checks the retrieval record. It cannot establish the truth of the source or validate an assistant's later answer.

Apache-2.0.
