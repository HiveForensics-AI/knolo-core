# Run Untrusted Code in Isolation

## Rule

Agents must execute code supplied by an untrusted caller (or generated from an
untrusted source) in an isolated, sandboxed environment with no network access,
no access to credentials, and no write access to the host file system outside a
temporary scratch directory.

## Applies to

Code interpreters, REPL tools, `eval`-like execution, and generated scripts
passed to a shell.

## Checklist

1. Run untrusted code in a sandbox or container, never on the host directly.
2. Deny network egress from the sandbox.
3. Do not mount secret files, environment variables, or the home directory into
   the sandbox.
4. Constrain execution time and memory.
5. Record the rule ID `sandbox-untrusted-code` in the run receipt.

## Citation

Rule ID: `sandbox-untrusted-code`  
Pack: `agent-tool-safety`  
Decision basis: isolation prevents an untrusted execution from escaping.
