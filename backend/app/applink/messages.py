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


def stop_cmd() -> str:
    """
    `"STOP meridian to 21213"`. Action first, unlike our own commands: STOP is
    Applink's platform keyword, handled by Banglalink itself (live test, 26 Nov),
    and that is the spelling its own SMS teaches people.
    """
    return f"STOP {settings.APPLINK_KEYWORD.lower()} to {settings.APPLINK_SHORT_CODE}"


def start_cmd() -> str:
    """`"START meridian to 21213"`: Applink's platform keyword, like STOP."""
    return f"START {settings.APPLINK_KEYWORD.lower()} to {settings.APPLINK_SHORT_CODE}"


def join_cmd(code: str) -> str:
    """`"meridian join 482913"`: our own command, so keyword first."""
    return f"{settings.APPLINK_KEYWORD.lower()} join {code}"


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


def join_confirmed(*, traveller: str | None) -> str:
    return fit(
        f"Meridian: you will get an SMS if {name(traveller)} needs help. "
        f"To opt out text {stop_cmd()}."
    )


def join_failed() -> str:
    return fit("Meridian: that code is wrong or has expired. Ask for a new invite in the app.")


def contact_stopped(*, travellers: list[str | None]) -> str:
    who = name(travellers[0]) if len(travellers) == 1 else "your Meridian contacts"
    return fit(f"Meridian: you will no longer get alerts for {who}.")


def stop_failed() -> str:
    """We could not cancel the plan, so they may still be charged: say how to stop it."""
    return fit(
        f"Meridian: we could not stop your plan, so you may still be charged. Text {stop_cmd()}."
    )


def how_to_start() -> str:
    """Information only. The price, then START and A, is how someone agrees to the charge."""
    return fit(
        f"Meridian SMS costs {settings.APPLINK_PRICE}, renewed daily. "
        f"If yours is off, text {start_cmd()}, then reply A."
    )


def otp_already_registered() -> str:
    """
    Shown in the app, not sent by SMS, so there is no 160-character limit.

    Waiting won't help, so it doesn't say to try again later. It gives the cost
    and what stops meanwhile before anyone decides. "Looks like", because
    Applink doesn't document the code this is based on.
    """
    return (
        "It looks like this number already has Meridian SMS, so we can't send it a code. "
        f"To use it here, text {stop_cmd()} from that phone and wait for the confirmation, "
        f"then try again. Turning it on again may cost another {settings.APPLINK_PRICE}. "
        "Any alerts it gets as someone's contact stay off until then."
    )


def invite(*, traveller: str | None, code: str) -> str:
    """
    Not sent through Applink. The app puts this in the phone's own share sheet,
    so the traveller sends it from their own SMS or WhatsApp to the contact.
    So it has no 160-character limit, and is spelled out in steps.

    - The price comes before the steps: Applink's "reply A" prompt does not
      state one, and nobody can agree to a charge they haven't seen.
    - START and A come before the code: Applink answers a non-subscriber's text
      itself and we never see it (live tests, 26 and 30 Nov).
    """
    return (
        f"{name(traveller)} added you as an emergency contact on Meridian. "
        f"You can get an SMS if they need help (Banglalink only).\n"
        f"Cost: {settings.APPLINK_PRICE} from your balance. "
        f"Renews daily until you text {stop_cmd()}.\n"
        f"If you agree:\n"
        f"1. Text {start_cmd()}\n"
        f"2. Reply A to the SMS you get, within 60 minutes\n"
        f"3. Text {join_cmd(code)} to {settings.APPLINK_SHORT_CODE}\n"
        f"Already have Meridian SMS on this number? Only do step 3."
    )


# ---------------------------------------------------------------- general


def help_text() -> str:
    word = settings.APPLINK_KEYWORD.upper()
    return fit(
        f"Meridian, text to {settings.APPLINK_SHORT_CODE}: {word} SOS or {word} SAFE. "
        f"Contacts: {word} JOIN code. To stop: STOP {word.lower()}."
    )


def not_linked() -> str:
    return fit(
        "Meridian: this number is not set up. Open the Meridian app, "
        "SMS Safety Net. If in danger call 999."
    )
