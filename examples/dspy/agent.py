"""Opt-in model-backed example. Configure a DSPy LM before running."""
import asyncio
import os

import dspy
from bridge import run_with_tools


async def ask(tools):
    agent = dspy.ReAct(
        "question -> answer",
        tools=list(tools.values()),
        max_iters=4,
    )
    return await agent.acall(question="Find the enterprise refund policy. Verify its image and cite the image ID.")


if __name__ == "__main__":
    model = os.environ.get("DSPY_MODEL")
    if not model:
        raise SystemExit("Set DSPY_MODEL to a configured LiteLLM model identifier first.")
    dspy.configure(lm=dspy.LM(model))
    print(asyncio.run(run_with_tools(ask)).answer)
