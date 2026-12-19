# Manifest inventory for a digital evidence handoff

## Review objective

An evidence handoff manifest describes the exact file set being transferred.
Assign a stable case identifier and a distinct item identifier to each file.
Record a relative path, byte length, SHA-256 digest, initial custodian and the
collection scope. Describe omissions and collection limitations explicitly.

## Manifest inventory procedure

Obtain the expected manifest pin through a separately controlled review record.
Compare the manifest's exact bytes with that pin before using its entries.
Enumerate the received files and compare the complete inventory with the listed
paths. A missing file, an unexpected file, a duplicate item or an ambiguous path
requires a discrepancy record. Do not silently remove an unexpected attachment
and report that the original transfer matched.

Keep the collection boundary specific. A directory export containing two files
does not establish that a disk, account or incident was captured completely.
An empty limitation field supplies no evidence about collection completeness.

## Demonstration rule

Rule `manifest-inventory` checks the synthetic case's pinned manifest and exact
two-file inventory. Editing a file and replacing its digest in the manifest
cannot pass against the earlier manifest pin. The fixture pin is a reviewed
test input; it is not an authenticated statement from a real collector.
