# Byte integrity across an evidence handoff

## Review objective

Byte integrity compares received bytes with an expected digest and length.
It does not identify who acquired the bytes or establish whether the contents
are accurate. A file can be unchanged and still have an uncertain origin.

## Byte integrity procedure

Preserve the received transfer and its original manifest. Work on a copy when
performing analysis. Compare bytes without text decoding, line-ending changes,
reformatting or decompression. Treat a normalized text file as a derivative
with its own identifier, digest and transformation note.

For each listed item, calculate SHA-256 over the complete received byte string
and compare its length and digest with the pinned manifest. Record the check
result even when another item fails. A same-length change still requires a
digest comparison. Filenames and timestamps alone do not establish equality.

## Demonstration rule

Rule `byte-integrity` hashes the synthetic files actually supplied to the
checker. Its changed-file case replaces one byte without changing the length.
That case must remain on hold. It must never repair the manifest or replace
the expected pin to make the comparison pass.
