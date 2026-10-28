"""
The SOS text message: who it reaches, what it says, and what we may claim.

Ordinary unit testing of a transport adapter, so it sits here rather than in
`invariants/` -- with one exception worth naming, because it is the reason the
file is this long.

Two of these failures are quietly destructive rather than merely broken:

* **A guessed phone number texts a stranger.** `emergency_contacts.phone` is
  free text with no validation anywhere in the repo, so a row can hold
  `017123456` or `+44 7700 900000` or a landline. The tempting behaviour for a
  near-miss is to pad it to eleven digits and send; the cost of being wrong is an
  emergency alert, carrying somebody's live coordinates, delivered to whoever
  owns the number that was invented. So `normalise_bd_number` refuses, and the
  refusal is tested from both directions.

* **Claiming a text was sent when it was not.** The app prints "Texted 3
  contacts" from `SmsResult.sent`. If an unconfigured gateway, a refused
  message or an unparseable response could come back looking like a success,
  that sentence becomes the same lie B18 spent a sprint removing from the map --
  and it would be told at the one moment somebody is deciding whether help is
  coming.
"""

from __future__ import annotations

import asyncio
from datetime import datetime

import httpx
import pytest

from app.scoring.decay import DHAKA_TZ
from app.services.sms_service import (
    MAX_NAME_CHARS,
    MAX_SMS_RECIPIENTS,
    SmsResult,
    SmsService,
    normalise_bd_number,
    sms_segments,
    sos_sms_text,
)

AT = datetime(2026, 10, 26, 16, 55, tzinfo=DHAKA_TZ)
DHAKA = (23.750885, 90.393211)


def service(*, key: str = "test-key") -> SmsService:
    """
    A service with credentials, without touching the environment.

    `SmsService` reads settings once in `__init__` -- the same shape as
    `EmailService` -- so overriding the attributes afterwards is both sufficient
    and closer to what a deployment does than monkeypatching `settings` would be.
    """
    svc = SmsService()
    svc.api_key = key
    svc.api_url = "https://api.sms.net.bd/sendsms"
    svc.sender_id = ""
    svc.timeout = 5
    return svc


# ---------------------------------------------------------------------------
# Numbers
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "raw",
    [
        "01712345678",
        "+8801712345678",
        "8801712345678",
        "01712-345678",
        "+880 1712 345678",
        "(017) 1234-5678",
        "  01712345678  ",
    ],
)
def test_every_way_a_contact_might_have_typed_one_number(raw: str) -> None:
    # All seven of these are the same handset. The contacts form takes free text,
    # so all seven are shapes the column really holds.
    assert normalise_bd_number(raw) == "8801712345678"


@pytest.mark.parametrize("second", list("3456789"))
def test_all_operator_prefixes_are_accepted(second: str) -> None:
    # 13/17 GrameenPhone, 14/19 Banglalink, 15 Teletalk, 16/18 Airtel-Robi.
    # Rejecting a live prefix means one operator's subscribers silently never
    # get texted, which is the kind of bug that only shows up for other people.
    assert normalise_bd_number(f"01{second}12345678") == f"8801{second}12345678"


@pytest.mark.parametrize(
    "raw, why",
    [
        ("017123456", "too short -- padding it would invent a stranger's number"),
        ("017123456789", "too long"),
        ("01212345678", "02 is not a mobile prefix"),
        ("+447700900000", "not Bangladesh"),
        ("+8801712345", "country code but short"),
        ("0171234567a", "letters"),
        ("", "blank"),
        (None, "null"),
        ("   ", "whitespace only"),
        ("9999", "an emergency number, not a contact"),
    ],
)
def test_anything_that_is_not_clearly_a_bd_mobile_is_refused(raw, why: str) -> None:
    assert normalise_bd_number(raw) is None, why


def test_a_landline_is_refused_rather_than_texted() -> None:
    # Dhaka landlines start 02 and cannot receive SMS. Sending to one is a
    # charge for a message nobody will ever see, reported to the user as a text
    # that was sent.
    assert normalise_bd_number("029612345") is None


# ---------------------------------------------------------------------------
# Billing arithmetic
# ---------------------------------------------------------------------------


def test_a_short_ascii_message_is_one_segment() -> None:
    assert sms_segments("A" * 160) == 1


