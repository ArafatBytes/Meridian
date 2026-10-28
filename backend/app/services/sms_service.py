"""
The SMS half of an SOS alert, sent automatically.

## Why this exists next to `email_service`

An SOS already emails every emergency contact. Email was the wrong *only*
channel for the thing it is being asked to do: it arrives when the recipient
next opens an inbox, it needs their data connection, and on the handsets a lot
of this app's users carry it is a notification somebody checks in the evening.
A text message rings, on a locked phone, with no data connection at the
receiving end at all.

So both go out, together, on every alert. Neither waits for the other -- see
`sos_service.trigger_sos_alert`, which runs them concurrently, because the email
can legitimately take minutes when a video is attached and a text that arrives
after the email has lost its only advantage.

## Why sms.net.bd (Alpha Net) and not Twilio

The repo has carried empty `TWILIO_*` and `CLOUDWAVEBD_*` settings since before
this file existed, referenced by nothing. Twilio is the obvious reach, and for
Bangladeshi recipients it is the wrong one, for three reasons that are each on
their own disqualifying:

1. **Bangladesh requires Sender ID registration.** Since 8 September 2025,
   GrameenPhone, Robi/Axiata and Teletalk *block* messages carrying an
   unregistered Sender ID. Between them that is most of the country's
   subscribers, so the default outcome for an emergency text is: dropped
   silently by the operator.
2. **An alphanumeric Sender ID needs a paid account**, so a free tier cannot
   register one even in principle.
3. **A trial account can only text numbers it has verified** (about five), and
   it prepends *"Sent from a Twilio Trial account"* to the body. An emergency
   contact is somebody the *user* nominated; we cannot ask a provider to verify
   them first, and the first words of the alert cannot be a billing notice.

A Bangladeshi gateway has none of those problems: it reaches any 01X number, it
needs no Sender ID for non-masking traffic, and it bills in paisa. Of the local
gateways, sms.net.bd is the one with a public API reference, documented error
codes and a delivery-report endpoint -- which matters here more than price,
because this code has to be able to tell the user the truth about what happened.
Free credits on signup cover a demo; after that it is ~BDT 0.31-0.40 per
non-masking segment with no monthly fee.

**Nothing in this file is specific to that provider except `_send_one` and
`_ERRORS`.** The number normalising, the message and the result shape would all
survive a swap.

## One request per recipient, deliberately

The API accepts a comma-separated `to`, but only for *campaign* SMS, which also
requires an approved `content_id`. An SOS is not a campaign and has no approved
content, so a comma-joined list would be rejected -- as error 400 or 420, after
the alert had already been reported as sent. One request per number, fired
concurrently, is both correct and roughly as fast.

## What "sent" is allowed to mean

`error: 0` from the gateway means *accepted for delivery*, not *delivered to the
handset*. Delivery status arrives later, from `/report/request/{id}`, and this
code deliberately does not wait for it: an SOS cannot block on a polling loop.
So `SmsResult.sent` counts messages the gateway took responsibility for, and
every string the UI renders from it is worded to that -- the same distinction
`smsFallback.ts` makes between a composer opening and a message being sent.
"""
import asyncio
import logging
from dataclasses import dataclass
from datetime import UTC, datetime

import httpx

from app.core.config import settings
from app.scoring.decay import DHAKA_TZ

logger = logging.getLogger(__name__)

#: Bangladesh's national emergency number. Same constant, same reason, as
#: `email_service.EMERGENCY_NUMBER` -- duplicated rather than imported because
#: importing it would make the SMS transport depend on the email transport.
EMERGENCY_NUMBER = "999"

#: How many contacts one alert may text. A cap exists because each message costs
#: money and because a contact list is user-supplied: without one, a list of 200
#: numbers is 200 paid messages per button press.
MAX_SMS_RECIPIENTS = 5

#: Longest display name the message will carry. Everything after the name --
#: coordinates, map link, instruction -- is the part a stranger acts on, so the
#: name is what gets shortened when something has to be. Never the link.
MAX_NAME_CHARS = 24


