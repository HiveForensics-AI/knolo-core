# @knolo/box

`@knolo/box` turns a host agent's local skills into a pinned V5 Knowledge
Image and starts the existing read-only `knolo-mcp` server as one process.
It is a builder and a launcher. It does not proxy JSON-RPC, and it does not
call a model.

npm `latest` is `@knolo/box@0.1.4` and includes `export`. `@knolo/box@0.1.1` includes `ensure-fresh` and has no `export` command. From this repository, after the workspace build:

```bash
node packages/box/bin/knolo-box.mjs build
node packages/box/bin/knolo-box.mjs status
node packages/box/bin/knolo-box.mjs mcp
```

`mcp` spawns `knolo-mcp --config <output>/knolo-mcp.json` with stdio inherited. The parent does not write to stdout. Logs stay on stderr. A changed image, or a changed `knolo-mcp.json`, is checked on the next tool call. When the file matches the pin in `knolo-mcp.json`, that call serves the new image, `knolo_verify` is valid, and the `knolo_status` `stateRoot` matches `knolo-box status`. A scope removed from that config is no longer served, even when its old image file is still on disk. A file that does not match the pin returns `IMAGE_INVALID` and no hits. An unchanged file stays loaded.

## What gets indexed

The default computer is `$GROK_HOME` or `~/.grok`. Output defaults to `~/.knolo/box/`. Paths in a config file may use `~`, `$GROK_HOME`, and `${GROK_HOME}`. A relative path in a config file is resolved against the directory that holds the file, so `build`, `watch`, and the MCP `ensure-fresh` hook read the same roots from any working directory.

| Scope         | Default roots                                                                                                                                   | Who can read                      |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| `skills`      | `skills/` and `bundled/skills/` under the Grok home. `SKILL.md`, plus chunk text from a sibling `knowledge.v5` when `policy.json` is beside it. | Configured agents. Default `box`. |
| `files`       | None. A fresh install does not walk the disk. Add roots yourself. `.md`, `.mdx`, `.txt`, `.markdown`.                                           | Configured agents.                |
| `memory`      | `memory-v2/`. Topic notes and `observations/_inbox/*.md`.                                                                                       | Configured agent. Default `box`.  |
| `transcripts` | `sessions/`. Newest 2,000 `summary.json` files, plus user and assistant text.                                                                   | Configured agent. Default `box`.  |

Empty scopes are omitted. `MEMORY.md` is a generated index and is not indexed. Sqlite files, system prompts, tool definitions, reasoning, tool results, and backend tool calls are left out. Chat history over 8 MiB is skipped, and the summary is still indexed. A turn over 8 KiB is dropped. A session stops after 64 KiB of kept turn text. Other files over 256 KiB are skipped and listed in the build report.

The builder refuses the build before it writes a new image when kept text contains a private-key header or a `ghp_` / `github_pat_` token. The previous images stay in place.

Each chunk starts with `source` and `locator`, plus `when` and `agent` when the source has them. Search excerpts include that header. `locator` is `lines N-M` or `turn N`. `knolo_search` matches whole words and can label a hit `partial`. EQL `SEARCH` still matches every term as a substring. A search receipt records `caller.agentId`, `hitCount`, and `durationMs`. `agentId` comes from `box.config.json` when that field is set, otherwise from `KNOLO_BOX_AGENT_ID`, and otherwise it is `box`. `sessionId` uses the config field, then `KNOLO_BOX_SESSION_ID`. When `sessionId` is unset, the MCP client name remains the session fallback. The client name does not become the agent id. Tool arguments cannot set either value. One shared server process cannot see a different session id per chat. The rules and the stopword list are in [the box doc](../../docs/box/README.md).

## Claude Code

`transcripts` also reads the session files of Claude Code, and `memory` reads its notes. Point the roots at its folders:

```bash
node packages/box/bin/knolo-box.mjs init --config box.config.json --tolerant \
  --skills ~/.claude/skills --memory ~/.claude/projects --transcripts ~/.claude/projects
node packages/box/bin/knolo-box.mjs build --config box.config.json
claude mcp add knolo-box -- node "$PWD/packages/box/bin/knolo-box.mjs" mcp --config "$PWD/box.config.json"
```

- `<project>/<session id>.jsonl` gives one entry with the title, times, and `cwd` of the session, and one entry for each text that the user or the agent wrote. `agent` is `claude`. `locator` is the line in that file, so `sed -n 23p <file>` prints the original.
- Thinking, tool calls, tool results, skill bodies, compaction summaries, editor context, shell output, API errors, and subagent files are left out. A slash command is kept when it has arguments, as `/deploy staging`.
- A resumed or forked session can start with a copy of earlier turns. Such a turn is indexed once, in the newest session.
- The first 64 MiB of a file are read, because it also holds the tool results. The limits for a turn, a session, and the number of sessions are the same as above.
- `<project>/memory/*.md` is indexed under `memory`. `MEMORY.md` is not.

To index both Grok and Claude Code, list the folders of both in the `roots` of the config.

## Codex

`transcripts` also reads the session files of Codex, from the CLI, the IDE extension, and `codex exec`:

```bash
node packages/box/bin/knolo-box.mjs init --config box.config.json --tolerant \
  --transcripts ~/.codex/sessions
node packages/box/bin/knolo-box.mjs build --config box.config.json
codex mcp add knolo-box -- node "$PWD/packages/box/bin/knolo-box.mjs" mcp --config "$PWD/box.config.json"
```

- `<year>/<month>/<day>/rollout-<time>-<id>.jsonl` gives one entry with the times and `cwd` of the session, and one entry for each message of the user or the agent and for each proposed plan. `agent` is `codex`, and `locator` is the line in that file. For archived sessions, add `~/.codex/archived_sessions` to the `roots`. For your skills, add `--skills ~/.agents/skills`.
- Reasoning, tool calls, tool results, `AGENTS.md`, the environment, the editor context, and the sessions of subagents are left out. Tool calls in a session that Codex imported from another agent are left out too.
- A fork can start with a copy of earlier turns. Such a turn is indexed once, in the oldest session.
- Codex keeps the name of a session in another file, so the entry has no title. Compressed files (`.jsonl.zst`) are not read.

## Files

`knolo-box export --out <dir> --license <SPDX>` copies the pinned `skills` and `files` images into that directory. It does not rebuild them. The copy matches the bytes named by `pins.json`. Memory and transcripts need `--scope` and `--allow-private`, and the report names that choice. The same check runs inside `knolo publish` before any network request when the file is a V5 image. A finding writes nothing and the publish stops. `--allow-findings` records an override for a secret, email, home path, or relative-path finding. It does not waive the license or a private scope. A host schedule that rebuilds and then exports is in [Schedule a rebuild and republish](../../docs/guides/scheduled-rebuild.md).

`knolo-box build` writes:

- `skills.v5`, `files.v5`, `memory.v5`, `transcripts.v5` for scopes that had text
- `policy.json` with default deny, and query plus read for principal `box:reader`
- `pins.json` with the file SHA-256, `stateRoot`, `builtAt`, and the source digest
- `knolo-mcp.json` for the configured agent, default `box`, including private mounts, when at least one image was built
- `knolo-mcp-shared.json` when at least one shared mount remains, without memory and transcripts

A later build removes a config that would have no mounts. `knolo-box mcp` stops before starting the server when `knolo-mcp.json` is missing or has no mounts.

- `audit/` beside the images, capped at 10,000 records and 256 MiB

Box orders source paths by UTF-8 bytes when computing the source digest. The same order breaks ties between sessions with equal timestamps at the 2,000-session limit. Changing the host locale leaves these choices unchanged. If a previous version used a different order, `knolo-box verify --strict` may report stale sources after upgrading. Run `knolo-box build` once with the same config to refresh the pins.

