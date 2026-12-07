"""
Bugs found in the live test on 30 Nov 2026.

No database, no network, no email: everything outside the code under test is a
fake, so nothing is ever sent.

What must hold:
- SOS History times are sent as UTC. Sent without a zone, 5:09 PM in Dhaka
  showed as 11:09 AM;
- the SOS answer names the police station that was emailed;
- the station's inbox is never counted as a contact;
- a number that already has the plan (E1351) gets advice that works, with the
  price, and is never linked to anyone.
"""
from __future__ import annotations

import asyncio
import json
import logging
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from typing import Any

import pytest

from app.api.v1.endpoints import sos as sos_endpoint
from app.applink import messages, service, store
from app.applink.client import ApplinkError
from app.core.config import settings
from app.services import sos_service as sos_module

STATION = {"name": "Test Police Station", "email": "station@example.test", "distance_km": 1.0}


# ------------------------------------------------------------- SOS History


def _row(**changes: Any) -> SimpleNamespace:
    row = dict(
        id="i1",
        timestamp=datetime(2026, 11, 30, 11, 9, 34),  # as the column returns it: UTC, no zone
        lat=23.8,
        lon=90.4,
        status="active",
        voice_activated=False,
        contacts_notified=None,
    )
    return SimpleNamespace(**{**row, **changes})


def test_history_time_is_sent_as_utc() -> None:
    entry = sos_endpoint._entry(_row())
    sent = json.loads(entry.model_dump_json())["timestamp"]
    read_by_app = datetime.fromisoformat(sent.replace("Z", "+00:00"))
    assert read_by_app.utcoffset() == timedelta(0), sent
    dhaka = read_by_app.astimezone(timezone(timedelta(hours=6)))
    assert (dhaka.hour, dhaka.minute) == (17, 9)


def test_a_time_that_has_a_zone_is_not_moved() -> None:
    at = datetime(2026, 11, 30, 17, 9, tzinfo=timezone(timedelta(hours=6)))
    assert sos_endpoint._entry(_row(timestamp=at)).timestamp == at


@pytest.mark.parametrize(
    ("blob", "shown"),
    [
        # New rows say how many contacts there were.
        ({"contact_ids": ["a", "b", "c"], "recipient_count": 4, "contact_count": 3}, 3),
        ({"contact_ids": ["a"], "recipient_count": 1, "contact_count": 0}, 0),
        # Older rows: today's real case, 3 contacts and the station.
        ({"contact_ids": ["a", "b", "c"], "recipient_count": 4, "police_station_count": 1}, 3),
        # Older row where the station's inbox is also a contact's: still 3, not 2.
        ({"contact_ids": ["a", "b", "c"], "recipient_count": 3, "police_station_count": 1}, 3),
        # Only the station was emailed.
        ({"contact_ids": [], "recipient_count": 1, "police_station_count": 1}, 0),
        # Nothing to cap it with, so the total stands.
        ({"recipient_count": 2}, 2),
        ({}, 0),
    ],
)
def test_history_counts_contacts_only(blob: dict[str, Any], shown: int) -> None:
    entry = sos_endpoint._entry(_row(contacts_notified=json.dumps(blob)))
    assert entry.recipient_count == shown


def test_history_still_shows_unreadable_rows() -> None:
    for blob in (None, "not json", "[1, 2]"):
        assert sos_endpoint._entry(_row(contacts_notified=blob)).recipient_count == 0


# ---------------------------------------------------------- sending an SOS


