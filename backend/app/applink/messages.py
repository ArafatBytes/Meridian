"""
Every SMS Meridian sends, worded in one place.

Constraints that shape the wording:

- **Short.** Applink appends an advertisement to every message (forced on for
  our app), so a message that fills 160 characters gets split. Everything here
  aims to stay well under that; `fit()` is the backstop.
- **Plain ASCII.** Text encoding `"0"`. A Bangla-script name is replaced by a
  neutral phrase rather than sent as characters a basic phone may not render.
- **They/them.** A traveller's gender is not known, so no message guesses one.
- **No location in calm messages.** Only the SOS and the missed-arrival alert
  carry a position, matching `journeys/guardian.py`'s rule for email.

Pure: values in, strings out.
"""
from __future__ import annotations

from datetime import datetime
from zoneinfo import ZoneInfo

from app.applink.client import ALERTS, MAIN, contacts_app, keyword
from app.core.config import settings

DHAKA = ZoneInfo("Asia/Dhaka")
LIMIT = 160


def fit(text: str, limit: int = LIMIT) -> str:
    text = " ".join(text.split())
    return text if len(text) <= limit else text[: limit - 3].rstrip() + "..."


def _ascii(value: str | None, fallback: str, *, limit: int = 24) -> str:
    value = " ".join((value or "").split())
    if not value or not value.isascii():
        return fallback
    return value if len(value) <= limit else value[: limit - 1].rstrip() + "."


def name(value: str | None) -> str:
    return _ascii(value, "Your Meridian contact")


def place(value: str | None) -> str:
    return _ascii(value, "their destination", limit=28)


def clock(at: datetime | None) -> str:
    if at is None:
        return "earlier"
    return at.astimezone(DHAKA).strftime("%I:%M %p").lstrip("0")


def maps(lat: float | None, lon: float | None) -> str | None:
    if lat is None or lon is None:
        return None
    return f"maps.google.com/?q={lat:.5f},{lon:.5f}"


def _to() -> str:
    return f"{settings.APPLINK_KEYWORD.upper()} {{}} to {settings.APPLINK_SHORT_CODE}"


def cmd(word: str) -> str:
    """`cmd("SAFE")` -> `"MERIDIAN SAFE to 21213"`."""
    return _to().format(word)


def stop_cmd(app: str = MAIN) -> str:
    """
    `"STOP meridian to 21213"`. Action first, unlike our own commands: STOP is
    Applink's platform keyword, handled by Banglalink itself (live test, 26 Nov),
    and that is the spelling its own SMS teaches people.
    """
    return f"STOP {keyword(app)} to {settings.APPLINK_SHORT_CODE}"


def start_cmd(app: str = ALERTS) -> str:
    """`"START mguard to 21213"`: Applink's platform keyword, like STOP."""
    return f"START {keyword(app)} to {settings.APPLINK_SHORT_CODE}"


def join_cmd(code: str, app: str) -> str:
    """`"mguard join 482913"`: our own command, so keyword first."""
    return f"{keyword(app)} join {code}"


# --------------------------------------------------------------------- SOS


def sos_alert(
    *, traveller: str | None, lat: float | None, lon: float | None, at: datetime | None
) -> str:
    link = maps(lat, lon)
    where = (
        f"Last location {clock(at)}: {link}"
        if link
        else "Location unknown. Call them now"
    )
    return fit(f"SOS from {name(traveller)} via Meridian. {where}. If in danger call 999.")


def sos_receipt(*, contacts_texted: int, thana: str | None) -> str:
    who = f"{contacts_texted} contact{'s' if contacts_texted != 1 else ''} by SMS"
    if thana:
        who += f", {_ascii(thana, 'the thana', limit=30)} by email"
    if contacts_texted == 0 and not thana:
        return fit(
            "Meridian: SOS received but no contact has SMS alerts on. Call 999 now."
        )
    return fit(f"Meridian: SOS sent to {who}. If in danger call 999.")