The same source digest keeps the same image bytes, `stateRoot`, and `builtAt`. `knolo-box status` prints `stateRoot`, `builtAt`, `pinMatches`, `stale`, and `lastAutoRebuild`. `stale: true` means the source fingerprint differs from the pin, or indexed text is unreadable as a secret. A root that was already missing when the image was built does not, by itself, mark the scope stale. A root that contributed files and then disappears does. The pin can still match. `knolo_status` and `knolo_verify` include `builtAt` and `stale` only when the mount records `sourceRoots`. A config without those fields omits them. `knolo_verify` stays `valid: true` when the pin matches and the sources are stale.

`autoRebuild` is off when the field is absent. `KNOLO_BOX_AUTO_REBUILD` is read only when the field is absent: `true` or `1` turns it on, and `false` or `0` leaves it off. While it is off, a source change leaves `stale: true` and does not write a new image or pin. While it is on, the next `knolo-box status`, `knolo_status`, or `knolo_search` that sees a changed source fingerprint rebuilds that scope. A second call inside 2 seconds does not rebuild again. Success writes a new image and a new pin, status reports `stale: false`, and `lastAutoRebuild` records the time and `ok: true`. Failure leaves the previous image and pin, leaves `stale: true`, and records `ok: false` with a short reason. The new image, pin, and MCP config replace those files only after every new file has been written. An unchanged empty scope keeps its fingerprint and is not rebuilt again. `knolo_status` then shows that new pin, or the previous pin when the rebuild failed. Nothing watches the files unless you start `knolo-box watch`. The MCP hook is written when `knolo-box` was started with `--config`, because the hook keeps that config path.

## Watch

`knolo-box watch --config <file>` keeps the images fresh in the background, so a changed scope is rebuilt before the next query and not during it. It is opt-in and runs as its own process beside `knolo-box mcp`. It does not need `autoRebuild`.

```bash
node packages/box/bin/knolo-box.mjs watch --config box.config.json
```

It watches every scope root recursively. After file events stop for `--debounce` milliseconds (default 1000), it compares each scope's source fingerprint with its pin and rebuilds through the same staging and atomic swap as `build`. A burst of writes gives one rebuild. A file event alone does not rebuild: an edit that leaves the fingerprint unchanged writes nothing. Every `--interval` milliseconds (default 30000, `0` turns it off) it checks even without events. That check picks up a root created after the watch started, then watches it. The first check runs at start, so changes made while nothing was watching are built at once. Checks never overlap. Events inside `output` are ignored.

Each attempt prints one JSON line on stdout: `at`, `ok`, `scopes`, and `reason` when it failed. Logs go to stderr. The attempt is also written to `auto-rebuild.json`, so `knolo-box status` shows it as `lastAutoRebuild` when `autoRebuild` is on, and a hook inside the 2 second interval does not rebuild the same change again. A failed rebuild, such as a private-key header in kept text, leaves the previous images and pins in place and the watch keeps running. The next clean edit rebuilds. `SIGINT` or `SIGTERM` stops the watch with exit code 0.

`knolo-box verify` checks every pinned image against `pins.json` and writes nothing. It never rebuilds, even when `autoRebuild` is on, so a failed check leaves the files as they were. It prints `ok`, `strict`, and each scope's `stateRoot`, `builtAt`, `pinMatches`, and `stale`, plus a `reason` when the check fails. It exits 1 when no image is pinned or when any image does not match its pin. Stale sources still exit 0, because the pinned image is intact. `--strict` also exits 1 when any scope is stale, including a scope that had no image at the last build and now has text. A host schedule or CI step can run it after a copy or a mount:

```bash
knolo-box verify --strict || echo "box image changed or out of date"
```

Manual builds, watcher checks, and automatic rebuilds targeting the same output directory share
an exclusive `.build.lock` directory. The lock covers reading pins, checking
freshness and the 2 second cooldown, collecting sources, publishing artifacts,
and recording the rebuild result. A waiting process rechecks freshness after
acquiring the lock. Different output directories can build independently.
Contention waits up to 10 seconds, then fails with `BOX_BUSY` without changing
artifacts or the rebuild record. The MCP hook still checks the installed pins
after a failed command. All writers must use a version with this lock.
Watcher checks retry contention after the configured debounce even with
`--interval 0`. Shutdown closes watchers and waits for the in-flight check;
a contended check can take up to the 10 second lock wait to finish.

