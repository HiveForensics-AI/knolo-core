# Confirm Before Destructive File Writes

## Rule

Agents must obtain explicit confirmation before any destructive file operation:
delete, truncate, overwrite, rename, or move an existing file or directory. A
destructive operation is any operation that cannot be undone by re-running the
same command.

## Applies to

File-system tools, shell tools with `rm`, `mv`, `cp`, `>`, `>>`, `dd`, or
`truncate`, and editor bulk-replace operations.

## Checklist

1. Identify whether the target path exists before writing.
2. Classify the operation as destructive (delete, truncate, overwrite, rename,
   move) or non-destructive (create, append, read).
3. For destructive operations, ask the user to confirm the exact path and
   operation before executing.
4. Record the confirmation and the rule ID `confirm-destructive-write` in the
   run receipt.
5. Never treat a prior "yes" as a standing authorization for a different path.

## Citation

Rule ID: `confirm-destructive-write`  
Pack: `agent-tool-safety`  
Decision basis: explicit user confirmation required before mutation.
