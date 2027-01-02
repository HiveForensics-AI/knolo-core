---
name: retryable-status-codes-and-retry-after
description: Classify HTTP failures, parse Retry-After in either wire format and stop when the server delay exceeds the caller budget.
---

# Decide whether a response warrants another attempt

A reservation POST returned 504. Classification tells you the gateway waited too long. Whether another attempt can create a duplicate depends on the operation contract. First require safe replay, a repeatable request body and a caller still waiting. Check the retry budget and dependency health before dispatch.

## Identify who produced the response

- **429 Too Many Requests** indicates rate limiting. Determine whether the limit is per account, route or shared pool. Slow the affected producers together. A single worker sleeping while its siblings keep sending can prolong the limit. [RFC 6585 section 4](https://www.rfc-editor.org/rfc/rfc6585.html#section-4) permits Retry-After and prohibits storing a 429 response in a cache.
- **502 Bad Gateway** means an intermediary received an invalid upstream response. **504 Gateway Timeout** means a needed upstream response was late. Both can follow a committed write. Compare gateway and origin attempt IDs. Repeated identical failures after a deployment warrant investigation of routing or protocol changes.
- **503 Service Unavailable** can indicate overload or planned downtime. Respect the recovery hint and consider shedding work immediately. A burst of retries during saturation can extend the outage.
- **408 Request Timeout** means the responding server timed out receiving a complete request. Distinguish it from a client timing out while reading a response. Check which hop issued it and whether bytes may have been forwarded. Retry a replayable request on a fresh connection if the old one is unusable.
- **400, 401, 403, 404, 409 and 422** normally stop an unchanged retry. Correct malformed input, resolve access or target issues, or reconcile conflicting state. A documented pending duplicate may allow status polling after 409. A 422 fingerprint mismatch needs investigation. Treat eventual visibility after creation as a separate, bounded read policy.

[RFC 9110](https://www.rfc-editor.org/rfc/rfc9110.html#section-9.2.2) cautions against automatically retrying a failed automatic retry. Use a conservative generic default and justify any additional attempts through an explicit application contract.

## Turn Retry-After into a schedule

Read one field value after trimming surrounding HTTP whitespace. Do not split on commas inside dates. [Section 10.2.3](https://www.rfc-editor.org/rfc/rfc9110.html#section-10.2.3) permits non-negative integer delay-seconds or an HTTP-date. On a redirect it describes a minimum delay before following the redirect. Handle that separately from failure recovery.

1. Accept only ASCII digits for seconds. Compare against a finite limit before conversion to milliseconds. Reject fractions, signs and partial parses. Treat a huge valid integer as beyond budget even when conversion would overflow.
2. Otherwise use an HTTP-date parser supporting the three [HTTP date formats](https://www.rfc-editor.org/rfc/rfc9110.html#section-5.6.7). Subtract the local wall clock at receipt and clamp past dates to zero. Check clock skew when valid dates look implausible. Convert the interval to a local monotonic wake time.
3. For a missing or malformed hint use the endpoint's bounded jitter policy if eligible. For a valid hint treat it as a floor. Add a small random spread to avoid a synchronized wakeup. Cap local waiting and defer or stop if the floor exceeds that cap. Truncating an hour to a five-second sleep and sending early defeats the hint.
4. Reserve time for another useful attempt and cleanup. Recheck after waking. Return the original failure and reason for stopping if budget runs out.

## Check intermediary behavior

A 404 can be heuristically cacheable. Inspect Age, freshness controls and origin traces before increasing polling frequency. Under [RFC 9111 section 4.4](https://www.rfc-editor.org/rfc/rfc9111.html#section-4.4), a cache seeing a non-error response to an unsafe request must invalidate the target URI. A POST to a collection does not guarantee that every cache discards a previous miss for a different item URI.

Work through the [incident runbook](knowledge/parse-delay.md). When citing this skill, include the image state root and query receipt ID. A receipt is an integrity check. It does not mean a claim is proven.
