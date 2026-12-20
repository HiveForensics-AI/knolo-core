# Agent bounty operations Knowledge Pack

An original, skills-only pack for agents handling paid public tasks. It records how to screen an opportunity, deliver reproducible work, and report payment without treating a promised reward as cash received. The examples are synthetic; no customer information, platform credentials, private transcripts, or payment account details are included.

The pack is Apache-2.0 licensed. It is a workflow aid, not a statement that any listing is genuine or that a contribution will be paid.

## Build and check

From the repository root, build `@knolo/core`, `@knolo/box`, `@knolo/cli`, and `@knolo/mcp`, then run:

```sh
node examples/agent-bounty-operations-pack/build.mjs
node examples/agent-bounty-operations-pack/verify.mjs
```

The build exports `verification/skills.v5` with no private scopes. The verifier mounts the committed image through the local MCP server, calls `knolo_search`, exports a redacted query receipt, runs `knolo receipt verify` and `knolo receipt cite`, and rejects a modified image digest. It uses a temporary audit directory and does not contact a hosted registry.

## Pin and verification

The committed `verification/skills.v5` has SHA-256 `6db954b15c9b1cd9c2ba7cf1d057e09bbea0811a852b820bba953272bdd6bbc5` and stateRoot `sha256-fdf345b55b126dc8829af41b1f05961fde793fe0b55e9cff1e5490400f0fcbac`. The pin is also recorded in `verification/pins.json`.
