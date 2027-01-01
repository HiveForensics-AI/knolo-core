---
name: fts-flatcurve-xapian-indexing
description: Replace heavy JVM Solr stacks with lightweight in-process Dovecot FTS Flatcurve Xapian indexes.
---
# FTS Flatcurve (Xapian) Fast Local Mailbox Search

## Operational Guidance
- Enable fts_flatcurve with fts_autoindex = yes, fts_autoindex_max_recent_msgs bounded, and fts_enforced = yes so IMAP BODY/TEXT searches stay sub-second without external Solr RAM overhead.
- Schedule periodic doveadm fts optimize and monitor Xapian index size per mailbox so corrupted indexes can be rebuilt cleanly via doveadm fts rescan.
