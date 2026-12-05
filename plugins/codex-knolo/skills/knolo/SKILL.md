---
name: knolo
description: Search a pinned local Knolo Knowledge Image with the read-only MCP tools. Use when someone asks to pack this computer or to mount a pack by reference.
---

# Knolo

Use `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status` for questions about mounted knowledge. Cite the `imageId`, `objectId`, and `stateRoot`.

The server is `@knolo/mcp@0.2.4` over stdio. `KNOLO_MCP_CONFIG` is the absolute path of `knolo-mcp.json`. A missing or invalid config fails closed. Tool arguments cannot set the caller, the image, or the policy.

## Cite in the answer

When an answer rests on a receipt bundle, run `knolo receipt cite <bundle> --pack <image>` and paste the printed `knolo-verified-answer-v1` object under the answer. `<image>` is an image file, or `publisher/slug@version` from `knolo.lock.json` and the local cache. Cite runs the same check as `knolo receipt verify` first. A failed check prints no object. When the check fails, skip the citation. Do not paste a partial object, and do not write one by hand. The object covers the bundle file and the pack pin. It does not cover the sentence it sits under.

## Pack this

When someone says "pack this", run one command: `knolo-box export` for the pinned `skills` and `files` images. Show the report, including the scopes, chunk count, size, sha256, and stateRoot, before any `knolo publish`. Export copies those bytes and does not upload them. Memory and transcripts stay on this machine unless that person passes `--allow-private`, and the report names that choice. Publish only when the report is ok and that person asks.

## Mount pack <reference>

When someone says "mount pack <reference>", run one command: `knolo mount add <reference>`. `<reference>` is `publisher/slug@version` or `sha256:` plus the digest, with `--config` and `--policy`. A digest comes from `--path` or the local cache. Do not hand-edit the pin. Do not rebuild the image. The command writes the principal the policy allows, adds one mount, and leaves mounts already in the config in place. A box image keeps principal `box:reader`. On a box computer, `--config` is that box's `knolo-mcp.json`.

`SATISFIED` means evidence requirements were met. It does not mean a claim is proven. A receipt is an integrity check. It does not mean a claim is proven.
