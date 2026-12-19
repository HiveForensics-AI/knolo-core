---
name: box-build-refusals
description: Why knolo-box build or export refuses, and which flags do not override it.
---

# box-build-refusals

`knolo-box` turns local skills, memory, transcripts and files into a pinned
image. It would rather write nothing than write something unsafe, and every
refusal says which check fired.

## The messages

| stderr line                                                                                   | Cause                                                                       |
| --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `BOX_SECRET: Indexed content matched a publish secret check (...). No new image was written.` | A file matched a secret pattern, such as `aws-access-key` or `github-token` |
| `BOX_EXPORT: --license needs an SPDX id.`                                                     | `export` was run without `--license`                                        |
| `BOX_CONFIG: Could not read <path>.`                                                          | The `--config` file does not exist or is unreadable                         |
| `BOX_CONFIG: Could not use managed skills path <path>.`                                       | The `--managed-skills` folder does not exist                                |

## BOX_SECRET cannot be waved through

`--allow-private` does not turn the secret check off. The build still prints
`BOX_SECRET`, still exits 1 and still writes no image. The flag is for
private-scope content that is otherwise allowed. Do not use it on anything you
plan to publish. Remove or rotate the secret, then build again.

The message lists the check names, not the matched text, so it is safe to paste
into a ticket. Search your sources for the pattern it names.

## A refused build writes nothing

A refused build exits 1 and writes no new image, so a script that ignores the
exit code carries on as if the build had worked. Check the exit code.

## Publishing checklist

1. Build from a folder that holds only content you wrote for sharing.
2. `knolo-box build`, then `knolo-box status` and confirm `pinMatches: true`
   and `stale: false`.
3. `knolo verify <image>`.
4. `knolo-box export --out <dir> --license Apache-2.0`, then read
   `export-report.json` and make sure `findings` is empty.
5. Run a search through the MCP server and keep the receipt, verify and cite
   output beside the image.
