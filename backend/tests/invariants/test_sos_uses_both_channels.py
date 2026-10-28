"""
An SOS goes out by email **and** SMS, and the app reports which half arrived.

In `invariants/` rather than next to `test_sms_service.py`, because these are
product commitments rather than protocol details:

1. **Both channels are attempted on every alert, with no tap.** The user asked
   for the text to be automatic, and "automatic" is the whole feature -- a text
   that needs a button is the B20 fallback, which already exists for the case
   where the server cannot be reached at all.

2. **Neither channel waits for the other.** `email_service.send_sos_alert` is
   documented as having taken **2 minutes 34 seconds** on a real SOS with a
   16.45 MB video attached. A text message queued behind that would arrive after
   the email it was added to beat, which would make the whole channel pointless
   while still costing money.

3. **The app never claims more than happened.** `contacts_notified` counts
   people who were emailed, so it has to read 0 when SMTP failed -- even though
   the alert as a whole succeeded because the texts went. The old code gated
   that count on overall success, which with one channel was the same thing and
   with two is a lie.
"""

from __future__ import annotations

import asyncio
import time

import pytest

from app.services import sos_service as module
from app.services.sms_service import SmsResult
from app.services.sos_service import SOSService

DHAKA = {"latitude": 23.750885, "longitude": 90.393211}


class Contact:
    """One `emergency_contacts` row, as the service reads it."""

    def __init__(self, cid: str, email: str, phone: str) -> None:
        self.id = cid
        self.email = email
        self.phone = phone


@pytest.fixture
def svc(monkeypatch: pytest.MonkeyPatch) -> SOSService:
    """
    A service with its database and its police lookup stood down.

    Neither is what these tests are about, and `_record_incident` in particular
    would otherwise need a live Postgres with PostGIS. It is monkeypatched to a
    constant rather than mocked loosely so that a change to its signature shows
    up here as a failure instead of as a silently skipped audit write.
    """
    service = SOSService()
    monkeypatch.setattr(
        service, "_nearest_police_station", lambda lat, lon: None
    )

    async def _record(**kwargs):
        service.recorded = kwargs  # type: ignore[attr-defined]
        return "incident-1"

    monkeypatch.setattr(service, "_record_incident", _record)
    return service


def with_contacts(svc: SOSService, monkeypatch: pytest.MonkeyPatch, *contacts: Contact) -> None:
    async def _contacts(user_id, db):
        return list(contacts)

    monkeypatch.setattr(svc, "_get_emergency_contacts", _contacts)


def stub_email(monkeypatch: pytest.MonkeyPatch, *, ok: bool, delay: float = 0.0) -> list[float]:
    """Replace the SMTP conversation. Returns a list that records when it ended."""
    ended: list[float] = []

    async def _send(**kwargs):
        if delay:
            await asyncio.sleep(delay)
        ended.append(time.perf_counter())
        return ok

    monkeypatch.setattr(module.email_service, "send_sos_alert", _send)
    return ended


def stub_sms(monkeypatch: pytest.MonkeyPatch, result: SmsResult) -> list[float]:
    """Replace the gateway. Returns a list that records when it ended."""
    ended: list[float] = []

    async def _send(**kwargs):
        ended.append(time.perf_counter())
        return result

    monkeypatch.setattr(module.sms_service, "send_sos_sms", _send)
    return ended


async def trigger(svc: SOSService) -> dict:
    return await svc.trigger_sos_alert(
        user_id="u1",
        user_name="Rafat",
        location=DHAKA,
        video_file=None,
        db=object(),  # unused: `_record_incident` is stubbed
    )


# ---------------------------------------------------------------------------
# Both channels, every time
# ---------------------------------------------------------------------------


async def test_a_plain_sos_texts_as_well_as_emails_with_no_tap(
    svc: SOSService, monkeypatch: pytest.MonkeyPatch
) -> None:
    with_contacts(svc, monkeypatch, Contact("c1", "a@example.com", "01712345678"))
    stub_email(monkeypatch, ok=True)
    sms_ended = stub_sms(monkeypatch, SmsResult(attempted=1, sent=1))

    result = await trigger(svc)

    assert sms_ended, "the SMS gateway was never called"
    assert result["success"] is True
    assert result["sms_sent"] == 1
    assert result["contacts_notified"] == 1
    assert result["message"] == "SOS alert sent successfully"


