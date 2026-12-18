"""
SMS Safety Net: one paid plan for travellers and emergency contacts.

No database, no network: the store and the Applink client are fakes that record
what the service did, and the few rules that live in SQL are checked on the
statements themselves.

What must hold:
- nobody is asked to subscribe before they have seen the price, and nothing is
  called free (live test, 30 Nov: a "free" plan charged Tk 1.39 a day);
- the join steps include Applink's "reply A", before the code;
- when a number's plan ends, however it ends, its contact alerts go off too;
- `meridian stop` always cancels the plan, for a contact as well as a traveller;
- no text ever subscribes anyone;
- links made through the dropped second app are never texted or turned back on.
"""
from __future__ import annotations

from datetime import datetime, timezone
from types import SimpleNamespace
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.applink import messages, service, store
from app.applink.client import ApplinkError, SendResult, Verified
from app.core.config import settings

ADDRESS = "tel:MDabcW5r"
TRAVELLER = "user-traveller"  # owns the plan on ADDRESS, when there is one
PROTECTED = "user-protected"  # has ADDRESS as their emergency contact


# ------------------------------------------------------------------- fakes


class FakeDb:
    async def __aenter__(self) -> "FakeDb":
        return self

    async def __aexit__(self, *_: object) -> None:
        return None

    async def commit(self) -> None: ...

    async def rollback(self) -> None: ...


class World:
    """What the store holds, and everything the service did, in order."""

    def __init__(self) -> None:
        self.sub: store.Subscriber | None = None
        self.link: str | None = None  # this number's contact link: active / stopped
        self.unsubscribe_error: str | None = None
        self.charging_info: dict[str, Any] = {}
        self.did: list[tuple[str, Any]] = []

    @property
    def sent(self) -> list[str]:
        return [body for what, body in self.did if what == "sms"]

    @property
    def subscription_calls(self) -> list[bool]:
        return [subscribe for what, subscribe in self.did if what == "set_subscription"]

    def has_plan(self, status: str = "REGISTERED") -> None:
        self.sub = store.Subscriber(
            user_id=TRAVELLER, subscriber_id=ADDRESS, status=status, number_hint="155",
            otp_reference=None, otp_requested_at=None, otp_attempts=0,
        )


@pytest.fixture
def world(monkeypatch: pytest.MonkeyPatch) -> World:
    w = World()

    class FakeClient:
        def __init__(self, **_: object) -> None: ...

        async def __aenter__(self) -> "FakeClient":
            return self

        async def __aexit__(self, *_: object) -> None:
            return None

        async def send_sms(self, address: str, body: str) -> SendResult:
            w.did.append(("sms", body))
            return SendResult(request_id="r1", status_code="S1000", ok=True)

        async def set_subscription(self, address: str, *, subscribe: bool) -> str:
            assert address == ADDRESS
            w.did.append(("set_subscription", subscribe))
            if w.unsubscribe_error:
                raise ApplinkError(w.unsubscribe_error)
            return "REGISTERED" if subscribe else "UNREGISTERED"

        async def verify_otp(self, reference: str, otp: str) -> Verified:
            return Verified(subscriber_id=ADDRESS, subscription_status="REGISTERED")

        async def _post(self, path: str, body: dict[str, Any]) -> dict[str, Any]:
            assert path == "/subscription/getSubscriberChargingInfo"
            return w.charging_info

    async def first_time_seen(db, request_id):
        return True

    async def subscriber_by_address(db, address):
        return w.sub if w.sub and w.sub.subscriber_id == address else None

    async def get_subscriber(db, user_id):
        return w.sub

    async def set_status_by_address(db, address, status):
        if w.sub and w.sub.subscriber_id == address:
            w.has_plan(status)
            return TRAVELLER
        return None

    async def mark_verified(db, user_id, *, subscriber_id, status):
        w.has_plan(status)

    async def stop_contact_links(db, address):
        if address == ADDRESS and w.link == "active":
            w.link = "stopped"
            return [PROTECTED]
        return []

    async def resume_contact_links(db, address):
        if address == ADDRESS and w.link == "stopped":
            w.link = "active"
            return [PROTECTED]
        return []

    async def traveller_name(db, user_id):
        return "Rina"

    async def contact_statuses(db, user_id):
        return []

    async def log_sms(db, **row):
        assert "app" not in row

    for fake in (
        first_time_seen, subscriber_by_address, get_subscriber, set_status_by_address,
        mark_verified, stop_contact_links, resume_contact_links, traveller_name,
        contact_statuses, log_sms,
    ):
        monkeypatch.setattr(store, fake.__name__, fake)
    monkeypatch.setattr(service, "ApplinkClient", FakeClient)
    monkeypatch.setattr(service, "AsyncSessionLocal", FakeDb)
    monkeypatch.setattr(settings, "APPLINK_APP_ID", "APP_MAIN")
    monkeypatch.setattr(settings, "APPLINK_PASSWORD", "main-secret")
    monkeypatch.setattr(settings, "APPLINK_KEYWORD", "meridian")
    monkeypatch.setattr(settings, "APPLINK_SHORT_CODE", "21213")
    monkeypatch.setattr(settings, "APPLINK_PRICE", "Tk 1.39 a day incl. tax")
    return w


