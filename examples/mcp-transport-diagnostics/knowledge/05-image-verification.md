# Knowledge Image verification

A Knolo Knowledge Image is one file that an agent mounts read-only. Two pins identify it. Both are checked before the MCP server accepts a connection.

- `sha256` identifies the exact file bytes. It is 64 lowercase hex characters.
- `stateRoot` identifies the logical knowledge state committed inside the image. It is `sha256-` followed by 64 hex characters.

Record both when you receive an image, from a channel you trust. Values computed from a file you already have only prove that the file equals itself.

## Compute and compare the two pins

```bash
shasum -a 256 files.v5
knolo verify files.v5
```

The first command prints the byte digest; on Linux use `sha256sum`. The second checks the image's internal structure and prints `stateRoot`. `commitDigest` in the same output is a different value and is not a pin.

`knolo verify` alone does not know which image you wanted. It confirms that a file is internally consistent. Comparing its output with a trusted pin is what identifies the file.

## IMAGE_INVALID: the image does not match its pin

If the bytes or the state root differ from the configured pins, `@knolo/mcp` prints `IMAGE_INVALID` to stderr and exits before MCP starts. The client sees `Connection closed` and no tools.

Causes, most likely first: the image was rebuilt and the configuration still has the old pin; the path points at another image; a copy was truncated or converted; the file was altered.

Do not fix this by pasting the new digest into the configuration. First find out why the file changed. Update the pin only when the new image comes from a source you trust.

Lab: `knolo-pin-mismatch`

## Fail closed: what must stop when verification fails

Failing closed means that a failed check produces no knowledge at all, not older or partial knowledge.

- A pin mismatch at startup: no server.
- A mounted file that changes and no longer matches its pin: the next call returns `IMAGE_INVALID` and no hits.
- An audit record that cannot be written: `AUDIT_UNAVAILABLE` and no hits.
- A policy that denies the principal: `ACCESS_DENIED` and no hits.

The host application must fail closed as well. An agent that answers from model memory after one of these errors has hidden the failure. Report the error code and leave the answer empty.

Source: https://github.com/HiveForensics-AI/knolo-core/blob/main/packages/mcp/README.md

## What a receipt proves, and what it does not

Every search writes a receipt that records the query, the image pins, the caller and the results. `knolo receipt verify` replays that query against the pinned image and checks that the recorded result matches.

A receipt verifies integrity and retrieval provenance. It does not establish that a claim is true.

A verified receipt shows that this image returned these passages for this query. It does not show that the passages are correct or current, that the answer written from them is faithful, or that a better source does not exist.

Source: https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/receipt-bundle.md