def _trigger(
    monkeypatch: pytest.MonkeyPatch,
    *,
    emails: list[str | None],
    station: dict[str, Any] | None,
    sent_ok: bool = True,
) -> tuple[dict[str, Any], dict[str, Any], list[str]]:
    """Run the real `trigger_sos_alert` with everything around it faked."""
    sos = sos_module.sos_service
    recorded: dict[str, Any] = {}
    mailed: list[str] = []

    async def contacts(user_id: str, db: Any) -> list[SimpleNamespace]:
        return [SimpleNamespace(id=f"c{i}", email=e) for i, e in enumerate(emails)]

    async def send(*, to_emails: list[str], **_: Any) -> bool:
        mailed.extend(to_emails)
        return sent_ok

    async def record(**fields: Any) -> str:
        recorded.update(fields)
        return "incident-1"

    monkeypatch.setattr(sos, "_get_emergency_contacts", contacts)
    monkeypatch.setattr(sos, "_nearest_police_station", lambda lat, lon: station)
    monkeypatch.setattr(sos, "_record_incident", record)
    monkeypatch.setattr(sos_module.email_service, "send_sos_alert", send)
    result = asyncio.run(
        sos.trigger_sos_alert(
            user_id="u1",
            user_name="Test",
            location={"latitude": 23.8, "longitude": 90.4},
            video_file=None,
            db=None,
        )
    )
    return result, recorded, mailed


def test_station_is_emailed_but_not_counted_as_a_contact(monkeypatch: pytest.MonkeyPatch) -> None:
    emails = ["a@example.test", "b@example.test", "c@example.test"]
    result, recorded, mailed = _trigger(monkeypatch, emails=emails, station=STATION)
    assert sorted(mailed) == sorted([*emails, STATION["email"]])
    assert result["contacts_notified"] == 3
    assert result["police_station"] == STATION["name"]
    assert recorded["contact_count"] == 3
    assert recorded["recipient_count"] == 4  # every address, for the audit record
    assert recorded["police_station_count"] == 1


def test_an_inbox_shared_by_the_station_and_a_contact(monkeypatch: pytest.MonkeyPatch) -> None:
    emails = ["a@example.test", STATION["email"]]
    result, recorded, mailed = _trigger(monkeypatch, emails=emails, station=STATION)
    assert len(mailed) == 2  # one email per address
    assert result["contacts_notified"] == 2
    assert recorded["recipient_count"] == 2


def test_only_the_station_was_emailed(monkeypatch: pytest.MonkeyPatch) -> None:
    result, recorded, mailed = _trigger(monkeypatch, emails=[None], station=STATION)
    assert mailed == [STATION["email"]]
    assert result["success"] and result["contacts_notified"] == 0
    assert result["police_station"] == STATION["name"]
    assert recorded["contact_count"] == 0


def test_no_station_and_a_failed_email(monkeypatch: pytest.MonkeyPatch) -> None:
    result, _, _ = _trigger(monkeypatch, emails=["a@example.test"], station=None)
    assert result["contacts_notified"] == 1 and result["police_station"] is None
    result, _, _ = _trigger(
        monkeypatch, emails=["a@example.test"], station=STATION, sent_ok=False
    )
    assert not result["success"] and result["contacts_notified"] == 0


def test_the_count_is_saved_with_the_incident() -> None:
    """The real `_record_incident`, with a fake session that keeps the row."""
    saved: list[Any] = []

    class Db:
        def add(self, row: Any) -> None:
            saved.append(row)

        async def commit(self) -> None: ...

        async def refresh(self, row: Any) -> None: ...

        async def rollback(self) -> None: ...

    asyncio.run(
        sos_module.sos_service._record_incident(
            db=Db(),
            user_id="00000000-0000-0000-0000-000000000001",
            location={"latitude": 23.8, "longitude": 90.4},
            contact_ids=["a", "b", "c"],
            recipient_count=4,
            contact_count=3,
            police_station_count=1,
            delivered=True,
            video_attached=False,
        )
    )
    blob = json.loads(saved[0].contacts_notified)
    assert (blob["contact_count"], blob["recipient_count"]) == (3, 4)


