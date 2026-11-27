"""
SMS Safety Net with two Applink apps: Meridian (paid, the traveller's) and
MeriAlert (free, emergency contacts'). No database, no network.

What must hold:
- each app's calls carry that app's own credentials;
- without MeriAlert configured, contacts fall back to the main app;
- each app's callbacks accept only that app's id and hand the work on tagged
  with the right app;
- MeriAlert texts are read with the `mguard` keyword.
"""
from __future__ import annotations

import json

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.applink import client as client_module
from app.applink import commands, messages
from app.applink.client import ALERTS, MAIN, ApplinkClient, contacts_app, credentials
from app.core.config import settings


@pytest.fixture
def two_apps(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "APPLINK_APP_ID", "APP_MAIN")
    monkeypatch.setattr(settings, "APPLINK_PASSWORD", "main-secret")
    monkeypatch.setattr(settings, "APPLINK_ALERTS_APP_ID", "APP_ALERTS")
    monkeypatch.setattr(settings, "APPLINK_ALERTS_PASSWORD", "alerts-secret")
    monkeypatch.setattr(settings, "APPLINK_ALERTS_KEYWORD", "mguard")


@pytest.fixture
def main_only(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "APPLINK_APP_ID", "APP_MAIN")
    monkeypatch.setattr(settings, "APPLINK_PASSWORD", "main-secret")
    monkeypatch.setattr(settings, "APPLINK_ALERTS_APP_ID", "")
    monkeypatch.setattr(settings, "APPLINK_ALERTS_PASSWORD", "")


# ------------------------------------------------------------ credentials


def test_each_app_has_its_own_credentials(two_apps) -> None:
    assert credentials(MAIN) == ("APP_MAIN", "main-secret")
    assert credentials(ALERTS) == ("APP_ALERTS", "alerts-secret")
    assert contacts_app() == ALERTS


def test_contacts_fall_back_to_the_main_app(main_only) -> None:
    assert contacts_app() == MAIN
    assert "MERIDIAN JOIN 482913" in messages.invite(traveller="Rina", code="482913")
    assert "Contacts: MERIDIAN JOIN code." in messages.help_text()


def test_help_points_contacts_at_the_free_app(two_apps) -> None:
    assert "START mguard" in messages.help_text()
    assert "START mguard" in messages.invite(traveller="Rina", code="482913")


async def test_alerts_client_sends_the_alerts_credentials(two_apps) -> None:
    seen: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen.update(json.loads(request.content))
        return httpx.Response(200, json={"statusCode": "S1000", "requestId": "r1",
                                          "destinationResponses": [{"statusCode": "S1000"}]})

    async with ApplinkClient(app=ALERTS, base_url="http://applink.test",
                             transport=httpx.MockTransport(handler)) as c:
        assert c.app == ALERTS
        await c.send_sms("tel:MDxyz", "hi")
    assert seen["applicationId"] == "APP_ALERTS"
    assert seen["password"] == "alerts-secret"


# --------------------------------------------------------------- commands


@pytest.mark.parametrize(
    "text,kind,arg",
    [
        ("mguard join 482913", "join", "482913"),
        ("MGUARD JOIN 482913", "join", "482913"),
        ("Mguard 482913", "join", "482913"),
        ("482913", "join", "482913"),
        ("mguard stop", "stop", ""),
        ("mguard sos", "sos", ""),
        ("mguard hello", "help", ""),
    ],
)
def test_alerts_texts_parse_with_the_mguard_keyword(text: str, kind: str, arg: str) -> None:
    assert commands.parse(text, "mguard") == commands.Command(kind, arg)


# -------------------------------------------------------------- callbacks


@pytest.fixture
def api(two_apps, monkeypatch: pytest.MonkeyPatch):
    from app.api.v1.endpoints import applink as endpoints

    calls: list[tuple[str, dict, str | None]] = []

    async def incoming(body, app=MAIN):
        calls.append(("mo", body, app))

    async def notice(body, app=MAIN):
        calls.append(("notice", body, app))

    async def report(body):
        calls.append(("report", body, None))

    monkeypatch.setattr(endpoints.service, "handle_incoming_text", incoming)
    monkeypatch.setattr(endpoints.service, "handle_subscription_notice", notice)
    monkeypatch.setattr(endpoints.service, "handle_delivery_report", report)
    app = FastAPI()
    app.include_router(endpoints.router, prefix="/applink")
    return TestClient(app), calls


ACK = {"statusCode": "S1000", "statusDetail": "Success"}


def test_alerts_text_is_handled_as_alerts(api) -> None:
    http, calls = api
    r = http.post("/applink/alerts/sms/receive",
                  json={"applicationId": "APP_ALERTS", "sourceAddress": "tel:MDa", "message": "mguard join 1"})
    assert r.json() == ACK
    assert calls == [("mo", calls[0][1], ALERTS)]


def test_main_text_is_handled_as_main(api) -> None:
    http, calls = api
    http.post("/applink/sms/receive",
              json={"applicationId": "APP_MAIN", "sourceAddress": "tel:MDa", "message": "meridian sos"})
    assert [c[2] for c in calls] == [MAIN]


@pytest.mark.parametrize(
    "path,app_id",
    [("/applink/alerts/sms/receive", "APP_MAIN"), ("/applink/sms/receive", "APP_ALERTS")],
)
def test_a_text_for_the_other_app_is_dropped(api, path: str, app_id: str) -> None:
    http, calls = api
    r = http.post(path, json={"applicationId": app_id, "sourceAddress": "tel:MDa", "message": "x"})
    assert r.json() == ACK  # always ACK, or Applink keeps resending
    assert calls == []


def test_alerts_notice_without_password_is_accepted(api) -> None:
    http, calls = api
    http.post("/applink/alerts/subscription/notify",
              json={"applicationId": "APP_ALERTS", "subscriberId": "tel:MDa", "status": "UNREGISTERED"})
    assert [(c[0], c[2]) for c in calls] == [("notice", ALERTS)]


def test_alerts_notice_with_the_wrong_password_is_dropped(api) -> None:
    http, calls = api
    http.post("/applink/alerts/subscription/notify",
              json={"applicationId": "APP_ALERTS", "password": "main-secret",
                    "subscriberId": "tel:MDa", "status": "UNREGISTERED"})
    assert calls == []


def test_alerts_callbacks_are_off_without_credentials(main_only, monkeypatch) -> None:
    from app.api.v1.endpoints import applink as endpoints

    called = []

    async def incoming(body, app=MAIN):
        called.append(app)

    monkeypatch.setattr(endpoints.service, "handle_incoming_text", incoming)
    app = FastAPI()
    app.include_router(endpoints.router, prefix="/applink")
    r = TestClient(app).post("/applink/alerts/sms/receive",
                             json={"applicationId": "", "sourceAddress": "tel:MDa", "message": "x"})
    assert r.json() == ACK and called == []


def test_alerts_report_reaches_the_shared_handler(api) -> None:
    http, calls = api
    http.post("/applink/alerts/sms/report", json={"requestId": "r1", "deliveryStatus": "DELIVERED"})
    assert [c[0] for c in calls] == ["report"]


def test_client_module_exports_the_app_names() -> None:
    assert (client_module.MAIN, client_module.ALERTS) == ("main", "alerts")