async def _text(message: str) -> None:
    await service.handle_incoming_text(
        {"sourceAddress": ADDRESS, "requestId": "r-in", "message": message}
    )


async def _notice(status: str, address: str = ADDRESS) -> None:
    await service.handle_subscription_notice({"subscriberId": address, "status": status})


# ---------------------------------------------------- price before consent


def test_invite_states_the_price_and_how_to_stop_before_any_step(world: World) -> None:
    text = messages.invite(traveller="Rina", code="482913")
    first_step = text.index("START meridian to 21213")
    assert text.index("Tk 1.39 a day incl. tax") < first_step
    assert text.index("Renews daily") < first_step
    assert text.index("STOP meridian to 21213") < first_step
    assert text.index("If you agree") < first_step


def test_invite_puts_start_then_a_then_the_code(world: World) -> None:
    # Applink answers a non-subscriber's text itself, so the code must come last.
    text = messages.invite(traveller="Rina", code="482913")
    start = text.index("1. Text START meridian to 21213")
    reply_a = text.index("2. Reply A")
    join = text.index("3. Text meridian join 482913 to 21213")
    assert start < reply_a < join
    assert "Only do step 3" in text  # already subscribed: don't sign up twice


def test_invite_uses_the_configured_price(world: World, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "APPLINK_PRICE", "Tk 2.78 a day incl. tax")
    text = messages.invite(traveller="Rina", code="482913")
    assert "Tk 2.78 a day incl. tax" in text and "1.39" not in text


def test_nothing_we_say_is_free_or_mentions_the_dropped_app(world: World) -> None:
    for text in (
        messages.invite(traveller="Rina", code="482913"),
        messages.join_confirmed(traveller="Rina"),
        messages.join_failed(),
        messages.help_text(),
        messages.how_to_start(),
        messages.stop_failed(),
        messages.not_linked(),
        messages.contact_stopped(travellers=["Rina"]),
    ):
        assert "free" not in text.lower(), text
        assert "mguard" not in text.lower(), text
        assert "Meridian Alerts" not in text, text


async def test_the_app_is_given_the_price_and_no_second_app(world: World) -> None:
    result = await service.status(FakeDb(), TRAVELLER)
    assert result["price"] == "Tk 1.39 a day incl. tax"
    assert result["keyword"] == "MERIDIAN"
    assert not [key for key in result if key.startswith("contacts_")]


# ------------------------------------- a plan ending ends contact alerts too


@pytest.mark.parametrize("status", ["UNREGISTERED", "UNREGISTERED.", "TEMPORARY_BLOCKED"])
async def test_notice_turns_off_alerts_for_someone_who_is_only_a_contact(
    world: World, status: str
) -> None:
    # STOP meridian is handled by Applink: this notice is all we hear of it.
    world.link = "active"
    await _notice(status)
    assert world.link == "stopped"


async def test_notice_ends_both_roles_on_one_number(world: World) -> None:
    world.has_plan()
    world.link = "active"
    await _notice("UNREGISTERED")
    assert world.sub is not None and world.sub.status == "UNREGISTERED"
    assert world.link == "stopped"


async def test_alerts_come_back_when_the_plan_does(world: World) -> None:
    # One day of low balance must not end a contact's alerts for good.
    world.link = "active"
    await _notice("TEMPORARY_BLOCKED")
    await _notice("REGISTERED")
    assert world.link == "active"


@pytest.mark.parametrize("status", ["REG_PENDING", "INITIAL", "something new", ""])
async def test_other_statuses_leave_alerts_alone(world: World, status: str) -> None:
    world.link = "active"
    await _notice(status)
    assert world.link == "active"


async def test_a_first_start_and_a_strangers_stop_change_nothing(world: World) -> None:
    await _notice("REGISTERED")  # we don't know who they are until they join
    assert world.link is None and world.sub is None
    world.link = "active"
    await _notice("UNREGISTERED", address="tel:MDsomeoneelse")
    assert world.link == "active"


