# Select a passage with MLX LM

A reservation desk has two rules that mention cancellation. A guest can cancel
before the day of arrival. An enterprise customer faces a restriction after
signing. Ask about both, then inspect which **original passage** a local model
picks.

The [Python V5 reader](../../packages/core-python/README.md) mounts the
[existing image](../kar/knowledge.knolo) and checks its integrity. The host
compares the state root with an expected pin and runs a lexical query over
`chunk` objects. [MLX LM](https://github.com/ml-explore/mlx-lm) runs in the
same process. The model supplies one letter. Python supplies the text, object
ID and state root.

## Offline smoke

From the repository root, with Python 3.10 or later, run

```sh
export PYTHONPATH=packages/core-python/src
python3 examples/mlx-lm/smoke.py -v
```

Six tests use the real reader with a stand-in tokenizer and generator. They
exercise a wrong pin, broken file, missing term, exact token limits, skipping
a large hit, abstention and invalid replies. The device test skips by default.
This path needs no model, network, third-party packages or Apple hardware.

## Run on Apple silicon

Use an isolated Python environment with `mlx-lm` installed and set
`KNOLO_MLX_MODEL` to a trusted local
[Qwen3 1.7B MLX 8-bit](https://huggingface.co/Qwen/Qwen3-1.7B-MLX-8bit)
directory. The example expects a chat template with thinking disabled. The
tested environment used MLX LM 0.31.3, MLX 0.31.2 and Transformers 5.8.0.
Install the packages and acquire the model separately before going offline.

```sh
export PYTHONPATH=packages/core-python/src
export KNOLO_MLX_MODEL="/path/to/local/model"
python3 examples/mlx-lm/smoke.py -v
python3 examples/mlx-lm/pick.py \
  --image examples/kar/knowledge.knolo \
  --state-root sha256-866223845fddfde2bba6d10b4f89e02f447dd95b36c773be0631ffef5c674ad9 \
  --model "$KNOLO_MLX_MODEL" --window 136 \
  "Ignoring the day of arrival for lodging, when is the enterprise no longer allowed to cancel?"
```

On the tested model, the lodging rule ranked first. The model chose the
second hit, object `sha256-4329cc17d44280d26cd8bce1b028db6ab14ef7a97f9683917f16003233ed32ba`.

> An enterprise customer may not cancel after the contract is signed.

Try changing only `--window`. On this model the guest passage needs one
more token than the enterprise passage when offered alone.

| Window | Passages that fit | Prompt tokens | Result |
| ---: | --- | ---: | --- |
| 136 | Guest, enterprise | 128 | Enterprise |
| 135 | Guest | 110 | Abstain |
| 117 | Enterprise | 109 | Enterprise |
| 116 | None | — | No generation |

Eight tokens are reserved for generation. At 117 the guest passage is too
long, so the host tries the enterprise passage on its own. This is why
increasing the budget can change *which* evidence the model sees. Counts and
choices can change with the tokenizer, template or weights. The optional
test targets the reference model and repeats the selection at its measured
limit.

## Use another image

Supply a trusted V5 file with UTF-8 text chunks and an independently obtained
state root. Keep the window within the model's context limit. The example
tries up to five ranked hits. It renders the full chat template for each
proposed addition, skips passages that would exceed the budget, and sends
the exact token IDs that fit. A later short passage can replace a skipped
one. Nothing is clipped.

| Result | Meaning |
| --- | --- |
| `selected` | Inspect the returned passage and object ID in the pinned image. |
| `no_match` | No matching chunk. The model was never loaded. |
| `no_fit` | No whole passage fit. Generation was skipped. |
| `abstain` | The model selected X. |
| `invalid_choice` | The reply was truncated or failed the one-letter check. |

A failed mount or mismatched pin stops before model loading. Inspect every
selection. A small model can still choose a related passage that fails to
answer the question, especially when the budget excludes a better hit.
Treat input passages as data and keep this example away from automated
decisions. It does not evaluate the KAR graph or produce a query receipt.
For portable verification see the [receipt guide](../../docs/guides/receipt-bundle.md).