async def test_the_numbers_come_from_the_contacts_not_from_the_thana(
    svc: SOSService, monkeypatch: pytest.MonkeyPatch
) -> None:
    # `police_stations.csv` has a phone column, and texting it would be defect
    # 17 with a worse blast radius: those numbers are unverified, this code is
    # forbidden from inferring one, and an SMS cannot be recalled. The thana
    # gets the email it already got.
    monkeypatch.setattr(
        svc,
        "_nearest_police_station",
        lambda lat, lon: {"name": "Dhanmondi", "email": "oc@example.com", "distance_km": 1.0},
    )
    with_contacts(svc, monkeypatch, Contact("c1", "a@example.com", "01712345678"))
    stub_email(monkeypatch, ok=True)

    seen: dict = {}

    async def _send(**kwargs):
        seen.update(kwargs)
        return SmsResult(attempted=1, sent=1)

    monkeypatch.setattr(module.sms_service, "send_sos_sms", _send)
    await trigger(svc)

    assert seen["to_numbers"] == ["01712345678"]


async def test_the_text_does_not_wait_for_a_slow_email(
    svc: SOSService, monkeypatch: pytest.MonkeyPatch
) -> None:
    # The claim in the comment at the send site, tested. A 16 MB video makes the
    # email take minutes; if the gather were a sequence, the text would land
    # after it. 150 ms stands in for the two and a half minutes.
    with_contacts(svc, monkeypatch, Contact("c1", "a@example.com", "01712345678"))
    email_ended = stub_email(monkeypatch, ok=True, delay=0.15)
    sms_ended = stub_sms(monkeypatch, SmsResult(attempted=1, sent=1))

    await trigger(svc)

    assert sms_ended and email_ended
    assert sms_ended[0] < email_ended[0], "the SMS waited for the email to finish"


# ---------------------------------------------------------------------------
# One channel down
# ---------------------------------------------------------------------------


async def test_an_sos_whose_email_failed_but_whose_texts_went_is_a_sent_alert(
    svc: SOSService, monkeypatch: pytest.MonkeyPatch
) -> None:
    # Before the second channel existed, `success` meant "the email went", and
    # keeping that definition would now report a delivered alert as a failure --
    # and send the user to a sheet reading "Alert not sent" while their sister's
    # phone was ringing.
    with_contacts(svc, monkeypatch, Contact("c1", "a@example.com", "01712345678"))
    stub_email(monkeypatch, ok=False)
    stub_sms(monkeypatch, SmsResult(attempted=1, sent=1))

    result = await trigger(svc)

    assert result["success"] is True
    # ...and it does not inherit the email's recipient count, because nobody was
    # in fact emailed.
    assert result["contacts_notified"] == 0
    assert result["message"] == "Emergency contacts texted. The email could not be sent."


async def test_an_sos_whose_texts_failed_says_so_without_calling_itself_a_failure(
    svc: SOSService, monkeypatch: pytest.MonkeyPatch
) -> None:
    with_contacts(svc, monkeypatch, Contact("c1", "a@example.com", "01712345678"))
    stub_email(monkeypatch, ok=True)
    stub_sms(
        monkeypatch,
        SmsResult(attempted=1, sent=0, failures=("The SMS account has run out of balance.",)),
    )

    result = await trigger(svc)

    assert result["success"] is True
    assert result["sms_sent"] == 0
    assert result["sms_attempted"] == 1
    assert "balance" in result["sms_error"]
    assert "could not be sent" in result["message"]


async def test_an_unconfigured_gateway_is_not_mentioned_in_the_headline(
    svc: SOSService, monkeypatch: pytest.MonkeyPatch
) -> None:
    # `attempted == 0` is "no API key on this server" or "no contact has a
    # textable number". Neither is something the person pressing the button can
    # act on in the next thirty seconds, so it travels in `sms_error` where the
    # screen can place it quietly -- not in the sentence under the tick.
    with_contacts(svc, monkeypatch, Contact("c1", "a@example.com", "01712345678"))
    stub_email(monkeypatch, ok=True)
    stub_sms(monkeypatch, SmsResult(failures=("SMS sending is not configured on the server.",)))

    result = await trigger(svc)

    assert result["message"] == "SOS alert sent successfully"
    assert result["sms_attempted"] == 0
    assert "not configured" in result["sms_error"]


async def test_both_channels_failing_is_still_a_failed_alert(
    svc: SOSService, monkeypatch: pytest.MonkeyPatch
) -> None:
    with_contacts(svc, monkeypatch, Contact("c1", "a@example.com", "01712345678"))
    stub_email(monkeypatch, ok=False)
    stub_sms(monkeypatch, SmsResult(attempted=1, sent=0, failures=("gateway down",)))

    result = await trigger(svc)

    assert result["success"] is False
    assert result["message"] == "Failed to send SOS alert"