@pytest.mark.parametrize("station", ["Test Police Station", None])
def test_sos_answer_names_the_station(
    monkeypatch: pytest.MonkeyPatch, station: str | None
) -> None:
    async def trigger(**_: Any) -> dict[str, Any]:
        return {
            "success": True,
            "message": "ok",
            "contacts_notified": 3,
            "police_station": station,
            "incident_id": "incident-1",
        }

    async def name(*_: Any) -> str:
        return "Test"

    texted: list[dict[str, Any]] = []
    monkeypatch.setattr(sos_endpoint.sos_service, "trigger_sos_alert", trigger)
    monkeypatch.setattr(sos_endpoint, "_display_name", name)
    monkeypatch.setattr(
        sos_endpoint.applink_service, "spawn_sos_texts", lambda **k: texted.append(k)
    )
    answer = asyncio.run(
        sos_endpoint.trigger_sos(
            latitude=23.8,
            longitude=90.4,
            video=None,
            voice_activated=False,
            db=None,
            current_user={"user_id": "u1", "email": "t@example.test"},
        )
    )
    assert "police_station" in answer and answer["police_station"] == station
    assert answer["contacts_notified"] == 3
    assert len(texted) == 1  # the SMS half still goes out, once


# ------------------------------------ a number that already has the plan


def _ask_for_code(
    monkeypatch: pytest.MonkeyPatch, code: str, detail: str = ""
) -> tuple[service.SafetyNetError, list[str]]:
    """Ask for a code when Applink answers with `code`. Also returns any writes."""
    writes: list[str] = []

    class Client:
        async def __aenter__(self) -> "Client":
            return self

        async def __aexit__(self, *_: object) -> None:
            return None

        async def request_otp(self, address: str) -> str:
            raise ApplinkError(code, detail)

    class Db:
        async def commit(self) -> None:
            writes.append("commit")

    async def nobody(db: Any, user_id: str) -> None:
        return None

    def write(name: str) -> Any:
        async def call(*_: Any, **__: Any) -> None:
            writes.append(name)

        return call

    monkeypatch.setattr(service, "_require_configured", lambda: None)
    monkeypatch.setattr(service, "ApplinkClient", Client)
    monkeypatch.setattr(store, "get_subscriber", nobody)
    for name in ("start_otp", "mark_verified", "set_status_by_address", "resume_contact_links"):
        monkeypatch.setattr(store, name, write(name))
    with pytest.raises(service.SafetyNetError) as problem:
        asyncio.run(service.request_code(Db(), "u1", "01900000155"))
    return problem.value, writes


def test_already_subscribed_gets_advice_that_works(monkeypatch: pytest.MonkeyPatch) -> None:
    problem, writes = _ask_for_code(monkeypatch, "E1351", "user already registered")
    assert problem.status == 409
    assert problem.message == messages.otp_already_registered()
    assert "in a minute" not in problem.message  # waiting doesn't help
    assert messages.stop_cmd() in problem.message
    assert "wait for the confirmation" in problem.message
    assert settings.APPLINK_PRICE in problem.message
    assert "stay off" in problem.message
    assert "free" not in problem.message.lower()
    # The code doesn't prove whose number it is, so nothing may be saved.
    assert writes == []


def test_other_failures_still_say_try_again(monkeypatch: pytest.MonkeyPatch) -> None:
    for code in ("E1603", "TRANSPORT", "E9999"):
        problem, writes = _ask_for_code(monkeypatch, code)
        assert problem.status == 502 and "Try again in a minute" in problem.message
        assert writes == []


def test_applinks_reason_is_logged_without_numbers(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    with caplog.at_level(logging.WARNING, logger=service.logger.name):
        _ask_for_code(
            monkeypatch, "E1351", "user already registered tel:MDsecretid 8801900000155"
        )
    assert "E1351 (user already registered *** ***)" in caplog.text
    assert "MDsecretid" not in caplog.text
    assert "1900000155" not in caplog.text


def test_the_logged_reason_is_short_and_never_blank() -> None:
    assert service._safe_detail("") == "no detail"
    assert len(service._safe_detail("word " * 200)) <= 120
