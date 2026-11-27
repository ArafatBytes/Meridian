"""
SMS Safety Net: everything that can be checked without a database or a phone.

The client is driven through `httpx.MockTransport`, so these tests pin the
request Applink receives and how each kind of answer is read -- above all that
HTTP 200 with an E-code is a failure, which is the mistake the platform's own
guide calls out first.
"""
from __future__ import annotations

import json
from datetime import datetime, timezone

import httpx
import pytest

from app.applink import commands, messages, numbers
from app.applink.client import ApplinkClient, ApplinkDisabled, ApplinkError


# ------------------------------------------------------------------ numbers


@pytest.mark.parametrize(
    "raw",
    ["01912345678", "+8801912345678", "8801912345678", "019-1234-5678", " 01412 345678 "],
)
def test_banglalink_numbers_become_addresses(raw: str) -> None:
    assert numbers.to_address(raw).startswith("tel:8801")
    assert len(numbers.to_address(raw)) == len("tel:8801912345678")


@pytest.mark.parametrize("raw", ["01712345678", "01812345678", "01312345678", "01612345678"])
def test_other_networks_are_refused_with_a_reason(raw: str) -> None:
    with pytest.raises(numbers.NotABanglalinkNumber, match="Banglalink"):
        numbers.to_address(raw)


@pytest.mark.parametrize("raw", ["", "123", "019123456789", "abc"])
def test_malformed_numbers_are_refused(raw: str) -> None:
    with pytest.raises(numbers.NotABanglalinkNumber):
        numbers.to_address(raw)


@pytest.mark.parametrize(
    "variant",
    ["tel:MDabc+/x=W5r", " tel:MDabc+/x=W5r ", "MDabc+/x=W5r", "TEL:MDabc+/x=W5r", "tel:MDabc%2B%2Fx%3DW5r"],
)
def test_canonical_matches_the_spellings_callbacks_use(variant: str) -> None:
    assert numbers.canonical(variant) == numbers.canonical("tel:MDabc+/x=W5r")


def test_addresses_are_redacted_and_cleaned() -> None:
    assert numbers.redact("tel:8801912345678") == "tel:...678"
    assert numbers.clean("tel: 8801912345678 ") == "tel:8801912345678"
    assert numbers.hint("tel:8801912345678") == "678"


# ----------------------------------------------------------------- commands


@pytest.mark.parametrize(
    "text,kind,arg",
    [
        ("MERIDIAN SOS", "sos", ""),
        ("meridian sos", "sos", ""),
        ("Meridian  SOS.", "sos", ""),
        ("meridian safe", "safe", ""),
        ("MERIDIAN reached", "safe", ""),
        ("meridian join 482913", "join", "482913"),
        ("MERIDIAN JOIN 482913!", "join", "482913"),
        ("meridian 482913", "join", "482913"),
        ("meridian join", "join", ""),
        ("meridian join 4829", "join", ""),
        ("meridian stop", "stop", ""),
        ("meridian start", "start", ""),
        ("meridian", "help", ""),
        ("meridian what is this", "help", ""),
        ("", "help", ""),
        ("sos", "sos", ""),
    ],
)
def test_commands_parse(text: str, kind: str, arg: str) -> None:
    parsed = commands.parse(text, keyword="meridian")
    assert (parsed.kind, parsed.argument) == (kind, arg)


# ----------------------------------------------------------------- messages

_AT = datetime(2026, 11, 27, 16, 14, tzinfo=timezone.utc)  # 10:14 PM in Dhaka


def _all_messages() -> list[str]:
    long_name = "Muhammad Abdullah Al Mamun Chowdhury"
    long_place = "Mirpur 10 Roundabout near the Metro Station"
    return [
        messages.sos_alert(traveller=long_name, lat=23.746112, lon=90.374211, at=_AT),
        messages.sos_alert(traveller="Rina", lat=None, lon=None, at=None),
        messages.sos_receipt(contacts_texted=3, thana="Dhanmondi Model Thana"),
        messages.sos_receipt(contacts_texted=0, thana=None),
        messages.check_in(destination=long_place),
        messages.guardian_alert(
            traveller=long_name, destination=long_place, started_at=_AT,
            lat=23.746112, lon=90.374211, seen_at=_AT,
        ),
        messages.all_clear(traveller=long_name),
        messages.join_confirmed(traveller=long_name),
        messages.join_confirmed(traveller=long_name, app="alerts"),
        messages.contact_help(),
        messages.join_failed(),
        messages.contact_stopped(travellers=["Rina", "Karim"]),
        messages.help_text(),
        messages.not_linked(),
        messages.nothing_to_answer(),
    ]


def test_every_sms_fits_one_message_and_is_ascii() -> None:
    for text in _all_messages():
        assert len(text) <= messages.LIMIT, text
        assert text.isascii(), text


def test_sos_carries_a_map_link_and_dhaka_time() -> None:
    text = messages.sos_alert(traveller="Rina", lat=23.746112, lon=90.374211, at=_AT)
    assert "maps.google.com/?q=23.74611,90.37421" in text
    assert "10:14 PM" in text