async def test_turning_the_plan_off_in_the_app_ends_alerts(world: World) -> None:
    world.has_plan()
    world.link = "active"
    result = await service.turn_off(FakeDb(), TRAVELLER)
    assert world.subscription_calls == [False]
    assert result["status"] == "OFF" and world.link == "stopped"


async def test_a_failed_turn_off_changes_nothing(world: World) -> None:
    world.has_plan()
    world.link = "active"
    world.unsubscribe_error = "TRANSPORT"
    with pytest.raises(service.SafetyNetError):
        await service.turn_off(FakeDb(), TRAVELLER)
    assert world.sub is not None and world.sub.active and world.link == "active"


async def test_finding_out_from_applink_that_the_plan_ended_ends_alerts(world: World) -> None:
    world.has_plan()
    world.link = "active"
    world.charging_info = {"statusCode": "E1951"}  # the missed-notice case, 26 Nov
    result = await service.status(FakeDb(), TRAVELLER)
    assert result["status"] == "OFF" and world.link == "stopped"


async def test_turning_the_plan_on_by_code_brings_alerts_back(world: World) -> None:
    world.sub = store.Subscriber(
        user_id=TRAVELLER, subscriber_id=None, status="PENDING_OTP", number_hint="155",
        otp_reference="REF", otp_requested_at=datetime.now(timezone.utc), otp_attempts=0,
    )
    world.link = "stopped"
    world.charging_info = {
        "statusCode": "S1000", "destinationResponses": [{"subscriptionStatus": "REGISTERED"}],
    }
    result = await service.confirm_code(FakeDb(), TRAVELLER, "123456")
    assert result["status"] == "ON" and world.link == "active"


# --------------------------------------------------- texts: stop and start


async def test_stop_by_text_ends_the_charge_for_someone_who_is_only_a_contact(
    world: World,
) -> None:
    world.link = "active"
    await _text("meridian stop")
    assert world.subscription_calls == [False]
    assert world.link == "stopped"
    # The goodbye goes out first: after unsubscribing, we may not text them.
    assert [what for what, _ in world.did] == ["sms", "set_subscription"]
    assert "no longer get alerts for Rina" in world.sent[0]


async def test_stop_by_text_ends_both_roles(world: World) -> None:
    world.has_plan()
    world.link = "active"
    await _text("MERIDIAN STOP")
    assert world.subscription_calls == [False]
    assert world.sub is not None and world.sub.status == "UNREGISTERED"
    assert world.link == "stopped"


async def test_stop_by_text_works_without_any_link_or_account(world: World) -> None:
    # Signed up with START but never joined anyone: still paying, so still cancel.
    await _text("meridian stop")
    assert world.subscription_calls == [False]


async def test_a_failed_stop_says_they_may_still_be_charged(world: World) -> None:
    world.link = "active"
    world.unsubscribe_error = "E1603"
    await _text("meridian stop")
    assert "may still be charged" in world.sent[-1]
    assert "STOP meridian to 21213" in world.sent[-1]


@pytest.mark.parametrize("plan", [None, "REGISTERED", "UNREGISTERED"])
@pytest.mark.parametrize("link", [None, "active", "stopped"])
@pytest.mark.parametrize("message", ["meridian start", "meridian hello", "meridian join 000000"])
async def test_no_text_ever_subscribes_anyone(
    world: World, monkeypatch: pytest.MonkeyPatch, plan: str | None, link: str | None, message: str
) -> None:
    async def redeem_invite(db, code, address):
        return None

    monkeypatch.setattr(store, "redeem_invite", redeem_invite)
    monkeypatch.setattr(service, "_FAILED_JOINS", service.deque())
    if plan:
        world.has_plan(plan)
    world.link = link
    await _text(message)
    assert world.subscription_calls == []
    assert len(world.sent) == 1  # and everyone gets one answer


async def test_start_by_text_resumes_paused_alerts(world: World) -> None:
    world.link = "stopped"
    await _text("meridian start")
    assert world.link == "active"
    assert "you will get an SMS if Rina needs help" in world.sent[0]


async def test_start_by_text_with_nothing_to_resume_states_the_price(world: World) -> None:
    await _text("meridian start")
    assert "Tk 1.39 a day incl. tax" in world.sent[0]
    assert world.sent[0].index("Tk 1.39") < world.sent[0].index("START meridian")


