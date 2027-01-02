# Recover a reservation after a 504

Use a test store with two available seats and an endpoint that accepts a quantity. Capture the key, fingerprint version, operation state, row counts and returned resource ID for each step. Start each independent fault case from the same snapshot.

## Force a race at the commit barrier

1. Pause the first request for one seat after the inventory update but before transaction commit. Start a second worker with the same key and payload. Require either a bounded wait or a documented pending result. A second successful mutation is a failure.
2. Release the first worker, commit, then drop the response before the gateway receives it. Let the gateway surface 504. Restart the client from the persisted job and resend with the same key.
3. Check for one reservation, one remaining seat and the same resource ID on replay. With an outbox, retry delivery after losing an acknowledgement and count effects at the consumer separately.
4. Change the quantity to two under the original key. For the draft-style API expect 422 and no new row. Also try the same quantity under a deliberately distinct key in a fresh two-seat fixture to check that separate user actions are possible.

## Move the fault earlier and later

Crash before commit. After rollback, verify both the claim and mutation disappeared in the single-transaction design. One subsequent attempt should commit once. For a pending job, restart the worker, advance its generation and verify a delayed completion from the old generation cannot write.

Advance the fixture clock past retention. Route a delayed job through reconciliation using a durable business reference. If the old result cannot be determined, surface an unknown outcome and stop automatic creation. A missing ledger entry after expiry cannot establish that the original request failed.
