---
name: redis-bayes-and-greylisting-persistence
description: Back Rspamd statistical learning, greylisting, and rate limits with dedicated Redis persistence.
---
# Redis-Backed Bayes Classifier & Neural/Greylist State

## Operational Guidance
- Point local.d/redis.conf and classifier-bayes.conf to an isolated Redis instance with AOF/RDB persistence and maxmemory-policy volatile-lru.
- Wire Dovecot IMAPSieve Junk/Not-Junk moves to rspamc learn_spam and learn_ham so user feedback continuously improves Bayes accuracy.