def test_bangla_names_fall_back_instead_of_sending_unrenderable_text() -> None:
    text = messages.sos_alert(traveller="রিনা", lat=None, lon=None, at=None)
    assert "Your Meridian contact" in text and text.isascii()


def test_no_message_assumes_a_gender() -> None:
    for text in _all_messages():
        words = set(text.lower().replace(".", " ").split())
        assert not words & {"she", "he", "her", "him", "his", "hers"}, text


def test_invite_tells_the_contact_exactly_what_to_text() -> None:
    text = messages.invite(traveller="Rina", code="482913", app="main")
    assert "MERIDIAN JOIN 482913" in text and "21213" in text


def test_free_app_invite_puts_start_before_the_code() -> None:
    # Applink answers a non-subscriber's text itself, so START must come first.
    text = messages.invite(traveller="Rina", code="482913", app="alerts")
    assert "free" in text
    assert text.index("START mguard to 21213") < text.index("mguard join 482913")


# ------------------------------------------------------------------- client


@pytest.mark.parametrize(
    "raw,expected",
    [
        ("UNREGISTERED.", "UNREGISTERED"),  # Applink's own published sample
        (" registered ", "REGISTERED"),
        ("TEMPORARY_BLOCKED", "TEMPORARY_BLOCKED"),
        ("something new", "FALLBACK"),
        (None, "FALLBACK"),
    ],
)
def test_subscription_status_is_normalised(raw, expected) -> None:
    from app.applink.client import normalize_status

    assert normalize_status(raw, default="FALLBACK") == expected


def _client(handler) -> ApplinkClient:
    return ApplinkClient(
        app_id="APP_TEST", password="secret", base_url="http://applink.test",
        transport=httpx.MockTransport(handler),
    )


async def test_send_sms_posts_the_documented_body() -> None:
    seen: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["path"] = request.url.path
        seen["body"] = json.loads(request.content)
        return httpx.Response(200, json={
            "version": "1.0", "requestId": "REQ1", "statusCode": "S1000", "statusDetail": "Success.",
            "destinationResponses": [{"address": "tel:x", "messageId": "MSG1", "statusCode": "S1000"}],
        })

    async with _client(handler) as client:
        result = await client.send_sms("tel:abc", "hello")

    assert seen["path"] == "/sms/send"
    assert seen["body"] == {
        "applicationId": "APP_TEST", "password": "secret", "version": "1.0",
        "message": "hello", "destinationAddresses": ["tel:abc"], "deliveryStatusRequest": "1",
    }
    assert result.ok and result.request_id == "REQ1"


async def test_http_200_with_an_error_code_is_a_failure() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={
            "requestId": "REQ2", "statusCode": "E1341", "statusDetail": "failed for all",
            "destinationResponses": [{"address": "tel:x", "statusCode": "E1343"}],
        })

    async with _client(handler) as client:
        result = await client.send_sms("tel:abc", "hello")
    assert not result.ok and result.status_code == "E1343"


async def test_whole_request_failure_raises() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"statusCode": "E1303", "statusDetail": "IP not provisioned"})

    async with _client(handler) as client:
        with pytest.raises(ApplinkError) as caught:
            await client.send_sms("tel:abc", "hello")
    assert caught.value.code == "E1303"
    assert "secret" not in str(caught.value)


async def test_otp_round_trip() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        if request.url.path == "/otp/request":
            assert body["subscriberId"] == "tel:8801912345678"
            return httpx.Response(200, json={"statusCode": "S1000", "referenceNo": "REF9"})
        assert body["referenceNo"] == "REF9" and body["otp"] == "123456"
        return httpx.Response(200, json={
            "statusCode": "S1000", "subscriptionStatus": "REGISTERED", "subscriberId": "tel:MASKED",
        })

    async with _client(handler) as client:
        ref = await client.request_otp("tel:8801912345678")
        verified = await client.verify_otp(ref, "123456")
    assert verified.subscriber_id == "tel:MASKED"
    assert verified.subscription_status == "REGISTERED"


async def test_wrong_otp_raises_its_code() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"statusCode": "E1850", "statusDetail": "Invalid OTP"})

    async with _client(handler) as client:
        with pytest.raises(ApplinkError) as caught:
            await client.verify_otp("REF", "000000")
    assert caught.value.code == "E1850"


async def test_unconfigured_client_sends_nothing() -> None:
    called = False

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal called
        called = True
        return httpx.Response(200, json={})

    client = ApplinkClient(app_id="", password="", base_url="http://x", transport=httpx.MockTransport(handler))
    with pytest.raises(ApplinkDisabled):
        await client.send_sms("tel:abc", "hello")
    await client.aclose()
    assert not called


async def test_network_failure_is_an_applink_error() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectTimeout("slow")

    async with _client(handler) as client:
        with pytest.raises(ApplinkError) as caught:
            await client.send_sms("tel:abc", "hello")
    assert caught.value.code == "TRANSPORT"
