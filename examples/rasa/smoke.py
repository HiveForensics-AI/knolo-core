"""Exercise the real Rasa action against a local Knolo MCP fixture."""
import asyncio
import json

from rasa_sdk.executor import ActionExecutor

from actions import ActionKnoloSearch


async def main():
    executor = ActionExecutor()
    executor.register_action(ActionKnoloSearch())
    result = await executor.run({
        "next_action": "action_knolo_search",
        "tracker": {
            "sender_id": "smoke", "slots": {},
            "latest_message": {"text": "enterprise refunds"},
            "events": [], "paused": False, "followup_action": None,
            "active_loop": {}, "latest_action_name": None,
        },
        "domain": {},
    })
    text = result.responses[0]["text"]
    if "Annual enterprise refunds" not in text or "Query receipt: qr_" not in text:
        raise SystemExit(f"Unexpected action response: {text}")
    print(json.dumps({"action": "action_knolo_search", "response": text,
                      "modelCalled": False}))


if __name__ == "__main__":
    asyncio.run(main())
