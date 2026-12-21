"""Run one Llama Stack agent turn using the registered Knolo MCP toolgroup."""

from __future__ import annotations

import os


def main() -> int:
    from llama_stack_client import LlamaStackClient

    base_url = os.environ.get("LLAMA_STACK_BASE_URL", "http://127.0.0.1:8321")
    model_id = os.environ.get("LLAMA_STACK_MODEL")
    if not model_id:
        raise SystemExit("Set LLAMA_STACK_MODEL to a model registered with Llama Stack.")

    client = LlamaStackClient(base_url=base_url, timeout=120.0)
    created = client.agents.create(
        agent_config={
            "model": model_id,
            "instructions": (
                "Answer from the Knolo evidence tools when relevant. "
                "Distinguish retrieved evidence from inference. "
                "Do not claim a receipt proves that a claim is true."
            ),
            "toolgroups": ["mcp::knolo"],
            "tool_choice": "auto",
            "input_shields": [],
            "output_shields": [],
            "max_infer_iters": 5,
        }
    )
    agent_id = created.agent_id
    session = client.agents.session.create(
        agent_id, session_name="knolo-example"
    )

    question = os.environ.get(
        "KNOLO_QUESTION", "What is the enterprise refund window?"
    )
    stream = client.agents.turn.create(
        session.session_id,
        agent_id=agent_id,
        stream=True,
        messages=[{"role": "user", "content": question}],
    )
    completed = False
    for chunk in stream:
        error = getattr(chunk, "error", None)
        if error:
            raise RuntimeError(f"Llama Stack agent turn failed: {error}")
        event = getattr(chunk, "event", None)
        payload = getattr(event, "payload", None) if event else None
        if getattr(payload, "event_type", None) == "turn_complete":
            output = payload.turn.output_message.content
            print(output)
            completed = True
    if not completed:
        raise RuntimeError("Llama Stack stream ended without turn_complete.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
