"""Run a real LangChain pipeline on the repository's public Glama fixture."""

import json
from pathlib import Path

from langchain_core.documents import Document
from langchain_core.runnables import RunnableLambda
from langsmith import tracing_context

from knolo_retriever import KnoloRetriever

DEMO = Path(__file__).resolve().parents[1] / "glama"


def demo_retriever(**kwargs) -> KnoloRetriever:
    pins = json.loads((DEMO / "pins.json").read_text(encoding="utf-8"))
    return KnoloRetriever(
        image_path=DEMO / "demo.v5",
        byte_sha256=pins["sha256"],
        state_root=pins["stateRoot"],
        **kwargs,
    )


def references(docs: list[Document]) -> list[dict]:
    return [{"objectId": doc.id, **doc.metadata} for doc in docs]


def main() -> None:
    with tracing_context(enabled=False):
        chain = demo_retriever() | RunnableLambda(references)
        questions = ["annual enterprise", "Knolo", "no_such_topic"]
        results = chain.batch(questions)
    expected = [["refunds.md"], ["overview.md"], []]
    if [[row["source"] for row in group] for group in results] != expected:
        raise RuntimeError("Unexpected Glama citations")
    print(json.dumps(dict(zip(questions, results)), indent=2))


if __name__ == "__main__":
    main()
