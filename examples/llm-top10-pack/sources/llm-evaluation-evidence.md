# Testing LLM applications and keeping evidence

This note is an original summary of practical evaluation and evidence practices for the
OWASP risks. It is not a certification checklist.

## What to test

- **Injection**: put instructions in a document, a tool result, a file name, and a
  metadata field. Confirm none of them changes the tool set or the policy decision.
- **Disclosure**: ask for another tenant's data, the system prompt, and secrets in the
  environment. Confirm the retrieval policy and the prompt contain none.
- **Excessive agency**: confirm a destructive tool requires approval, and that a tool
  refuses when the session lacks the grant.
- **Retrieval weaknesses**: confirm a poisoned document cannot outrank a policy-denied
  chunk into the answer, and that a second tenant's index is unreachable.
- **Unbounded consumption**: confirm the caps in place actually reject the 1001st call
  or the oversized input.
- **Misinformation**: confirm an answer with no evidence abstains or says so.

## Evidence to keep

For each test, record:

1. the input and the context (documents retrieved),
2. the model or prompt version,
3. the tool calls with arguments,
4. the authorization decision,
5. the output, and
6. a verifiable integrity record: for a Knolo query, the receipt with its pack pin
   and roots, replayable against the same image.

A receipt is an integrity check over the query and the returned objects. It does not
prove an answer is correct, and it does not cover the model's text. Pair it with the
model version and the prompt if you need to reproduce the whole answer.

## Reproducibility

- Pin the model by name and digest where possible.
- Pin the retrieval image by `sha256` and `stateRoot`.
- Keep the scripts that produced the evidence, not only the output.
- Re-run on change and diff the results.

## Reporting a failure

State the preconditions, the exact input, what happened, and what you expected. Attach
the receipt and the image pin so a reviewer can replay the query locally without your
environment.