# ------------------------------------------------------------------ journey


def check_in(*, destination: str | None) -> str:
    return fit(
        f"Meridian: did you reach {place(destination)}? "
        f"Reply {cmd('SAFE')}. No reply and we alert your guardian."
    )


def guardian_alert(
    *,
    traveller: str | None,
    destination: str | None,
    started_at: datetime | None,
    lat: float | None,
    lon: float | None,
    seen_at: datetime | None,
) -> str:
    link = maps(lat, lon)
    seen = f" Last seen {clock(seen_at)}: {link}" if link else ""
    return fit(
        f"Meridian: {name(traveller)} left {clock(started_at)} for {place(destination)} "
        f"and has not arrived or replied.{seen} Please check on them."
    )


def all_clear(*, traveller: str | None) -> str:
    return fit(f"Meridian: {name(traveller)} replied SAFE. No action needed.")


def nothing_to_answer() -> str:
    return fit("Meridian: no journey is waiting for an answer. Stay safe.")


# -------------------------------------------------------------- contacts


def join_confirmed(*, traveller: str | None, app: str = MAIN) -> str:
    return fit(
        f"Meridian: you will get an SMS if {name(traveller)} needs help. "
        f"To opt out text {stop_cmd(app)}."
    )


def join_failed() -> str:
    return fit("Meridian: that code is wrong or has expired. Ask for a new invite in the app.")


def contact_stopped(*, travellers: list[str | None]) -> str:
    who = name(travellers[0]) if len(travellers) == 1 else "your Meridian contacts"
    return fit(f"Meridian: you will no longer get alerts for {who}.")


def contact_help() -> str:
    """Any MeriAlert text we don't act on. Contacts only receive; they can't raise an SOS."""
    return fit(
        f"Meridian Alerts: you get a free SMS if someone you protect needs help. "
        f"To link: {join_cmd('CODE', ALERTS)}. To stop: {stop_cmd(ALERTS)}."
    )


def invite(*, traveller: str | None, code: str, app: str | None = None) -> str:
    """
    Not sent through Applink. The app puts this in the phone's own share sheet,
    so the traveller sends it from their own SMS or WhatsApp to the contact.

    Through MeriAlert it is two texts: START subscribes them (free, Applink's
    own keyword), then the join code links them to this traveller. START has to
    come first -- Applink answers a non-subscriber's text itself and we never
    see it.
    """
    app = app or contacts_app()
    if app == ALERTS:
        return (
            f"{name(traveller)} added you as an emergency contact on Meridian. "
            f"To get a free SMS if they need help, text {start_cmd(ALERTS)}, "
            f"then text {join_cmd(code, ALERTS)} to {settings.APPLINK_SHORT_CODE}. "
            f"Banglalink only."
        )
    return (
        f"{name(traveller)} added you as an emergency contact on Meridian. "
        f"To get an SMS if they need help, text {settings.APPLINK_KEYWORD.upper()} JOIN {code} "
        f"to {settings.APPLINK_SHORT_CODE} (Banglalink only)."
    )


# ---------------------------------------------------------------- general


def help_text() -> str:
    contacts = (
        f"Contacts: START {keyword(ALERTS)}."
        if contacts_app() == ALERTS
        else f"Contacts: {settings.APPLINK_KEYWORD.upper()} JOIN code."
    )
    return fit(
        f"Meridian, text to {settings.APPLINK_SHORT_CODE}: "
        f"{settings.APPLINK_KEYWORD.upper()} SOS or {settings.APPLINK_KEYWORD.upper()} SAFE. "
        f"{contacts} To stop: STOP {settings.APPLINK_KEYWORD.lower()}."
    )


def not_linked() -> str:
    return fit(
        "Meridian: this number is not set up. Open the Meridian app, "
        "SMS Safety Net. If in danger call 999."
    )
