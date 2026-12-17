# V5 coordination and authorized operations

V5 durable storage remains a single committed image with detached snapshot
readers. The Node durable store now has an opt-in lease mode for hosts that
need bounded writer ownership:

```ts
import { DurableKnowledgeImageStoreV5 } from '@knolo/core/node';

const store = DurableKnowledgeImageStoreV5.open('./knowledge.v5', image, {
  lease: {
    ownerId: 'knowledge-host-1',
    ttlMs: 30_000,
    now: () => Date.now(),
  },
});
```

The lease is recorded beside the image in the existing `.lock` path. A second
writer is rejected while the lease is live. Store operations check the lease
before reading or mutating state, and `renew()` must be called before expiry.
Renewal is fenced to the private record created by the owning process, so a
stale owner cannot overwrite a successor after explicit recovery replaces the
published lease record.
The image itself is still replaced with a temp-file, fsync, and rename sequence;
the committed bytes are never updated in place.

The lease path is published as a symbolic link to a private record. Windows
refuses `symlink()` with `EPERM` unless Developer Mode is on or the process is
elevated, so by default (`publication: 'auto'`) the lease falls back to a hard
link to the same record. Both are created with one atomic, exclusive call, and
the fencing rules do not change: a successor replaces the link, and the old
owner's renewal or release then fails with `ownership was lost`. Set
`publication: 'symlink'` to forbid the fallback, or `'hardlink'` to skip the
symlink attempt. A filesystem that supports neither (FAT or exFAT, some
network shares) is rejected with a clear error.

Expiry is not permission to delete a lock automatically. A host must opt into
recovery by opening with `recoverStale: true`, or call
`recoverStaleWriterLeaseV5(path + '.lock', now)` after its stale-writer policy
has confirmed that the recorded lease has expired. Malformed records and live
leases remain errors. The lease is a local coordination primitive, not a
distributed consensus protocol or an authority credential.

## Recovering durable indexes, histories, runs, keyrings and replay state

The Node query index, query history, run journal, authority keyring and sync
replay stores also accept an optional `lease`. Existing calls keep their
exclusive PID lock and on-disk format. The shared options type is exported as
`DurableKnowledgeStoreOptionsV5` from `@knolo/core/node`.

```ts
import { DurableKnowledgeQueryHistoryStoreV5 } from '@knolo/core/node';

const history = DurableKnowledgeQueryHistoryStoreV5.open(
  './query-history.v5',
  undefined,
  { lease: { ownerId: 'query-host', ttlMs: 30_000 } }
);
// Renew before expiry, on a schedule owned by the host.
history.renewLease();
history.close();
```

The options argument is third for history, run and keyring stores, fourth for
the query index (`open(path, image, initial, options)`), and part of the existing
second argument for replay (`open(path, { maxEntries, lease })`). Each of these
five stores exposes `renewLease(ttlMs?)`, returning the renewed lease record.
Calling it on a store opened without a lease is an error. Renewal is explicit;
these stores do not start background timers.

For restart after process termination:

1. Stop or otherwise quiesce the former writer. Confirm it cannot still be
   publishing a write. Expiry alone does not establish that a process stopped.
2. Wait until the recorded `expiresAt`. Opening a live lease still fails, even
   with `recoverStale: true`.
3. Reopen with the same `lease` options and `recoverStale: true`. The new owner
   verifies the expired record and acquires its own lease before decoding the
   committed data. Existing corrupt data is rejected and its newly acquired
   lease is released.

Recovery is never automatic. An expired lease without `recoverStale: true`
fails with an explicit recovery error. PID-only locks from legacy opens cannot
be recovered as leases: stop the legacy writer and follow the host's manual
lock cleanup procedure before switching modes. Malformed locks remain errors.
Use the same trusted clock and filesystem requirements as image leases.

Store operations check ownership and expiry. Writes check again after flushing
the temporary file and immediately before renaming it over the committed file.
An expired or replaced owner cannot begin a later write or renew or remove its
successor's lease. Keyring rotation checks ownership after asynchronous
signature verification; replay-cache persistence retains the ownership guard
even when a caller keeps the cache handle after closing its store. Read-only
operations on that detached cache still inspect only its in-memory snapshot.
`has(requestId, now)` checks expiry without pruning or persisting. Its snapshot
and size can therefore include expired entries until a subsequent admission
prunes them. Admissions prune before checking capacity; a detached cache still
rejects admissions and explicit clearing.

These checks use the existing local lease contract. Checking the lease and
renaming the data are separate filesystem operations. Recovery therefore
requires host-managed quiescence; the lease does not provide an atomic storage
fencing token for arbitrary suspended processes. Clock jumps or pauses can
expire an active host. Size the TTL for the workload and stop accepting writes
when renewal fails. Always call `close()` to release handles, including after
ownership loss; it can report that loss while closing the private lease handle.

Staging failures, including expiry before publication, leave committed bytes
unchanged. A filesystem error after the rename, such as a directory flush
failure, can still mean the new file was published even though the operation
reported an error. Recovery reads and verifies the actual committed file.

## Authorized mutation boundary

`executeKnowledgeAuthorizedOperationV5` provides one host-owned authorization
and audit gate for `commit`, `merge`, `policy`, `authority`, and `sync`
operations. It validates the operation envelope, records the allow/deny event,
and invokes the supplied mutation only after approval. Policy and authority
administration handlers remain host-owned; the core does not invent a service,
credential store, or implicit Studio write route. The existing Studio service
therefore remains read-only.

Commit and merge callers should pass the pre-operation state root and, for a
planned merge or sync, the verified plan root. Diverged images must continue
through the explicit merge planner and resolution authorization. No V5 path
performs silent last-write-wins replacement.

## Production sync apply path

`executeKnowledgeSyncHostDeploymentV5` performs discovery, bounded resumable
transfer, response/image verification, expiry handling, replay protection, and
monitoring. The Node-only
`executeKnowledgeSyncHostFastForwardV5` then computes the local plan and applies
the verified image only when the host authorizes the `sync` operation. It
rejects anything that is not a direct `remote-ahead` fast-forward, leaving
divergent merge resolution to an explicit authorized operation.

Sockets, credentials, endpoint routing, checkpoint persistence, monitoring
sinks, and deployment scheduling remain outside `@knolo/core`. The reference
in-memory adapter exists for deterministic tests and local integration only.

## Recovery evidence

Phase 3 tests cover live writer exclusion, lease renewal and expiry, explicit
stale recovery, atomic temp-file crash leftovers, detached readers, denied
operation auditing, and authorized production sync application. The full V5
release gate remains the required check before the next runtime-profile phase.
