---
name: pigeonhole-imapsieve-and-script-limits
description: Trigger spam/ham retraining safely on Junk folder moves while bounding Sieve execution.
---
# Pigeonhole IMAPSieve Spam Learning & Resource Caps

## Operational Guidance
- Restrict sieve_extensions, sieve_max_script_size, sieve_max_actions, and sieve_max_redirects so user-uploaded ManageSieve scripts cannot create mail loops or fork bombs.
- Use imapsieve_mailbox rules with sieve_pipe_bin_dir pointing exclusively to audited static scripts (such as rspamc learn_spam/learn_ham).