def test_the_161st_character_costs_a_second_segment() -> None:
    # And the first segment shrinks to 153, because concatenation headers eat
    # seven characters of every part.
    assert sms_segments("A" * 161) == 2
    assert sms_segments("A" * 306) == 2
    assert sms_segments("A" * 307) == 3


def test_one_bangla_character_triples_the_cost_of_the_whole_message() -> None:
    # The cliff this function exists to make visible. The same 160 characters
    # are one segment in GSM-7 and three in UCS-2, and the thing that moves them
    # is a single character anywhere in the body -- in practice, a contact whose
    # display name is written in Bangla.
    ascii_only = "A" * 160
    with_bangla = "আ" + "A" * 159
    assert sms_segments(ascii_only) == 1
    assert sms_segments(with_bangla) == 3


def test_gsm_escape_characters_cost_two() -> None:
    assert sms_segments("[" * 80) == 1
    assert sms_segments("[" * 81) == 2


def test_an_empty_body_is_not_billed() -> None:
    assert sms_segments("") == 0


# ---------------------------------------------------------------------------
# The message
# ---------------------------------------------------------------------------


def test_the_message_carries_who_where_when_and_what_to_do() -> None:
    body = sos_sms_text(user_name="Rafat", lat=DHAKA[0], lon=DHAKA[1], at=AT)

    assert "Rafat" in body
    # The coordinates twice: tappable, and readable aloud over a phone call if
    # the recipient's SMS client does not linkify.
    assert body.count("23.75089,90.39321") == 2
    assert "https://maps.google.com/?q=23.75089,90.39321" in body
    assert "4:55 PM 26 Oct" in body
    assert "999" in body


def test_a_typical_alert_fits_in_two_segments() -> None:
    body = sos_sms_text(user_name="Rafat Hossain", lat=DHAKA[0], lon=DHAKA[1], at=AT)
    assert sms_segments(body) <= 2, f"{len(body)} chars: {body}"


def test_coordinates_are_cut_to_about_a_metre() -> None:
    # The device reports seven decimals, which is about a centimetre -- a
    # precision no phone has, and two digits a reader has to scan past.
    body = sos_sms_text(user_name="Rafat", lat=23.7508851, lon=90.3932114, at=AT)
    assert "23.7508851" not in body
    assert "23.75089" in body


def test_a_very_long_name_is_shortened_and_the_map_link_is_not() -> None:
    # Which end gets cut is the whole point. Everything after the name is what a
    # stranger acts on, so an over-long display name must never be able to push
    # the link off the end of the message.
    body = sos_sms_text(user_name="A" * 200, lat=DHAKA[0], lon=DHAKA[1], at=AT)
    assert "https://maps.google.com/?q=23.75089,90.39321" in body
    assert "…" in body
    assert len(body.split(" needs help")[0]) <= len("MERIDIAN SOS: ") + MAX_NAME_CHARS


def test_a_bangla_name_is_sent_as_written() -> None:
    # It costs three segments instead of one. Transliterating somebody's name to
    # save a paisa is not a trade this code gets to make -- and the recipient has
    # to recognise the name instantly.
    body = sos_sms_text(user_name="আরাফাত", lat=DHAKA[0], lon=DHAKA[1], at=AT)
    assert "আরাফাত" in body


def test_a_missing_location_is_said_rather_than_left_out() -> None:
    # A message that just stops after the name reads like a truncated one, and
    # the recipient's next move becomes "did more get cut off?" instead of
    # "start calling".
    body = sos_sms_text(user_name="Rafat", lat=None, lon=None, at=AT)
    assert "Location unavailable" in body
    assert "maps.google.com" not in body
    assert "999" in body


def test_a_garbled_location_is_treated_as_missing_not_printed() -> None:
    body = sos_sms_text(user_name="Rafat", lat="not-a-number", lon=None, at=AT)
    assert "Location unavailable" in body
    assert "not-a-number" not in body


def test_midnight_reads_as_twelve_not_zero() -> None:
    midnight = datetime(2026, 10, 26, 0, 5, tzinfo=DHAKA_TZ)
    body = sos_sms_text(user_name="Rafat", lat=DHAKA[0], lon=DHAKA[1], at=midnight)
    assert "12:05 AM" in body


