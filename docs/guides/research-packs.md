# Research packs

A research pack is a V5 Knowledge Image built from files that are already
on disk. The host supplies the caller. Knolo does not call a model, does
not download an image, and does not run the agent.

```bash
knolo research package \
  --question "Annual enterprise refunds are available within 30 days." \
  --agent reviewer \
  --source notes.md \
  --source policy.md \
  --out dist/research.knolo
```

The image stores the question, one chunk per source, and the SHA-256 of
each source file. The same inputs write the same bytes. An existing output
path, a missing source, or a source over the text cap writes nothing.

To pack a Cortex trace, pass the image that produced it and the trace file
together. A trace that records KAR evaluations also needs `--graph`, the
same file `knolo cortex verify` would use. The plan stays inside the trace.
The trace is checked before the pack is written. A failed check writes
nothing. The packed trace is that receipt. It is an integrity check. It
does not mean a claim is proven. `SATISFIED` means the evidence requirements
in the trace were met.

```bash
knolo research package \
  --question "What did the inspection find?" \
  --agent reviewer \
  --source notes.md \
  --cite cite.knolo \
  --trace answer.cortex.json \
  --graph knowledge.kar.json \
  --out dist/research.knolo
```

When `--cite` is set, the image also stores a composition record. The record
cites that image by `stateRoot` and SHA-256. It does not copy the cited
bytes. The record's `compositionRoot` is checked before the pack is written.
When `--graph` is set, the checked graph is stored in the same image. The
command does not write a sibling `.kar.json`.

The second agent receives the image file. `knolo research verify` checks
the image roots the same way `knolo verify` does, then re-checks a stored
composition record, Cortex trace, and KAR graph. Pass `--cited` for each
cited file, in member order, to check those bytes. Without `--cited`, digest
mode succeeds and says the cited bytes were not supplied. `--require-material`
fails when a member has no bytes. A failed check exits non-zero with the
existing error code. The command does not call a model and does not download
an image.

```bash
knolo research verify dist/research.knolo --cited cite.knolo --json
```

**Compare with a second copy of the sources.** Editing `notes.md` after
packaging leaves the image intact. A receiver who has a separate copy can
check whether its bytes match. For the two-file example at the top, run
this from the receiver's directory.

```bash
knolo research verify dist/research.knolo --source policy.md --source notes.md --json
```

Check for `"sourceFilesChecked": 2` in the result. Supply every original file
once, in any order. Directories can differ. Basenames, file bytes (including
line endings) and stored file digests must match. Use a path such as `./-h`
for names starting with a dash. A missing, extra, repeated or changed
source fails the command. Without `--source`, the CLI opens no originals.
Use `--cited` to check a cited image independently.

[Google ADK](../../examples/google_adk_python/README.md)
and [Pydantic AI](../../examples/pydantic_ai/README.md) both mount it with
the existing read-only server and call `knolo_search`. The server does not
download the image and does not run the research. Point `mounts[].path` at
the image. Set `stateRoot` from `knolo verify`. Set `sha256` to the SHA-256
of the file bytes. `commitDigest` is not that pin.

```bash
npx -y @knolo/mcp@0.2.7 --config /absolute/knolo-mcp.json
```

`knolo_search` keeps each remaining term as a whole word. This command does
not add a Hub tool, a publish tool, or a write tool.

`knolo search <query> --research` asks Hub for packs whose latest image has
metadata `role: research-pack`. `--agents` stays the agent-definition
namespace. Pin a result with `knolo add`. Queries still run after mount.

Two skill packs install with the existing skill commands. They tell the host
to search a pinned image, cite the receipt, package with `knolo research
package`, and share the digest from `knolo verify`.

```bash
knolo skill check examples/skills/research-and-cite
knolo skill check examples/skills/share-findings
knolo skill pack examples/skills/research-and-cite --out dist/research-and-cite
knolo skill pack examples/skills/share-findings --out dist/share-findings
knolo skill publish dist/research-and-cite --hub ./catalog
knolo skill publish dist/share-findings --hub ./catalog
knolo skill install research-and-cite --hub ./catalog --dir ./skills
knolo skill install share-findings --hub ./catalog --dir ./skills
```

`--hub ./catalog` is a directory on this machine. This guide does not log in
or publish to the public registry.

An operator who wants the public registry publishes the image with the
existing command.

```bash
knolo publish dist/research.knolo --slug research-notes --version 1.0.0 --license Apache-2.0
```

The offline example is [examples/research-pack](../../examples/research-pack/README.md).
See [Two agents sharing knowledge](agents-sharing-knowledge.md).
