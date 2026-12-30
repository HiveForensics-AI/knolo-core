"""An OpenVoiceOS skill for a lending desk with multiple branches."""

from collections import OrderedDict
from dataclasses import dataclass
from threading import RLock
from time import monotonic

from ovos_bus_client.session import SessionManager
from ovos_utils import classproperty
from ovos_utils.process_utils import RuntimeRequirements
from ovos_workshop.decorators import intent_handler
from ovos_workshop.decorators.killable import AbortEvent
from ovos_workshop.skills.converse import ConversationalSkill

from . import cards


def _interpret(options, transcripts):
    """Only claim the leading transcript. Use alternatives to detect ambiguity."""
    choices = {
        "cancel": "cancel",
        "never mind": "cancel",
        "say that again": "repeat",
        "repeat": "repeat",
    }
    for rank, card in zip(("first", "second", "third"), options):
        for label in (
            card.branch.casefold(),
            rank,
            f"{rank} one",
            f"the {rank}",
            f"the {rank} one",
        ):
            choices[label] = card

    heard = [" ".join(s.casefold().rstrip(".?!").split()) for s in transcripts]
    if not heard or heard[0] not in choices:
        return None
    primary = choices[heard[0]]
    if any(choices.get(text, primary) != primary for text in heard[1:]):
        return "repeat"
    return primary


def _question(options):
    *names, last = [c.branch for c in options]
    return f"Which branch, {', '.join(names)} or {last}?"


@dataclass
class Turn:
    options: tuple[cards.Choice, ...] = ()
    until: float = 0


class PickupSkill(ConversationalSkill):
    @classproperty
    def runtime_requirements(cls):
        return RuntimeRequirements(
            internet_before_load=False,
            network_before_load=False,
            requires_internet=False,
            requires_network=False,
            no_internet_fallback=True,
            no_network_fallback=True,
        )

    def __init__(self, *args, **kwargs):
        self._pending = OrderedDict()
        self._lock = RLock()
        super().__init__(*args, **kwargs)

    def _start(self, key):
        # Replace any question still loading for this session.
        self._pending.pop(key, None)
        if len(self._pending) >= 32:
            self._pending.popitem(last=False)
        turn = Turn()
        self._pending[key] = turn
        return turn

    def _finish(self, key, turn, words, source=None):
        with self._lock:
            if self._pending.get(key) is not turn:
                return
            del self._pending[key]
            self.speak(words, meta={"knolo": source} if source else {})

    def _answer(self, key, turn, card):
        try:
            desk, source = cards.read(card)
        except AbortEvent:
            raise
        except Exception:
            self._finish(
                key, turn, "I couldn't confirm that pickup point. Ask again for the current list."
            )
            return
        self._finish(key, turn, f"For the {card.item} at {card.branch}, go to {desk}.", source)

    @intent_handler("pickup.intent")
    def ask(self, message):
        key = SessionManager.get(message).session_id
        item = " ".join((message.data.get("item") or "").casefold().split())
        with self._lock:
            turn = self._start(key)

        # OVOS polls active skills for half a second. Never lock out a second
        # speaker while a process starts or a file is read.
        try:
            options = cards.search(item)
        except AbortEvent:
            raise
        except Exception:
            self._finish(key, turn, "Check with the desk. I couldn't get the pickup list.")
            return
        if not options:
            self._finish(key, turn, "I found no pickup card for that item.")
        elif len(options) == 1:
            self._answer(key, turn, options[0])
        else:
            with self._lock:
                if self._pending.get(key) is not turn:
                    return
                turn.options = options
                turn.until = monotonic() + 60
                self.activate(duration_minutes=1)
                self.speak(_question(options), expect_response=True)

    def _choice(self, key, message):
        turn = self._pending.get(key)
        if not turn or not turn.options:
            return None
        if monotonic() >= turn.until:
            del self._pending[key]
            return None
        return _interpret(turn.options, message.data.get("utterances", []))

    def can_converse(self, message):
        key = SessionManager.get(message).session_id
        with self._lock:
            return self._choice(key, message) is not None

    def converse(self, message):
        key = SessionManager.get(message).session_id
        with self._lock:
            choice = self._choice(key, message)
            if choice is None:
                return False
            if choice == "repeat":
                self.speak(_question(self._pending[key].options), expect_response=True)
                return True
            if choice == "cancel":
                del self._pending[key]
                self.speak("Canceled.")
                return True
            turn = self._start(key)
        self._answer(key, turn, choice)
        return True

    def handle_deactivate(self, message):
        with self._lock:
            self._pending.pop(SessionManager.get(message).session_id, None)

    def shutdown(self):
        with self._lock:
            self._pending.clear()