# ---------------------------------------------------------------------------
# Talking to the gateway
# ---------------------------------------------------------------------------


def gateway(handler) -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=httpx.MockTransport(handler))


async def test_an_accepted_message_returns_its_request_id() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        body = request.content.decode()
        assert "api_key=test-key" in body
        assert "to=8801712345678" in body
        return httpx.Response(
            200, json={"error": 0, "msg": "Request successfully submitted", "data": {"request_id": 4242}}
        )

    async with gateway(handler) as client:
        ok, detail = await service()._send_one(client, "8801712345678", "body")

    assert ok is True
    assert detail == "4242"


async def test_an_unapproved_sender_id_is_never_sent() -> None:
    # Error 413 is a rejected alert, so the default has to be to send no sender
    # id at all and let the gateway use its non-masking pool.
    seen: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["body"] = request.content.decode()
        return httpx.Response(200, json={"error": 0, "data": {"request_id": 1}})

    async with gateway(handler) as client:
        await service()._send_one(client, "8801712345678", "body")

    assert "sender_id" not in seen["body"]


async def test_an_approved_sender_id_is_sent_when_one_is_configured() -> None:
    seen: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["body"] = request.content.decode()
        return httpx.Response(200, json={"error": 0, "data": {"request_id": 1}})

    svc = service()
    svc.sender_id = "Meridian"
    async with gateway(handler) as client:
        await svc._send_one(client, "8801712345678", "body")

    assert "sender_id=Meridian" in seen["body"]


async def test_an_empty_balance_is_reported_in_words_a_person_can_act_on() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"error": 417, "msg": "Insufficient balance"})

    async with gateway(handler) as client:
        ok, detail = await service()._send_one(client, "8801712345678", "body")

    assert ok is False
    assert "balance" in detail.lower()


async def test_a_gateway_outage_is_a_failure_not_an_exception() -> None:
    # An HTML error page from a proxy in front of the gateway used to be the
    # classic way to turn an outage in their system into a traceback that reads
    # like a bug in ours -- and an unhandled raise here would take the email
    # down with it.
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(502, text="<html>Bad Gateway</html>")

    async with gateway(handler) as client:
        ok, detail = await service()._send_one(client, "8801712345678", "body")

    assert ok is False
    assert detail


async def test_a_two_hundred_that_is_not_json_is_a_failure_not_a_success() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, text="<html>maintenance</html>")

    async with gateway(handler) as client:
        ok, _ = await service()._send_one(client, "8801712345678", "body")

    assert ok is False


async def test_a_response_with_no_error_field_is_not_treated_as_success() -> None:
    # `payload.get("error", -1)` defaults to -1 rather than 0 precisely so that
    # a response shape we have never seen fails closed.
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"status": "queued"})

    async with gateway(handler) as client:
        ok, _ = await service()._send_one(client, "8801712345678", "body")

    assert ok is False


async def test_a_timeout_is_reported_as_one() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("too slow", request=request)

    async with gateway(handler) as client:
        ok, detail = await service()._send_one(client, "8801712345678", "body")

    assert ok is False
    assert "time" in detail.lower()


# ---------------------------------------------------------------------------
# One alert, end to end
# ---------------------------------------------------------------------------


def stub_sends(svc: SmsService, outcomes: dict[str, tuple[bool, str | None]]) -> list[str]:
    """Record which numbers were texted, without a network."""
    called: list[str] = []

    async def _send_one(client, number, body):
        called.append(number)
        return outcomes.get(number, (True, "1"))

    svc._send_one = _send_one  # type: ignore[method-assign]
    return called


async def test_an_unconfigured_gateway_claims_nothing() -> None:
    # The invariant this file exists for. No key means no texts, and the result
    # must say so in a way the screen cannot round up to "sent".
    svc = service(key="")
    result = await svc.send_sos_sms(
        to_numbers=["01712345678"], user_name="Rafat", location={"latitude": DHAKA[0], "longitude": DHAKA[1]}
    )
    assert result.sent == 0
    assert result.attempted == 0
    assert result.any_sent is False
    assert "not configured" in result.first_failure


