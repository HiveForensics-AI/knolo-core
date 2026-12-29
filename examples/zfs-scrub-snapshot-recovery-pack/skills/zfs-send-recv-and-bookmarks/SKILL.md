# Safe `zfs send` / `zfs recv`, Resumable Streams, and Bookmarks

ZFS replication transfers atomic, checksummed block streams between pools without scanning filesystems like `rsync`.

## Production replication best practices

- Use incremental streams (`zfs send -i @snap1 @snap2` or `-I` to include intermediate snapshots) paired with `zfs recv -s` (resumable receive): if a multi-terabyte WAN replication drops at 92%, read `zfs get -H -o value receive_resume_token <target>` and resume cleanly with `zfs send -t <token>`!
- Use ZFS **bookmarks** (`zfs bookmark pool/ds@snap1 pool/ds#snap1`) on the source pool when disk space is tight: a bookmark consumes virtually zero bytes while letting you destroy `@snap1` on the source and still send future incrementals (`zfs send -i pool/ds#snap1 pool/ds@snap2`)!
- For native ZFS-encrypted datasets replicating to an untrusted backup host, pass `zfs send -w` (raw send) so ciphertext, IVs, and MACs stream verbatim without ever loading encryption keys onto the backup server.
- NEVER pass `zfs recv -F` casually in automated scripts unless you intentionally want the receiver to roll back and destroy newer target snapshots/writes that diverged from the sender.
