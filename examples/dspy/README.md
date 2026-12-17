# dspy

A [DSPy](https://dspy.ai/) retriever (`KnoloV5Retriever`) that mounts a pinned Knolo V5 Knowledge Image in pure Python through `knolo` (`packages/core-python`) without a vector database, Node.js runtime dependency, or model API key.

`KnoloV5Retriever` verifies both the physical SHA-256 digest of the image bytes and the superblock `state_root` pin before serving queries. Any mismatch, malformed digest, or corrupted image fails closed with `InvalidKnowledgeImageError`.

Verification checks image integrity and pin identity. It does not decide that a claim is true.

## Run the offline unit tests and smoke check

From the repository root, with `packages/core-python` installed (`python -m pip install -e packages/core-python`):

```bash
python -m unittest discover -s examples/dspy -p "test_*.py" -v
python examples/dspy/smoke.py
```

To use inside a full DSPy pipeline (`dspy.configure(rm=...)`), install `examples/dspy/requirements.txt`:

```bash
python -m pip install -r examples/dspy/requirements.txt
```

```python
import dspy
from retriever import KnoloV5Retriever

rm = KnoloV5Retriever.from_base64_fixture(
    "conformance/v5/knowledge-image-v5.fixture.base64",
    expected_sha256="sha256-b02460e4034802336b88399c0c7005fef15bb597e4c827c02b2db93d5e8fda6f",
    expected_state_root="sha256-bc419264f60822bb8c601f01eb3020671e78056f4e6403ab6db087911d25d694",
    k=4,
)
dspy.configure(rm=rm)
result = rm("hello", k=4)
print(result.passages, result.citations)
```