async def test_join_goes_through_the_one_app(
    world: World, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def redeem_invite(db, code, address):
        assert (code, address) == ("482913", ADDRESS)
        return PROTECTED

    monkeypatch.setattr(store, "redeem_invite", redeem_invite)
    await _text("meridian join 482913")
    assert "STOP meridian to 21213" in world.sent[0]


# --------------------------------------------- the dropped app's leftovers


class RecordingDb:
    """Keeps each statement, and answers `rows` to whatever is asked."""

    def __init__(self, rows: list[Any] | None = None) -> None:
        self.sql: list[str] = []
        self._rows = rows or []

    async def execute(self, statement: Any, params: dict[str, Any] | None = None) -> Any:
        self.sql.append(" ".join(str(statement).split()))
        rows = self._rows
        return SimpleNamespace(
            all=lambda: rows,
            one_or_none=lambda: None,
            scalars=lambda: SimpleNamespace(all=lambda: [ADDRESS]),
            mappings=lambda: SimpleNamespace(all=lambda: []),
        )


async def test_only_links_made_through_meridian_are_texted() -> None:
    db = RecordingDb()
    await store.recipients(db, "u")
    await store.guardian_recipient(db, "j")
    assert len(db.sql) == 2
    assert all("l.app = 'main'" in sql for sql in db.sql)


@pytest.mark.parametrize("change", [store.stop_contact_links, store.resume_contact_links])
async def test_only_links_made_through_meridian_are_stopped_or_resumed(change) -> None:
    db = RecordingDb(rows=[(PROTECTED,)])
    assert await change(db, ADDRESS) == [PROTECTED]
    lookup, update = db.sql
    assert "where app = 'main'" in lookup
    assert "where app = 'main' and address = any(:addrs)" in update


async def test_joining_again_moves_an_old_link_to_meridian() -> None:
    db = RecordingDb()
    await store.redeem_invite(db, "482913", ADDRESS)
    assert "set address = :addr, app = 'main', status = 'active'" in db.sql[0]


async def test_an_old_link_is_never_shown_as_on() -> None:
    db = RecordingDb()
    await store.contact_statuses(db, "u")
    assert "when l.status = 'active' and l.app <> 'main' then 'stopped'" in db.sql[0]


async def test_inviting_again_keeps_only_a_meridian_link_active() -> None:
    db = RecordingDb()
    await store.create_invite(db, "u", "c")
    assert (
        "when applink_contact_links.status = 'active' and applink_contact_links.app = 'main' "
        "then 'active' else 'invited'"
    ) in db.sql[-1]


# --------------------------------------------------------------- callbacks


ACK = {"statusCode": "S1000", "statusDetail": "Success"}


@pytest.fixture
def api(world: World, monkeypatch: pytest.MonkeyPatch):
    from app.api.v1.endpoints import applink as endpoints

    calls: list[str] = []

    def record(name: str):
        async def handler(body: dict[str, Any]) -> None:
            assert "password" not in body
            calls.append(name)

        return handler

    monkeypatch.setattr(endpoints.service, "handle_incoming_text", record("text"))
    monkeypatch.setattr(endpoints.service, "handle_subscription_notice", record("notice"))
    monkeypatch.setattr(endpoints.service, "handle_delivery_report", record("report"))
    app = FastAPI()
    app.include_router(endpoints.router, prefix="/applink")
    return TestClient(app), calls


def test_meridian_callbacks_reach_their_handlers(api) -> None:
    http, calls = api
    for path, body in (
        ("sms/receive", {"applicationId": "APP_MAIN", "sourceAddress": ADDRESS, "message": "x"}),
        ("sms/report", {"requestId": "r1", "deliveryStatus": "DELIVERED"}),
        ("subscription/notify",
         {"applicationId": "APP_MAIN", "subscriberId": ADDRESS, "status": "REGISTERED"}),
    ):
        assert http.post(f"/applink/{path}", json=body).json() == ACK
    assert calls == ["text", "report", "notice"]


@pytest.mark.parametrize(
    "path,body",
    [
        ("sms/receive", {"applicationId": "APP_OTHER", "sourceAddress": ADDRESS, "message": "x"}),
        ("subscription/notify",
         {"applicationId": "APP_OTHER", "subscriberId": ADDRESS, "status": "UNREGISTERED"}),
        ("subscription/notify",
         {"applicationId": "APP_MAIN", "password": "wrong", "subscriberId": ADDRESS,
          "status": "UNREGISTERED"}),
    ],
)
def test_another_apps_or_forged_callbacks_are_acknowledged_and_dropped(
    api, path: str, body: dict[str, str]
) -> None:
    http, calls = api
    assert http.post(f"/applink/{path}", json=body).json() == ACK
    assert calls == []


@pytest.mark.parametrize("path", ["sms/receive", "sms/report", "subscription/notify"])
def test_the_dropped_apps_callbacks_are_gone(api, path: str) -> None:
    http, calls = api
    assert http.post(f"/applink/alerts/{path}", json={}).status_code == 404
    assert calls == []