# -----------------------------------------------------------------------------
# Numbers
# -----------------------------------------------------------------------------

#: The digit that follows the leading 1 in a Bangladeshi mobile number. The
#: operator allocations in use are 13 and 17 (GrameenPhone), 14 and 19
#: (Banglalink), 15 (Teletalk), 16 and 18 (Airtel/Robi).
_OPERATOR_DIGITS = frozenset("3456789")

_STRIP = str.maketrans("", "", " -()./ ")


def normalise_bd_number(raw: str | None) -> str | None:
    """
    `01712-345678` -> `8801712345678`, or None if it is not a Bangladeshi mobile.

    The API takes a number "starting with 880 or a standard 01X", and this
    returns the `880` form so that every request this file makes looks the same
    in the provider's logs regardless of how the contact was typed in.

    **Strict, and returns None rather than repairing.** An emergency contact's
    phone number is free text typed by a frightened person at some earlier date;
    the repo has no validation on the column. The tempting behaviour is to pad or
    truncate something near-miss into eleven digits, and the cost of guessing
    wrong is an emergency text sent to a stranger who happens to own the number
    we invented. Refusing is visible -- the caller reports it, the UI shows
    "1 contact has no usable number" -- and a wrong recipient is not.
    """
    if not raw:
        return None

    digits = raw.strip().translate(_STRIP)
    if digits.startswith("+"):
        digits = digits[1:]
    if not digits.isdigit():
        return None

    # The three forms a contact row actually holds, reduced to the local one.
    if digits.startswith("880"):
        local = digits[3:]
    elif digits.startswith("0"):
        local = digits[1:]
    else:
        local = digits

    # `1`, then an operator digit, then eight more: 1XXXXXXXXX, ten in total.
    if len(local) != 10 or local[0] != "1" or local[1] not in _OPERATOR_DIGITS:
        return None

    return f"880{local}"


# -----------------------------------------------------------------------------
# The message
# -----------------------------------------------------------------------------

#: The GSM 03.38 basic alphabet. A body drawn entirely from this is billed at
#: 160 characters per segment; one character outside it switches the whole
#: message to UCS-2 and 70.
_GSM7 = set(
    "@£$¥èéùìòÇ\nØø\rÅå"
    "Δ_ΦΓΛΩΠΨΣΘΞÆæßÉ"
    " !\"#¤%&'()*+,-./0123456789:;<=>?"
    "¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§"
    "¿abcdefghijklmnopqrstuvwxyzäöñüà"
)

#: Characters that exist in GSM-7 only as a two-character escape sequence.
_GSM7_EXTENDED = set("^{}\\[~]|€")


