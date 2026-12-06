---
name: knolo
description: Search a pinned local Knolo Knowledge Image with the read-only MCP tools. Use when someone asks to pack this computer or to mount a pack by reference.
---

# Knolo

Use `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status` for questions about mounted knowledge. Cite the `imageId`, `objectId`, and `stateRoot`.

The server is `@knolo/mcp@0.2.4` over stdio. `KNOLO_MCP_CONFIG` is the absolute path of `knolo-mcp.json`. A missing or invalid config fails closed. Tool arguments cannot set the caller, the image, or the policy.

## Cite a verified receipt bundle

When the user requests a portable receipt citation and you have both a local receipt bundle and its matching pinned Knowledge Image, run `knolo receipt verify <bundle.json> --pack <pack.v5>` first. Only after it exits successfully, run `knolo receipt cite <bundle.json> --pack <pack.v5>` and paste the complete `knolo-verified-answer-v1` JSON object beneath the answer. Use the same bundle and pinned pack for both commands. See `docs/guides/verified-answer.md`.

If verification or citation fails, do not paste or invent a verified-answer object; instead state that verification was unsuccessful. Do not publish private receipt bundles or image content. The object verifies the bundle bytes and pack pin, **not** the truth of the sentence beside it.

## Pack this

When someone says "pack this", run one command: `knolo-box export` for the pinned `skills` and `files` images. Show the report, including the scopes, chunk count, size, sha256, and stateRoot, before any `knolo publish`. Export copies those bytes and does not upload them. Memory and transcripts stay on this machine unless that person passes `--allow-private`, and the report names that choice. Publish only when the report is ok and that person asks.

## Mount pack <reference>

When someone says "mount pack <reference>", run one command: `knolo mount add <reference>`. `<reference>` is `publisher/slug@version` or `sha256:` plus the digest, with `--config` and `--policy`. A digest comes from `--path` or the local cache. Do not hand-edit the pin. Do not rebuild the image. The command writes the principal the policy allows, adds one mount, and leaves mounts already in the config in place. A box image keeps principal `box:reader`. On a box computer, `--config` is that box's `knolo-mcp.json`.

`SATISFIED` means evidence requirements were met. It does not mean a claim is proven. A receipt is an integrity check. It does not mean a claim is proven.
