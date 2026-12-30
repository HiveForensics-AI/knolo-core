"""Unit checks for the turn boundary. No model, server or speech device."""

import gc
import os
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from queue import Queue
from threading import Event
from unittest.mock import patch


def setUpModule():
    tmp = tempfile.TemporaryDirectory()
    unittest.addModuleCleanup(tmp.cleanup)
    homes = patch.dict(
        os.environ,
        {
            name: os.path.join(tmp.name, name)
            for name in (
                "HOME",
                "XDG_CONFIG_HOME",
                "XDG_CACHE_HOME",
                "XDG_DATA_HOME",
                "XDG_STATE_HOME",
            )
        },
    )
    homes.start()
    unittest.addModuleCleanup(homes.stop)


class TurnTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from knolo_pickup import PickupSkill
        from ovos_utils.fakebus import FakeBus

        cls.bus = FakeBus()
        cls.said = Queue()
        cls.bus.on("speak", cls.said.put)
        cls.skill = PickupSkill(bus=cls.bus, skill_id="knolo.pickup")

    @classmethod
    def tearDownClass(cls):
        cls.skill.shutdown()
        cls.skill.default_shutdown()
        cls.bus.ee.remove_all_listeners()
        cls.bus.close()
        del cls.skill
        gc.collect()

    def tearDown(self):
        self.skill.shutdown()
        self.assertTrue(self.said.empty())

    def message(self, who, *heard, item="press"):
        from ovos_bus_client.message import Message
        from ovos_bus_client.session import Session

        return Message(
            "turn", {"item": item, "utterances": list(heard)}, {"session": Session(who).serialize()}
        )

    def prompt(self):
        self.skill.ask(self.message("A"))
        self.assertIn("Grove or Harbor", self.said.get(timeout=1).data["utterance"])

    def setUp(self):
        from knolo_pickup import cards

        self.options = [
            cards.Choice("press", name, name, "edition", "search") for name in ("Grove", "Harbor")
        ]
        lookup = patch.object(cards, "search", return_value=self.options)
        self.search = lookup.start()
        self.addCleanup(lookup.stop)

    def test_other_speaker_can_reply_during_lookup(self):
        self.prompt()
        started, release = Event(), Event()

        def slow(item):
            started.set()
            release.wait(4)
            return self.options

        self.search.side_effect = slow
        with ThreadPoolExecutor(2) as pool:
            other = pool.submit(self.skill.ask, self.message("B"))
            try:
                self.assertTrue(started.wait(2))
                ping = pool.submit(self.skill.can_converse, self.message("A", "second"))
                self.assertTrue(ping.result(timeout=2))
                self.assertFalse(other.done())
                self.skill.handle_deactivate(self.message("B"))
            finally:
                release.set()
            other.result(timeout=2)
        # B's late result must not reopen the conversation after deactivation.
        self.assertFalse(self.skill.can_converse(self.message("B", "first")))

    def test_first_transcript_controls_routing(self):
        self.prompt()
        self.assertFalse(self.skill.can_converse(self.message("A", "what time is it", "Harbor")))
        self.assertFalse(self.skill.converse(self.message("B", "second")))
        self.assertTrue(self.skill.converse(self.message("A", "never mind")))
        self.assertEqual(self.said.get(timeout=1).data["utterance"], "Canceled.")
        self.assertFalse(self.skill.can_converse(self.message("A", "second")))

    def test_repeating_does_not_extend_the_deadline(self):
        with patch("knolo_pickup.monotonic", return_value=1) as now:
            self.prompt()
            now.return_value = 60
            self.assertTrue(self.skill.converse(self.message("A", "repeat")))
            self.assertTrue(self.said.get(timeout=1).data["expect_response"])
            now.return_value = 61
            self.assertFalse(self.skill.converse(self.message("A", "Grove")))

    def test_new_question_cancels_the_old_one_even_on_a_miss(self):
        self.prompt()
        self.search.return_value = ()
        self.skill.ask(self.message("A", item="camera"))
        self.assertNotIn("knolo", self.said.get(timeout=1).data["meta"])
        self.assertFalse(self.skill.converse(self.message("A", "second")))

    def test_host_cancellation_propagates(self):
        from ovos_workshop.decorators.killable import AbortEvent

        self.prompt()
        with patch("knolo_pickup.cards.read", side_effect=AbortEvent):
            with self.assertRaises(AbortEvent):
                self.skill.converse(self.message("A", "Harbor"))
        self.assertFalse(self.skill.can_converse(self.message("A", "Harbor")))


class CardTests(unittest.TestCase):
    def test_duplicate_label_truncated_list_and_reserved_words(self):
        from knolo_pickup import cards

        def hit(name):
            return dict(
                excerpt=f"source: branch.txt\nlocator: lines 1-3\n\nItem: press\nBranch: {name}\nDesk: room two",
                receiptId="r",
                stateRoot="s",
                objectId=name,
                imageId="files",
            )

        for names in [("Bay", "BAY"), ("Elm", "Bay", "Lake", "Grove"), ("Second",)]:
            with (
                self.subTest(names=names),
                patch.object(cards, "_call", return_value={"hits": [hit(n) for n in names]}),
            ):
                with self.assertRaises(ValueError):
                    cards.search("press")


if __name__ == "__main__":
    unittest.main()
