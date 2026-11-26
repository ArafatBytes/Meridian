"""
What an incoming text means.

Everyone texts the shared short code 21213, and Applink routes a message to us
because it starts with our keyword. So every message we receive looks like
`meridian <command> [argument]`, typed by a person on a phone keypad -- with any
capitalisation, extra spaces, maybe a full stop at the end.

Pure: a string in, a `Command` out. No database, no network, so the whole
grammar is testable in isolation.
"""
from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Literal

from app.core.config import settings

Kind = Literal["sos", "safe", "join", "stop", "start", "help"]

#: Words people actually type for each command. Bangla transliterations are
#: included where they are what someone would reach for under stress.
_WORDS: dict[str, Kind] = {
    "sos": "sos",
    "help": "help",
    "info": "help",
    "safe": "safe",
    "ok": "safe",
    "okay": "safe",
    "arrived": "safe",
    "reached": "safe",
    "join": "join",
    "yes": "join",
    "stop": "stop",
    "unsub": "stop",
    "cancel": "stop",
    "start": "start",
    "reg": "start",
}


@dataclass(frozen=True)
class Command:
    kind: Kind
    #: The join code, for `join`. Empty otherwise.
    argument: str = ""


def parse(message: str, keyword: str | None = None) -> Command:
    """
    `"MERIDIAN SOS"` -> `Command("sos")`.
    `"meridian join 482913"` -> `Command("join", "482913")`.
    Anything unrecognised -> `Command("help")`, so the sender gets the list.

    A bare six-digit code is read as a join -- someone told "text MERIDIAN JOIN
    482913" will sometimes send just the number.
    """
    keyword = (keyword or settings.APPLINK_KEYWORD).lower()
    words = re.findall(r"[a-z0-9]+", (message or "").lower())
    if words and words[0] == keyword:
        words = words[1:]
    if not words:
        return Command("help")

    first = words[0]
    if re.fullmatch(r"\d{6}", first):
        return Command("join", first)

    kind = _WORDS.get(first)
    if kind is None:
        return Command("help")
    if kind == "join":
        code = next((w for w in words[1:] if re.fullmatch(r"\d{6}", w)), "")
        return Command("join", code)
    return Command(kind)
