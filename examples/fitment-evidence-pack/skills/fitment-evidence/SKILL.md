---
name: fitment-evidence
description: Match explicit scoped compatibility assertions and preserve source provenance.
---

# Fitment evidence and provenance

FITMENT_DEMO: Prefer current, authorized manufacturer or supplier catalog
records. Record document identity, publisher, review date, SKU, covered
vehicle configuration, and whether the document explicitly supports or
excludes that configuration. Check the source and authority yourself; a
label in a file is not authentication.

An explicit positive assertion can support only the configuration it covers.
An explicit exclusion can rule out only the configuration it covers. A
missing catalog entry, a different side, or a different year range is not
proof of incompatibility. Keep positive and negative evidence separately so
that disagreement is visible. Escalate conflicting current assertions rather
than choosing the most convenient one.

Use an explicit freshness policy appropriate to the supplier. The demo uses
365 days solely to make the behavior reproducible. It rejects records dated
after the decision date or older than that example policy. A review date
alone does not establish that a catalog remains accurate.

A cryptographic pin or verified Knolo receipt can show which image and
query-result bytes were used. It cannot authenticate the publisher, prove a
catalog fact, or establish that the workflow collected every needed detail.