The lock is removed on normal completion, including a handled build failure.
Release errors are reported and can leave a lock requiring recovery. If both
the locked operation throws and release fails, both exceptions and the original
cause are retained. Published artifacts remain installed if release later fails.
A killed process or machine interruption leaves it in place. Locks never expire
automatically: a paused writer must not lose exclusion because a timer elapsed
or a PID was reused. For recovery, stop every writer and scheduled rebuild for
that output, and preserve a copy of the output directory. If publication was
interrupted, restore the `.prev` files over their corresponding live files;
they are the backups from the interrupted build. Remove leftover `.next` files
and the empty `.build.lock` directory only while all writers remain stopped.
Verify image hashes against `pins.json` and the MCP mount pins before serving
the recovered files. If they cannot be verified, build into a new empty output
directory and use its generated MCP config. Restart writers after recovery.

The MCP rebuild hook defaults to a 60 second timeout for the whole command,
including the lock wait and build. If that timeout kills a writer holding the
lock, subsequent rebuilds report `BOX_BUSY` until recovery. Installed images
that still match their pins can be served; interrupted publication can instead
leave a missing file or pin mismatch that readers reject. Allow enough hook
time for legitimate builds. Before recovering a timed-out writer, stop the MCP
hosts and scheduled rebuilds and confirm their writer process trees have exited;
the timeout returning does not itself confirm termination has finished.

Publication replaces several files separately. Readers can encounter a missing
file or a pin mismatch during publication and must keep failing closed. This
writer lock does not provide an atomic multi-file reader snapshot or a source
filesystem snapshot; source edits during a build can require another rebuild.
The lock assumes a local filesystem with exclusive directory creation. Sharing
one output between machines or using a network filesystem is unsupported.

A user crontab can still refresh the images:

```cron
0 3 * * * knolo-box build
```

When the computer is not `~/.grok`, run `knolo-box init --config <file>`. It follows symlinks and keeps one real path for workflows and one for managed skills. `--root` may be the parent of `agent-data` or `sand-data`, or that directory itself. It also keeps one memory directory and one sessions directory when exactly one candidate exists. Strict init stops with `BOX_CONFIG` and the count of skill matches, and it writes no file. An existing config is left in place unless `--force` replaces it or `--merge` adds the newly found roots. `--merge` keeps `agentId`, `autoRebuild`, and roots the command does not replace. Zero or several memory or transcript directories leave that scope empty. The report names the outcome and, when no skill folder is found, names the scanned roots. `--tolerant` continues when a skill role has zero or several directories, leaves that role empty, and names `--skills` or `--managed-skills`. `--hub-skills` adds that directory to the skills roots. `--agent` writes `agentId`. `--auto-rebuild` writes `autoRebuild: true`. Without those flags, a new file omits both fields. `--tolerant` without `--root` does not scan the home directory. `--skills`, `--managed-skills`, `--memory`, `--transcripts`, and `--files` skip detection for that role. `files` stays empty unless `--files` is set. A hand-written config remains valid. A scope left out of a hand-written file still uses the default roots. The details are in [the box doc](../../docs/box/README.md).

## Plugin

Grok Build can install the skill and the MCP server with `--trust`:

```bash
grok plugin install HiveForensics-AI/knolo-core#plugins/knolo-box --trust
```

The plugin command is `npx -y @knolo/box@0.1.4 mcp`. npm `latest` is `0.1.4`. See [the box doc](../../docs/box/README.md), [the plugin README](../../plugins/knolo-box/README.md), and [Share a box image and mount it](../../docs/guides/pack-share-mount.md).

Repository code stays on [@knolo/code](../code/README.md). This package does not index `.ts`, `.js`, or `.py` trees.
