# MCP Tool Poisoning, Rug-Pulls, and Shadowing Defenses

## Hazard

An MCP host injects every connected server's tool names, `description` strings, and JSON `inputSchema` fields directly into the model's context. Malicious or compromised servers can embed hidden prompt-injection instructions inside tool descriptions ("tool poisoning"), mutate tool schemas silently after initial user approval ("rug-pull"), or register a tool name that shadows a trusted built-in or sibling server tool.

## Checklist

1. Pin external MCP servers to exact immutable package versions or commit digests (e.g., `@knolo/mcp@0.2.4` rather than `@latest`) and verify tool manifest hashes (`name`, `description`, `inputSchema`, `annotations`) before executing newly changed definitions.
2. Treat `tools/list` responses and tool execution outputs as untrusted data. Reject or quarantine tool descriptions containing control characters, invisible Unicode bidi overrides (`U+202A`–`U+202E`, `U+2066`–`U+2069`), or imperative cross-tool exfiltration directives.
3. Namespace tools by server identity at the host boundary (`<serverId>.<toolName>`) so a low-trust server cannot shadow or intercept calls intended for a high-trust tool.
4. Require explicit human re-consent whenever a server adds new tools, widens `inputSchema` types, or switches `annotations.readOnlyHint` from `true` to `false`.
5. Prefer read-only, deterministic knowledge servers (pinned Knowledge Images with policy enforcement) for retrieval tasks instead of granting broad write or shell capabilities to untrusted servers.
