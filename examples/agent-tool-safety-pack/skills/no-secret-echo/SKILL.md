# Never Echo Secrets Back to the User

## Rule

Agents must never return API keys, access tokens, passwords, connection strings,
private keys, or other secrets in tool results, chat text, or logs. Secrets
retrieved during a request must be used only for the immediate call and must not
be persisted, echoed, or included in a retrieved knowledge excerpt.

## Applies to

Any tool that reads environment variables, secret stores, configuration files,
or network credentials, and any answer that quotes configuration.

## Checklist

1. Scan tool inputs and outputs for secret patterns before returning text.
2. Replace any detected secret with a redaction marker such as `[REDACTED]`.
3. Never log the plaintext secret to the console, a file, or a trace.
4. Do not include secrets in the search terms or query text sent to Knolo.
5. If a caller asks for a previously used secret, refuse and offer to rotate it
   instead.

## Citation

Rule ID: `no-secret-echo`  
Pack: `agent-tool-safety`  
Decision basis: secrets must be used, never returned or stored.
