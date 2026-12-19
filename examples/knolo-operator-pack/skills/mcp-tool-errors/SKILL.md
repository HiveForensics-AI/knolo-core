---
name: mcp-tool-errors
description: Error codes returned by knolo_search and knolo_get once the server is running.
---

# mcp-tool-errors

After startup succeeds, tool failures come back as an MCP result with
`isError: true` and one text line that starts with a code. The server is
still running. Fix the cause and call the tool again.

## The codes

| Code                  | Message starts with                                            | Cause and fix                                                        |
| --------------------- | -------------------------------------------------------------- | -------------------------------------------------------------------- |
| `ACCESS_DENIED`       | `Knolo policy denies query access to image <id>.`              | The mount's `principal` has no `allow` rule for `query` on that kind |
| `AUDIT_UNAVAILABLE`   | `Could not persist the Knolo query record: <errno>`            | `auditDir` cannot be created or written                              |
| `STATE_ROOT_MISMATCH` | `Image <id> is no longer mounted at the requested state root.` | `knolo_get` was given a `stateRoot` the mount does not serve         |
| `IMAGE_UNAVAILABLE`   | `Knolo image <id> is not mounted.`                             | `imageId` is not an `id` of any mount                                |

## ACCESS_DENIED

The policy is deny-by-default. A rule must allow both `query` (for search) and
`read` (for `knolo_get`) for the mount's `principal` on the object `kind`.
The principal comes from the config, never from tool arguments, so a model
cannot grant itself access. Change the policy and rebuild the image, since the
image stores the policy root.

## AUDIT_UNAVAILABLE comes with no hits

Search writes its receipt before it returns anything. If the receipt cannot be
saved, you get the error and no hits, on purpose: an answer without a record
is not allowed. The errno at the end tells you why. `EEXIST` on `mkdir` means a
file sits where the directory should be. `EACCES` or `EPERM` means the host
runs as a user that cannot write there. Point `auditDir` at a folder the host
owns.

## STATE_ROOT_MISMATCH is about freshness

`knolo_get` reads at the `stateRoot` that a search returned. If the mount was
swapped or the config re-pinned between the search and the read, the root no
longer matches and the read is refused rather than served from a different
state. Search again and use the new `stateRoot`.

## What a model should do

Report the code and the stated cause. Do not retry with guessed ids and do not
answer from memory as if the lookup had worked. A failed lookup is a result.