async def test_the_same_number_twice_is_texted_once() -> None:
    # Two contact rows can hold one number -- a parent listed as both "Amma" and
    # "Home". The same person getting the same emergency twice reads as a bug at
    # the moment they most need to trust it.
    svc = service()
    called = stub_sends(svc, {})
    result = await svc.send_sos_sms(
        to_numbers=["01712345678", "+8801712345678", "01712-345678"],
        user_name="Rafat",
        location={"latitude": DHAKA[0], "longitude": DHAKA[1]},
    )
    assert called == ["8801712345678"]
    assert result.attempted == 1
    assert result.sent == 1


async def test_a_long_contact_list_is_capped() -> None:
    svc = service()
    called = stub_sends(svc, {})
    numbers = [f"0171234{i:04d}" for i in range(20)]
    result = await svc.send_sos_sms(
        to_numbers=numbers, user_name="Rafat", location={"latitude": DHAKA[0], "longitude": DHAKA[1]}
    )
    assert len(called) == MAX_SMS_RECIPIENTS
    assert result.attempted == MAX_SMS_RECIPIENTS


async def test_an_unusable_number_is_reported_and_the_others_still_go() -> None:
    svc = service()
    called = stub_sends(svc, {})
    result = await svc.send_sos_sms(
        to_numbers=["01712345678", "not a phone"],
        user_name="Rafat",
        location={"latitude": DHAKA[0], "longitude": DHAKA[1]},
    )
    assert called == ["8801712345678"]
    assert result.sent == 1
    assert result.failures  # the unusable one is surfaced, not swallowed


async def test_a_partial_failure_counts_only_what_was_accepted() -> None:
    svc = service()
    stub_sends(
        svc,
        {"8801811111111": (False, "The SMS account has run out of balance.")},
    )
    result = await svc.send_sos_sms(
        to_numbers=["01712345678", "01811111111"],
        user_name="Rafat",
        location={"latitude": DHAKA[0], "longitude": DHAKA[1]},
    )
    assert result.attempted == 2
    assert result.sent == 1
    assert "balance" in result.first_failure.lower()


async def test_one_recipient_raising_does_not_lose_the_others() -> None:
    svc = service()

    async def _send_one(client, number, body):
        if number == "8801811111111":
            raise RuntimeError("boom")
        return True, "1"

    svc._send_one = _send_one  # type: ignore[method-assign]
    result = await svc.send_sos_sms(
        to_numbers=["01712345678", "01811111111"],
        user_name="Rafat",
        location={"latitude": DHAKA[0], "longitude": DHAKA[1]},
    )
    assert result.sent == 1
    assert result.failures


async def test_no_contacts_at_all_is_not_the_same_as_no_usable_numbers() -> None:
    # Two different sentences for the screen to say. Both are "nobody was
    # texted"; only one of them is the user's to fix.
    svc = service()
    stub_sends(svc, {})

    nobody = await svc.send_sos_sms(
        to_numbers=[], user_name="Rafat", location={"latitude": DHAKA[0], "longitude": DHAKA[1]}
    )
    unusable = await svc.send_sos_sms(
        to_numbers=["12345"], user_name="Rafat", location={"latitude": DHAKA[0], "longitude": DHAKA[1]}
    )

    assert nobody.attempted == 0 and nobody.failures == ()
    assert unusable.attempted == 0 and unusable.failures


async def test_the_recipients_are_texted_at_the_same_time_not_in_turn() -> None:
    # Serial sends make the last contact wait for every earlier round trip. On a
    # slow link that is the difference between a text arriving now and arriving
    # in ten seconds, which is the entire reason this channel was added.
    svc = service()
    started = 0
    peak = 0

    async def _send_one(client, number, body):
        nonlocal started, peak
        started += 1
        peak = max(peak, started)
        await asyncio.sleep(0.01)
        started -= 1
        return True, "1"

    svc._send_one = _send_one  # type: ignore[method-assign]
    await svc.send_sos_sms(
        to_numbers=["01712345678", "01811111111", "01911111111"],
        user_name="Rafat",
        location={"latitude": DHAKA[0], "longitude": DHAKA[1]},
    )
    assert peak == 3


def test_an_empty_result_promises_nothing() -> None:
    blank = SmsResult()
    assert blank.sent == 0
    assert blank.any_sent is False
    assert blank.first_failure is None