async def test_one_transport_raising_does_not_discard_the_other(
    svc: SOSService, monkeypatch: pytest.MonkeyPatch
) -> None:
    # The reason `gather` is called with `return_exceptions=True`. Without it, an
    # unexpected raise inside the email path would propagate out of the gather,
    # be caught by the outer handler, and throw away a set of text messages that
    # had already been delivered -- reporting a failure for an alert that went.
    with_contacts(svc, monkeypatch, Contact("c1", "a@example.com", "01712345678"))

    async def _boom(**kwargs):
        raise RuntimeError("SMTP exploded")

    monkeypatch.setattr(module.email_service, "send_sos_alert", _boom)
    stub_sms(monkeypatch, SmsResult(attempted=1, sent=1))

    result = await trigger(svc)

    assert result["success"] is True
    assert result["sms_sent"] == 1


# ---------------------------------------------------------------------------
# Nobody to reach
# ---------------------------------------------------------------------------


async def test_no_contacts_at_all_is_refused_before_either_transport_is_called(
    svc: SOSService, monkeypatch: pytest.MonkeyPatch
) -> None:
    with_contacts(svc, monkeypatch)
    email_ended = stub_email(monkeypatch, ok=True)
    sms_ended = stub_sms(monkeypatch, SmsResult(attempted=1, sent=1))

    result = await trigger(svc)

    assert result["success"] is False
    assert "Add a contact" in result["message"]
    assert not email_ended and not sms_ended


async def test_a_contact_with_a_number_and_no_email_is_still_reachable(
    svc: SOSService, monkeypatch: pytest.MonkeyPatch
) -> None:
    # The refusal above used to be gated on the email list alone. With a second
    # channel that turns a sendable alert into a failure, so it now asks about
    # both -- and the email half is skipped rather than handed an empty
    # recipient list, which `email_service._address` would address to Meridian's
    # own inbox and report as delivered.
    with_contacts(svc, monkeypatch, Contact("c1", "", "01712345678"))
    email_ended = stub_email(monkeypatch, ok=True)
    stub_sms(monkeypatch, SmsResult(attempted=1, sent=1))

    result = await trigger(svc)

    assert result["success"] is True
    assert result["contacts_notified"] == 0
    assert not email_ended, "an email was sent with no recipients"


# ---------------------------------------------------------------------------
# The audit row
# ---------------------------------------------------------------------------


async def test_the_incident_row_records_each_channel_separately(
    svc: SOSService, monkeypatch: pytest.MonkeyPatch
) -> None:
    # `delivered` is now an OR of two channels, so on its own it can no longer
    # answer "did the text go?" -- which is exactly what the history screen is
    # for.
    with_contacts(svc, monkeypatch, Contact("c1", "a@example.com", "01712345678"))
    stub_email(monkeypatch, ok=False)
    stub_sms(monkeypatch, SmsResult(attempted=2, sent=1))

    await trigger(svc)

    recorded = svc.recorded  # type: ignore[attr-defined]
    assert recorded["delivered"] is True
    assert recorded["email_delivered"] is False
    assert recorded["sms_attempted"] == 2
    assert recorded["sms_sent"] == 1


# ---------------------------------------------------------------------------
# The sentence the device shows
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "email_ok, sms, expected",
    [
        (True, SmsResult(attempted=2, sent=2), "SOS alert sent successfully"),
        (True, SmsResult(), "SOS alert sent successfully"),
        (
            True,
            SmsResult(attempted=2, sent=0, failures=("x",)),
            "Emergency contacts emailed. The text message could not be sent.",
        ),
        (
            False,
            SmsResult(attempted=1, sent=1),
            "Emergency contacts texted. The email could not be sent.",
        ),
        (False, SmsResult(), "Failed to send SOS alert"),
    ],
)
def test_the_outcome_sentence_matches_what_actually_happened(
    email_ok: bool, sms: SmsResult, expected: str
) -> None:
    assert module._outcome_message(email_ok, sms) == expected


def test_settle_turns_a_raise_into_that_channels_failure_and_nothing_else() -> None:
    email_ok, sms = SOSService._settle([RuntimeError("smtp"), SmsResult(attempted=1, sent=1)])
    assert email_ok is False
    assert sms.sent == 1

    email_ok, sms = SOSService._settle([True, RuntimeError("gateway")])
    assert email_ok is True
    assert sms.sent == 0
    assert sms.failures
