# Custody continuity for a digital evidence handoff

## Review objective

Custody continuity checks whether the supplied transfer record consistently
accounts for each listed item from the initial custodian to the receiving
reviewer. The record's internal consistency does not authenticate its authors.

## Custody continuity procedure

Record each transfer with a sequence, item identifier, releasing custodian,
receiving custodian, UTC timestamp, purpose and the digest observed on receipt.
The releasing custodian must match the previous recorded holder of that item.
Keep distinct transfers distinct even if their timestamps are equal. Preserve
their explicit sequence rather than using a timestamp sort to invent history.

Check every item, including items with correct current bytes. A missing transfer
or a jump between unrelated custodians requires review. A later good checksum
does not fill a gap in the supplied transfer record. Do not invent a transfer
to connect the two names.

## Demonstration rule

Rule `custody-continuity` requires the final holder of both synthetic items to
be the configured receiving reviewer. One negative case keeps every file byte
unchanged but records an unexplained releasing custodian. The result is HOLD
while the Knolo retrieval receipt can still verify successfully.