def sms_segments(body: str) -> int:
    """
    How many SMS this body will be billed as.

    Worth computing rather than guessing, because the cliff is steep and
    invisible: a message is 160 characters per segment in GSM-7 and **70** in
    UCS-2, and a single non-Latin character anywhere in the body moves it from
    one to the other. A Bangla display name -- which `profiles.name` may well
    hold, and which this file will not transliterate, because mangling somebody's
    name to save a paisa is not a trade worth making -- roughly triples the cost
    of the same alert.

    Logged on every send, so that a surprising bill has an explanation in the
    logs rather than only on the invoice.
    """
    if not body:
        return 0

    if all(c in _GSM7 or c in _GSM7_EXTENDED for c in body):
        units = sum(2 if c in _GSM7_EXTENDED else 1 for c in body)
        per = 160 if units <= 160 else 153
    else:
        # Characters outside the BMP are surrogate pairs, so two units each.
        units = sum(2 if ord(c) > 0xFFFF else 1 for c in body)
        per = 70 if units <= 70 else 67

    return -(-units // per)


def dhaka_now() -> datetime:
    """
    Now, in Dhaka.

    `DHAKA_TZ` is a fixed +06:00 offset rather than a `ZoneInfo` lookup, for the
    reason `scoring/decay.py` documents: the lookup raises on a stock Windows
    box, and Bangladesh has not observed DST since 2009.
    """
    return datetime.now(UTC).astimezone(DHAKA_TZ)


def _short_when(at: datetime) -> str:
    """
    `4:55 PM 26 Oct`.

    Shorter than the email's `_format_when` on purpose -- no weekday, no year,
    no parenthesised zone -- because every character here is billed and competes
    with the map link. The date stays: a text read the next morning with no date
    on it is a question.

    No `%-I`: it strips the leading zero on glibc and raises `ValueError` on
    Windows, and this repo's tests run on Windows while the API runs in a Linux
    container.
    """
    hour = at.hour % 12 or 12
    return f"{hour}:{at:%M %p} {at.day} {at:%b}"


def _coords(lat, lon) -> str | None:
    """
    Five decimals, about a metre. None when the fix is unusable.

    The device sends seven, which is a precision a phone does not have and two
    digits a reader has to scan past to find the ones that matter.
    """
    try:
        return f"{float(lat):.5f},{float(lon):.5f}"
    except (TypeError, ValueError):
        return None


def sos_sms_text(*, user_name: str, lat, lon, at: datetime) -> str:
    """
    The whole text message. Pure, so it can be tested to the character.

    ## Why it is in English

    The email is the rich, translatable channel; this is not trying to be a
    second copy of it. Two things decide it:

    * **Cost and truncation.** Bangla is UCS-2, so the same sentences cost three
      segments instead of one, and a gateway that rejects an over-long body
      (error 415) would drop the alert entirely rather than shorten it.
    * **Rendering.** The cheapest handsets in the country are exactly the ones
      that show Bangla as boxes -- the same argument `email_service` makes for
      keeping a plain-text part.

    And most of the payload is language-neutral anyway: digits, a URL and `999`.
    The user's own name is passed through unchanged, whatever script it is in.

    ## The order

    Who, where, when, what to do. "Where" comes before "when" because the
    coordinates and the link are the part somebody acts on, and an SMS preview on
    a lock screen shows roughly the first line.
    """
    name = user_name.strip() or "A Meridian user"
    if len(name) > MAX_NAME_CHARS:
        name = name[: MAX_NAME_CHARS - 1].rstrip() + "…"

    coords = _coords(lat, lon)
    parts = [f"MERIDIAN SOS: {name} needs help."]

    if coords:
        # The coordinates twice: once as a tappable link, once as plain digits.
        # Not redundancy -- an SMS client that does not linkify the URL leaves a
        # reader with something they can still read out over a phone call, which
        # is step 2 of the instruction below.
        parts.append(f"{coords} at {_short_when(at)}.")
        parts.append(f"Map: https://maps.google.com/?q={coords}")
    else:
        # Said rather than omitted. A message with no location and no explanation
        # reads like a truncated one, and the recipient's next move is to wonder
        # whether more was cut off instead of to start calling.
        parts.append(f"Location unavailable. Sent {_short_when(at)}.")

    parts.append(f"Call them; if no answer call {EMERGENCY_NUMBER}.")
    return " ".join(parts)


# -----------------------------------------------------------------------------
# The result
# -----------------------------------------------------------------------------


@dataclass(frozen=True)
class SmsResult:
    """
    What the SMS half of one alert managed.

    `attempted` counts usable numbers, not contacts: a contact whose phone field
    cannot be parsed never reaches the gateway and appears in `failures`
    instead. So `attempted == 0` with a non-empty `failures` is the "nobody has a
    textable number" case, and `attempted == 0` with an empty one means there
    were no contacts at all -- two different things for the UI to say.
    """

    attempted: int = 0
    sent: int = 0
    failures: tuple[str, ...] = ()
    #: The gateway's id for the last accepted request, for tracing one alert
    #: through the provider's own delivery report. Not shown to the user.
    request_id: str | None = None

    @property
    def any_sent(self) -> bool:
        return self.sent > 0

    @property
    def first_failure(self) -> str | None:
        """One reason, for a UI that has room for one line."""
        return self.failures[0] if self.failures else None


#: Error codes from the gateway, turned into something a log reader or a user can
#: act on. The provider's own `msg` is passed through for anything unlisted.
_ERRORS: dict[int, str] = {
    400: "The gateway rejected the request (missing or invalid parameter).",
    403: "The SMS account does not have permission to send.",
    404: "The SMS endpoint was not found.",
    405: "The SMS API key was not accepted.",
    409: "The SMS gateway had an internal error.",
    410: "The SMS account has expired.",
    411: "The SMS reseller account is expired or suspended.",
    412: "The gateway rejected the send time.",
    413: "The SMS sender ID is not approved.",
    414: "The message was empty.",
    415: "The message was too long for the gateway.",
    416: "The gateway found no valid number.",
    417: "The SMS account has run out of balance.",
    420: "The gateway blocked the message content.",
}


class SmsService:
    """
    Sends the SOS text. One instance, created at import, like `email_service`.

    Configuration is read once in `__init__` rather than per send -- the same
    shape as `EmailService` -- so a running container has one answer to "is SMS
    on", and it is in the startup log rather than discovered during an emergency.
    """

    def __init__(self) -> None:
        self.api_url = settings.SMS_NET_BD_API_URL
        self.api_key = settings.SMS_NET_BD_API_KEY
        # Optional, and omitted unless the provider has approved it. Sending an
        # unapproved sender ID is error 413 -- a rejected alert -- so the default
        # is to send none and let the gateway use its non-masking pool.
        self.sender_id = settings.SMS_NET_BD_SENDER_ID.strip()
        self.timeout = settings.SMS_TIMEOUT_SECONDS

        if not self.configured:
            logger.warning(
                "SMS on SOS is OFF: SMS_NET_BD_API_KEY is not set. Alerts will "
                "still email every contact, and the app will not claim anyone "
                "was texted."
            )
        else:
            logger.info(
                "SMS on SOS is ON via %s (sender_id=%s)",
                self.api_url,
                self.sender_id or "<non-masking>",
            )

    @property
    def configured(self) -> bool:
        return bool(self.api_key and self.api_url)

    async def send_sos_sms(
        self,
        *,
        to_numbers: list[str],
        user_name: str,
        location: dict,
        at: datetime | None = None,
    ) -> SmsResult:
        """
        Text every contact whose number can be parsed. Never raises.

        Returns rather than raising for the same reason `email_service` does: the
        caller is handling an SOS, and an exception here would lose the email too.
        Every failure mode -- unconfigured, unparseable number, HTTP error,
        gateway refusal, timeout -- comes back as a `SmsResult` the caller can
        report honestly.
        """
        at = at or dhaka_now()

        # Parsed first, so that "this contact's number is unusable" is reported
        # even when the gateway is switched off entirely.
        numbers: list[str] = []
        failures: list[str] = []
        for raw in to_numbers:
            number = normalise_bd_number(raw)
            if number is None:
                failures.append("A contact's phone number is not a usable mobile number.")
            elif number not in numbers:
                # Deduplicated. Two contacts can hold the same number, and the
                # same person receiving the same alert twice reads as a bug at
                # the moment they most need to trust it.
                numbers.append(number)

        if len(numbers) > MAX_SMS_RECIPIENTS:
            logger.warning(
                "SOS has %d textable contacts; texting the first %d",
                len(numbers),
                MAX_SMS_RECIPIENTS,
            )
            numbers = numbers[:MAX_SMS_RECIPIENTS]

        if not numbers:
            return SmsResult(failures=tuple(failures))

        if not self.configured:
            return SmsResult(
                failures=(*failures, "SMS sending is not configured on the server."),
            )

        body = sos_sms_text(
            user_name=user_name,
            lat=location.get("latitude"),
            lon=location.get("longitude"),
            at=at,
        )
        logger.info(
            "SOS SMS: %d recipient(s), %d char(s), %d segment(s) each",
            len(numbers),
            len(body),
            sms_segments(body),
        )

        # Concurrently, and with one client for the batch. The alternative --
        # awaiting each in turn -- makes the last contact wait for every earlier
        # round trip, which on a slow link is the difference between a text
        # arriving now and arriving in ten seconds.
        async with httpx.AsyncClient(timeout=self.timeout) as client:
            outcomes = await asyncio.gather(
                *(self._send_one(client, number, body) for number in numbers),
                return_exceptions=True,
            )

        sent = 0
        request_id: str | None = None
        # `strict=True` because this mapping is positional. `gather` returns one
        # outcome per number in order, so a length mismatch cannot happen today --
        # and if it ever did, zip would silently drop the tail and attribute one
        # recipient's failure to a different recipient. That is not hypothetical
        # in this repo: it is the bug `tests/test_push_transport.py` was written
        # about, where a short response array zipped against a batch of device
        # tokens disabled the wrong user's notifications.
        for number, outcome in zip(numbers, outcomes, strict=True):
            if isinstance(outcome, BaseException):
                # `gather` only hands these back because of `return_exceptions`;
                # `_send_one` is already total. Caught anyway, because a crash
                # here would discard the successes alongside it.
                logger.error("SOS SMS to %s raised: %s", number, outcome)
                failures.append("A text message could not be sent.")
                continue
            ok, detail = outcome
            if ok:
                sent += 1
                request_id = detail or request_id
            else:
                failures.append(detail or "A text message could not be sent.")

        logger.info("SOS SMS: %d of %d accepted by the gateway", sent, len(numbers))
        return SmsResult(
            attempted=len(numbers),
            sent=sent,
            failures=tuple(failures),
            request_id=request_id,
        )

    async def _send_one(
        self, client: httpx.AsyncClient, number: str, body: str
    ) -> tuple[bool, str | None]:
        """
        One POST to the gateway. Returns `(accepted, request_id or reason)`.

        Total: every exception becomes a `(False, reason)`. A gateway that is
        down, slow, or returning HTML instead of JSON must cost this alert its
        text messages and nothing else.
        """
        data = {"api_key": self.api_key, "msg": body, "to": number}
        if self.sender_id:
            data["sender_id"] = self.sender_id

        try:
            response = await client.post(self.api_url, data=data)
        except httpx.TimeoutException:
            logger.error("SOS SMS to %s timed out after %ss", number, self.timeout)
            return False, "The SMS gateway did not respond in time."
        except httpx.HTTPError as exc:
            logger.error("SOS SMS to %s failed: %s", number, exc)
            return False, "The SMS gateway could not be reached."

        # Checked before parsing. A 502 from a proxy in front of the gateway is
        # an HTML page, and `.json()` on it raises something that reads like a
        # bug in this file rather than an outage in theirs.
        if response.status_code >= 400:
            logger.error(
                "SOS SMS to %s: gateway returned HTTP %s", number, response.status_code
            )
            return False, "The SMS gateway refused the request."

        try:
            payload = response.json()
        except ValueError:
            logger.error(
                "SOS SMS to %s: gateway returned non-JSON: %.200s",
                number,
                response.text,
            )
            return False, "The SMS gateway sent an unreadable response."

        try:
            code = int(payload.get("error", -1))
        except (TypeError, ValueError):
            code = -1

        if code == 0:
            request_id = str((payload.get("data") or {}).get("request_id") or "")
            logger.info("SOS SMS accepted for %s (request_id=%s)", number, request_id)
            return True, request_id or None

        reason = _ERRORS.get(code) or str(payload.get("msg") or "").strip()
        logger.error("SOS SMS to %s refused: error=%s msg=%s", number, code, reason)
        # The gateway's own wording is a fallback, not the first choice: it is
        # written for whoever integrated the API, not for somebody who has just
        # pressed an emergency button.
        return False, reason or f"The SMS gateway refused the message (error {code})."


# Singleton instance
sms_service = SmsService()
