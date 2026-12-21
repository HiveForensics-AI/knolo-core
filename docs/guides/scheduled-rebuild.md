# Schedule a rebuild and republish

Knolo does not run cron, a timer, or a file watcher. A host schedule is a
separate process. The running server rebuilds a stale scope when
`autoRebuild` is true and the next `knolo-box status`, `knolo_status`, or
`knolo_search` sees a changed source fingerprint. The schedule uses the same
command the server writes into `knolo-mcp.json`.

These steps run from this checkout with
`node packages/box/bin/knolo-box.mjs ensure-fresh --config box.config.json`.

The published packages named here are `@knolo/cli@6.2.12`,
`@knolo/box@0.1.3`, `@knolo/mcp@0.2.5`, and `@knolo/core@6.2.6`.
`@knolo/box@0.1.3` includes `export`. `@knolo/box@0.1.1` includes
`ensure-fresh` and has no `export` command. `knolo outdated` is in
`@knolo/cli@6.2.12`. The server
speaks stdio and does not open a port. A receipt is an integrity check.
`SATISFIED` is not a result of this routine.

The offline smoke is `node --test examples/scheduled-rebuild/smoke.mjs`. It
does not call the public registry and it does not publish a pack. On Windows,
Node reads `USERPROFILE` instead of `HOME`, so each step sets both.

## Turn on autoRebuild

`knolo-box init --auto-rebuild` writes `autoRebuild: true`. Without that
field, `ensure-fresh` returns immediately and leaves the pin in place.

```bash
# Step: build
export HOME="$KNOLO_SCHEDULE_HOME"
export USERPROFILE="$HOME"
mkdir -p "$HOME/skills/billing" "$HOME/memory/topics" "$HOME/grok"
cat > "$HOME/skills/billing/SKILL.md" <<'EOF'
The billing note says annual refunds stay within thirty days.
EOF
cat > "$HOME/memory/topics/note.md" <<'EOF'
A private billing memory note stays on this machine.
EOF
node packages/box/bin/knolo-box.mjs init \
  --config "$HOME/box.config.json" \
  --skills "$HOME/skills" \
  --memory "$HOME/memory" \
  --auto-rebuild \
  --tolerant
node packages/box/bin/knolo-box.mjs build --config "$HOME/box.config.json"
```

`init` leaves memory and transcripts on this machine. The build policy allows
query and read for principal `box:reader`.

## Refresh, then stop on a failed rebuild

`ensure-fresh` rebuilds when the source fingerprint changed. A second call
inside 2 seconds does not rebuild again. Unchanged sources do not rebuild.
The command exits 0 even when the rebuild fails. Read `lastAutoRebuild.ok`.
When that value is false, stop. Do not export that run and do not publish it.
A failed rebuild leaves the previous image and pin.

```bash
# Step: refresh
export HOME="$KNOLO_SCHEDULE_HOME"
export USERPROFILE="$HOME"
cat > "$HOME/skills/billing/SKILL.md" <<'EOF'
The billing note says annual refunds stay within thirty days.
A later note records the posted exception.
EOF
node packages/box/bin/knolo-box.mjs ensure-fresh --config "$HOME/box.config.json"
node packages/box/bin/knolo-box.mjs status --config "$HOME/box.config.json"
```

## Export the shareable scopes

`knolo-box export` copies the current `skills` and `files` bytes. It does
not rebuild the image. The copy keeps the `sha256` and `stateRoot` in
`pins.json`. Memory and transcripts stay out unless `--allow-private` is
set, and the report names that choice. A failed check writes nothing and
exits 1.

```bash
# Step: export
export HOME="$KNOLO_SCHEDULE_HOME"
export USERPROFILE="$HOME"
mkdir -p "$HOME/export"
node packages/box/bin/knolo-box.mjs export \
  --config "$HOME/box.config.json" \
  --out "$HOME/export" \
  --license Apache-2.0
cmp "$HOME/.knolo/box/skills.v5" "$HOME/export/skills.v5"
```

Publish only an image whose report has `ok: true`. Leave memory and
transcripts on the machine.

```bash
# This fails. Memory stays on this machine.
export HOME="$KNOLO_SCHEDULE_HOME"
export USERPROFILE="$HOME"
node packages/box/bin/knolo-box.mjs export \
  --config "$HOME/box.config.json" \
  --out "$HOME/private-export" \
  --license Apache-2.0 \
  --scope memory
```

## Publish only a new pin

`knolo publish` is the host's network step. Run it only when export printed
`ok: true` and the skills or files sha256 differs from the digest already
published. The host chooses the next version. This guide does not republish
the same version with different bytes. An unchanged pin is not a new
release.

```bash
# Network. The smoke does not run this.
node packages/cli/bin/knolo.mjs publish "$KNOLO_SCHEDULE_HOME/export/skills.v5" \
  --slug billing \
  --version 1.0.1 \
  --license Apache-2.0 \
  --publisher hiveforensicsai \
  --category general
```

When nothing changed, refresh again and leave the published digest in place:

```bash
# Step: idle
export HOME="$KNOLO_SCHEDULE_HOME"
export USERPROFILE="$HOME"
node packages/box/bin/knolo-box.mjs ensure-fresh --config "$HOME/box.config.json"
```

## The other computer

`knolo outdated` reads that computer's `knolo.lock.json` and reports a newer
registry version. It is not the publisher's trigger. It does not download
bytes or change the lockfile. Exit 0 means every pin is current.
