---
name: Knolo context
description: Answer from a pinned Knolo Knowledge Image and cite the object, image, and state root
---

This project answers from a pinned Knolo Knowledge Image over the local `Knolo`
MCP server. Use it instead of guessing when a task needs citable prior knowledge.

## Use

- Call `knolo_search` first, with the task's own words as the query.
- Call `knolo_get` for the object you intend to cite. Never cite an object you
  did not fetch.
- Call `knolo_status` when a tool answers nothing, to see whether an image is
  pinned and a config was found.
- Call `knolo_verify` before you repeat a receipt path or a `stateRoot`.

## Cite

Cite `imageId`, `objectId`, and `stateRoot` for every claim that comes from the
image. Keep the three together; an object id alone does not identify the bytes.

## Do not overstate

A receipt is an integrity check. `SATISFIED` means the evidence requirements in
the policy file were met. It does not mean a claim is proven, and it is not a
verdict about the world.

Do not describe a mounted image as live data. It is a snapshot at a digest.

## Do not

- Do not pass a caller or an image path as a tool argument. The server reads the
  caller and the pins from the config file only.
- Do not edit `knolo-mcp.json` mid-task. A missing or invalid config fails
  closed and the tools stop answering.
- Do not copy this server into an `assistant` block as a tool it does not have.
  It has the tools named above and nothing else.
