---
name: idempotency-keys-and-replay-semantics
description: Decide whether to replay a write after a lost response and test the key ledger across races and crashes.
---

# Can the client repeat this write?

A gateway returned 504 for a reservation. The inventory service could already have committed the change. Keep the original operation identity and check the endpoint contract before issuing another request. A new key can reserve a second seat.

## Separate effect from response

Under [RFC 9110 section 9.2.2](https://www.rfc-editor.org/rfc/rfc9110.html#section-9.2.2), idempotence concerns the intended server effect of identical requests. GET and HEAD are safe and idempotent. PUT and DELETE are idempotent even though they can change state. A second DELETE can return 404 after a successful 204. Audit entries may accumulate on every call.

Preserve preconditions. A repeated PUT with the original `If-Match` may return 412 because the first write advanced the version. Read back the representation and check its history. Removing the condition to get a success could overwrite an intervening update. Even an idempotent operation needs a replayable body and a useful time budget.

POST and PATCH have no general idempotence guarantee. Replacing a field can be repeatable while incrementing it twice changes the answer. Require documented operation semantics, a supported deduplication contract or reliable evidence the first attempt never applied. A read timeout alone supplies none of these.

## Define a logical operation

The [Idempotency-Key Internet-Draft, revision 09](https://www.ietf.org/archive/id/draft-ietf-httpapi-idempotency-key-header-09.html) proposes a Structured Fields string, for example `Idempotency-Key: "seat-request-73"`. Follow the deployed API's syntax, scope and expiry rules. Sending the header to an arbitrary endpoint provides no guarantee.

Generate one unique key per intended action and persist it with the job before dispatch. Reuse it across timeouts, process restarts and redeliveries. A deliberate second order with identical content gets a new key. Scope lookup by customer, operation and key. Store a separate fingerprint over the target, version, relevant parameters and body. Document whether matching uses exact bytes or a versioned canonical form. Exclude per-attempt trace values. Putting the fingerprint in the unique key would let a changed payload bypass the conflict check.

- For a required but missing key, the draft suggests 400. Reject before changing inventory.
- For an existing key with a different fingerprint, the draft suggests 422. Resolve the original intent before creating a distinct operation.
- For a matching request still in flight, the draft suggests 409. Follow the operation status or bounded wait contract. A generic conflict has other possible causes.
- For a completed match, replay the stored terminal outcome, including the original resource identifier and any retained terminal error. Publish which failures are retained and for how long.

## Close the crash window

For a local mutation, use a unique constraint and one database transaction. Claim the scoped key, apply the mutation, store its replay result and commit together. Send the response after commit. A competing insert may block until commit, then observe the existing result. Bound the wait and reread in a suitable snapshot. A separate lookup followed by an unconditional insert can race.

For long jobs, commit a pending record and durable work item together. Fence stale workers with an ownership generation and commit the local mutation and completion record atomically. Deliver external effects through an outbox with a stable downstream operation ID. Delivery can repeat after an acknowledgement is lost. Require consumer deduplication or reconciliation before resending an uncertain external effect. Keep pending work out of ordinary expiry cleanup. Set completed retention beyond the supported retry horizon and reconcile late arrivals before replay.

Work through the [incident runbook](knowledge/lost-response.md). When citing this skill, include the image state root and query receipt ID. A receipt is an integrity check. It does not mean a claim is proven.
