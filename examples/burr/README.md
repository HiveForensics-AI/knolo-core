# Resume a support lookup with Apache Burr

A support worker finds a policy excerpt, then exits. Another worker prepares
the reply later. Can it still quote the same evidence? This example saves
a reference in [Apache Burr](https://github.com/apache/burr) and checks it
against a pinned V5 image when the job resumes.

## Run the smoke test

From the repository root with npm dependencies installed and a clean Python
3.10+ environment, run the following commands.

```sh
npm run build --workspace @knolo/core
python -m pip install ./packages/core-python -r examples/burr/requirements.txt
python examples/burr/smoke.py
```

The smoke test builds the existing [support fixture](../google_adk_python/prepare-fixture.mjs)
in a temporary directory. Only this setup step uses Node. The two actions use
[Knolo for Python](../../packages/core-python/README.md) and SQLite locally,
without a model, network connection or credentials.

The first worker runs in a separate process. After it exits, the second
worker should recover the 30-day annual refund excerpt. The seven tests also
check the saved state, a changed query that finds the same object, missing
and truncated images, incorrect pins, ambiguous and empty results, and
interleaved tickets.

## Use the actions in a worker

Import [evidence.py](evidence.py) from this example directory. Supply a trusted
path and pins to each worker separately. The test uses the following pins for
the synthetic support image.

```python
from pathlib import Path

from evidence import Lookup, advance

request = Lookup(
    Path("support.v5"),
    "37fca55c331c6aeaf7b5036a07f1a3571b7c85d1a0bf5abc1cd09915b669b1e8",
    "sha256-b3b2aecdb4d6ac2fe9287d4a6a0ce2f36545cab0f588386f9bbdc284074c1cec",
    "enterprise refunds",
)
jobs = Path("jobs.sqlite")
first = advance(jobs, "ticket-42", "locate", request)

# After a restart, pass the same job ID and reconstruct the request.
if first["status"] == "queued":
    reply = advance(jobs, "ticket-42", "quote", request)
    if reply["status"] == "matched":
        print(reply["text"], reply["objectId"], reply["stateRoot"])
```

- `locate` accepts words separated by single spaces. It requests up to two
  chunks so it can distinguish a unique match from an ambiguous one. Only a
  unique match can advance. The checkpoint records the file digest, state
  root, EQL plan and result roots, and object ID alongside workflow metadata.
- `quote` reads the file once, verifies both pins and repeats the lookup. A
  difference returns `stale` without text. A match puts the excerpt in the
  step result only. No tracker is enabled. Keep the database private because
  digests can reveal predictable inputs.
- Use one writer per job. A missing or completed step raises `ValueError`.
  Start a fresh job ID to retry a stale or unsuccessful lookup.

Use this pattern for trusted, pre-authorized local content and a trusted
checkpoint store. The Python reader leaves access control to the host.
The comparison checks reproducibility. It provides neither a signed receipt
nor a guarantee that a policy is correct or current.
