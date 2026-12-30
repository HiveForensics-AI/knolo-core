"""Exercise the installed skill through OVOS bus messages, without audio."""

import gc
import json
import os
import subprocess
import tempfile
from pathlib import Path
from queue import Queue

ROOT = Path(__file__).resolve().parents[2]
ID = "knolo.pickup"


def build(work, harbor_desk):
    notes = work / "notes"
    notes.mkdir(exist_ok=True)
    for item, branch, desk in [
        ("projector", "Grove", "the studio counter"),
        ("projector", "Harbor", harbor_desk),
        ("loom", "Elm", "the workshop"),
        ("loom", "Lake", "the main desk"),
    ]:
        (notes / f"{branch}.txt").write_text(
            f"Item: {item}\nBranch: {branch}\nDesk: {desk}\n", encoding="utf8"
        )
    config = work / "box.json"
    config.write_text(
        json.dumps(
            {
                "output": str(work / "pack"),
                "agents": ["box"],
                "scopes": {
                    name: {"roots": [str(notes)] if name == "files" else []}
                    for name in ("files", "memory", "transcripts", "skills")
                },
            }
        )
    )
    subprocess.run(
        ["node", ROOT / "packages/box/bin/knolo-box.mjs", "build", "--config", config],
        check=True,
        stdout=subprocess.DEVNULL,
    )


def check_receipt(work, speech):
    ref = speech["meta"]["knolo"]
    receipt = work / "pack" / "audit" / (ref["receiptId"] + ".json")
    record = json.loads(receipt.read_text())
    for field in ("receiptId", "stateRoot", "imageId"):
        assert ref[field] == record[field]
    assert ref["objectId"] in {row["objectId"] for row in record["returned"]}
    return ref["stateRoot"]


def exercise(work):
    from ovos_bus_client.message import Message
    from ovos_bus_client.session import Session
    from ovos_plugin_manager.skills import find_skill_plugins
    from ovos_utils.fakebus import FakeBus
    from ovos_workshop.skill_launcher import PluginSkillLoader
    from padacioso import IntentContainer

    bus = FakeBus()
    spoken, replies, pongs = Queue(), Queue(), Queue()
    parser = IntentContainer(n_workers=1)

    def register(message):
        parser.add_intent(message.data["name"], message.data["samples"])

    bus.on("padatious:register_intent", register)
    bus.on("speak", spoken.put)
    bus.on("skill.converse.response", replies.put)
    bus.on("skill.converse.pong", pongs.put)
    loader = PluginSkillLoader(bus, ID)
    if not loader.load(find_skill_plugins()[ID]):
        raise RuntimeError("OVOS could not load the installed pickup skill")

    def emit(who, event, **data):
        bus.emit(Message(event, {"lang": "en-us", **data}, {"session": Session(who).serialize()}))

    def hear(who, expected):
        speech = spoken.get(timeout=12)
        assert spoken.empty()
        assert speech.context["session"]["session_id"] == who
        assert speech.data["utterance"] == expected, speech.data
        print(f"{who}: {expected}")
        return speech.data

    def ask(who, utterance, question):
        intent = parser.calc_intent(utterance)
        assert intent["name"] == ID + ":pickup.intent"
        emit(who, intent["name"], utterance=utterance, **intent["entities"])
        assert hear(who, question)["expect_response"]

    def reply(who, *utterances, accepted=True):
        emit(who, ID + ".converse.ping", utterances=list(utterances))
        assert pongs.get(timeout=5).data["can_handle"] is accepted
        if accepted:
            emit(who, ID + ".converse.request", utterances=list(utterances))
            response = replies.get(timeout=12)
            assert response.data["result"], response.data
        else:
            assert spoken.empty()

    try:
        request = "where can i collect my projector"
        prompt = "Which branch, Grove or Harbor?"
        ask("A", request, prompt)
        ask("B", "where do i pick up a loom", "Which branch, Elm or Lake?")
        reply("A", "turn on the radio", accepted=False)
        reply("A", "Grove", "Harbor")
        assert hear("A", prompt)["expect_response"]
        reply("B", "first")
        check_receipt(work, hear("B", "For the loom at Elm, go to the workshop."))
        reply("A", "the second one", "Harbor")
        old = check_receipt(work, hear("A", "For the projector at Harbor, go to the gallery."))
        reply("A", "Harbor", accepted=False)

        ask("A", request, prompt)
        build(work, "the lobby")
        reply("A", "Harbor")
        declined = hear(
            "A", "I couldn't confirm that pickup point. Ask again for the current list."
        )
        assert "knolo" not in declined["meta"]
        ask("A", request, prompt)
        reply("A", "Harbor")
        new = check_receipt(work, hear("A", "For the projector at Harbor, go to the lobby."))
        assert new != old
    finally:
        loader.unload()
        bus.ee.remove_all_listeners()
        bus.close()
        del loader
        gc.collect()


def main():
    if not __debug__:
        raise RuntimeError("Run without -O so the smoke checks can run")
    with tempfile.TemporaryDirectory() as scratch:
        work = Path(scratch)
        for var in ("HOME", "XDG_CONFIG_HOME", "XDG_DATA_HOME", "XDG_CACHE_HOME", "XDG_STATE_HOME"):
            os.environ[var] = str(work / var)
        os.environ["PATH"] = str(ROOT / "node_modules/.bin") + os.pathsep + os.environ["PATH"]
        os.environ["KNOLO_MCP_CONFIG"] = str(work / "pack/knolo-mcp.json")
        build(work, "the gallery")
        exercise(work)
        print("Two sessions, three receipt matches and one rejected stale choice.")


if __name__ == "__main__":
    main()
