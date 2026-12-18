"""
Web push: the sender, the endpoints and the config switch. Phase 7 of the web build.

No network and no database: `pywebpush.webpush` is replaced, and the endpoint
tests override the dependencies and patch the store functions.
"""

from __future__ import annotations

import json
import sys
import types
from typing import Any
from uuid import uuid4

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.alerts import expo
from app.alerts.compose import PushMessage
from app.alerts.expo import NullPushTransport, PushReceipt
from app.alerts.policy import AlertCategory
from app.alerts.webpush import (
    RoutingTransport,
    WebPushTransport,
    build_payload,
    is_push_service_url,
    make_web_token,
    split_web_token,
)
from app.core.config import settings

ENDPOINT = "https://fcm.googleapis.com/fcm/send/abc123"
TOKEN = make_web_token(ENDPOINT, "p256dh-key-value", "auth-secret-value")


def message() -> PushMessage:
    return PushMessage(
        title="On your route now",
        body="Road blocked near Bangshal.",
        category=AlertCategory.CORRIDOR,
        data={"type": "risk_alert", "flagId": "f-1", "lat": 23.7, "lon": 90.4},
    )


class FakeWebPushException(Exception):
    def __init__(self, status: int | None) -> None:
        super().__init__(f"push failed {status}")
        self.response = types.SimpleNamespace(status_code=status) if status else None


@pytest.fixture
def fake_pywebpush(monkeypatch: pytest.MonkeyPatch):
    """A stand-in `pywebpush` module recording every call."""
    calls: list[dict[str, Any]] = []
    outcome: dict[str, Any] = {"status": 201}

    def webpush(**kwargs: Any) -> Any:
        calls.append(kwargs)
        status = outcome["status"]
        if isinstance(status, Exception):
            raise status
        return types.SimpleNamespace(status_code=status)

    module = types.ModuleType("pywebpush")
    module.webpush = webpush  # type: ignore[attr-defined]
    module.WebPushException = FakeWebPushException  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "pywebpush", module)
    return calls, outcome


# ---------------------------------------------------------------- tokens


def test_a_web_token_round_trips() -> None:
    assert split_web_token(TOKEN) == (ENDPOINT, "p256dh-key-value", "auth-secret-value")


@pytest.mark.parametrize("bad", ["ExponentPushToken[abc]", "webpush:only|two", "webpush:|a|b"])
def test_other_tokens_are_not_web_tokens(bad: str) -> None:
    with pytest.raises(ValueError):
        split_web_token(bad)


@pytest.mark.parametrize(
    "url,ok",
    [
        (ENDPOINT, True),
        ("https://updates.push.services.mozilla.com/wpush/v2/xyz", True),
        ("https://web.push.apple.com/QAbc", True),
        ("https://wns2-par02p.notify.windows.com/w/?token=x", True),
        ("http://fcm.googleapis.com/x", False),
        ("https://internal.example.com/hook", False),
        ("https://fcm.googleapis.com.evil.com/x", False),
        ("https://user:pw@fcm.googleapis.com/x", False),
        ("https://fcm.googleapis.com/x|y", False),
    ],
)
def test_only_real_push_services_are_accepted(url: str, ok: bool) -> None:
    assert is_push_service_url(url) is ok


# ---------------------------------------------------------------- payload


def test_payload_carries_the_text_and_data_for_the_service_worker() -> None:
    payload = build_payload(message())
    assert payload["title"] == "On your route now"
    assert payload["body"] == "Road blocked near Bangshal."
    assert payload["data"]["flagId"] == "f-1"
    assert payload["tag"] == "f-1"
    assert "actions" not in payload


def test_a_check_in_payload_has_the_answer_button() -> None:
    from app.journeys.checkin import compose_check_in

    payload = build_payload(compose_check_in(journey_id=uuid4()))
    assert payload["actions"] == [{"action": "journey_ok", "title": "I'm fine"}]
    assert payload["data"]["type"] == "journey_check_in"


# ---------------------------------------------------------------- sender


async def test_a_delivered_push_is_ok_and_signed_with_the_vapid_settings(fake_pywebpush) -> None:
    calls, _ = fake_pywebpush
    transport = WebPushTransport(private_key="priv", subject="mailto:ops@example.com")
    [receipt] = await transport.send([(TOKEN, message())])
    assert receipt.ok and not receipt.device_gone
    call = calls[0]
    assert call["subscription_info"] == {
        "endpoint": ENDPOINT,
        "keys": {"p256dh": "p256dh-key-value", "auth": "auth-secret-value"},
    }
    assert call["vapid_private_key"] == "priv"
    assert call["vapid_claims"] == {"sub": "mailto:ops@example.com"}
    assert json.loads(call["data"])["body"] == "Road blocked near Bangshal."
    assert call["ttl"] == 3600


@pytest.mark.parametrize("status", [404, 410])
async def test_a_dead_subscription_is_reported_and_dropped(fake_pywebpush, status: int) -> None:
    _, outcome = fake_pywebpush
    outcome["status"] = FakeWebPushException(status)
    dropped: list[str] = []

    async def on_gone(endpoints: list[str]) -> None:
        dropped.extend(endpoints)

    transport = WebPushTransport(private_key="p", subject="s", on_gone=on_gone)
    [receipt] = await transport.send([(TOKEN, message())])
    assert not receipt.ok and receipt.device_gone
    assert dropped == [ENDPOINT]


@pytest.mark.parametrize("status", [400, 401, 403, 413, 500, None])
async def test_our_own_mistakes_do_not_drop_the_subscription(fake_pywebpush, status) -> None:
    _, outcome = fake_pywebpush
    outcome["status"] = FakeWebPushException(status)
    dropped: list[str] = []

    async def on_gone(endpoints: list[str]) -> None:
        dropped.extend(endpoints)

    transport = WebPushTransport(private_key="p", subject="s", on_gone=on_gone)
    [receipt] = await transport.send([(TOKEN, message())])
    assert not receipt.ok and not receipt.device_gone
    assert dropped == []


async def test_a_failing_cleanup_does_not_fail_the_send(fake_pywebpush) -> None:
    _, outcome = fake_pywebpush
    outcome["status"] = FakeWebPushException(410)

    async def on_gone(endpoints: list[str]) -> None:
        raise RuntimeError("db down")

    [receipt] = await WebPushTransport(private_key="p", subject="s", on_gone=on_gone).send(
        [(TOKEN, message())]
    )
    assert receipt.device_gone


async def test_a_malformed_token_is_a_failed_receipt_not_a_crash(fake_pywebpush) -> None:
    [receipt] = await WebPushTransport(private_key="p", subject="s").send(
        [("webpush:broken", message())]
    )
    assert not receipt.ok and not receipt.device_gone


# ---------------------------------------------------------------- routing


class Recorder:
    def __init__(self, label: str) -> None:
        self.label = label
        self.seen: list[str] = []

    async def send(self, messages: list[tuple[str, PushMessage]]) -> list[PushReceipt]:
        self.seen.extend(token for token, _ in messages)
        return [PushReceipt(token=token, ok=True, receipt_id=self.label) for token, _ in messages]


async def test_routing_splits_by_token_and_keeps_input_order() -> None:
    expo_side, web_side = Recorder("expo"), Recorder("web")
    router = RoutingTransport(expo_side, web_side)
    receipts = await router.send(
        [("ExponentPushToken[a]", message()), (TOKEN, message()), ("ExponentPushToken[b]", message())]
    )
    assert [r.token for r in receipts] == ["ExponentPushToken[a]", TOKEN, "ExponentPushToken[b]"]
    assert [r.receipt_id for r in receipts] == ["expo", "web", "expo"]
    assert web_side.seen == [TOKEN]


# ---------------------------------------------------------------- config on / off


def _set_keys(monkeypatch: pytest.MonkeyPatch, **values: str) -> None:
    for name in ("WEB_PUSH_VAPID_PUBLIC_KEY", "WEB_PUSH_VAPID_PRIVATE_KEY", "WEB_PUSH_SUBJECT"):
        monkeypatch.setattr(settings, name, values.get(name, ""))


def test_web_push_is_off_unless_all_three_settings_are_present(monkeypatch) -> None:
    _set_keys(monkeypatch)
    assert settings.WEB_PUSH_ENABLED is False
    _set_keys(monkeypatch, WEB_PUSH_VAPID_PUBLIC_KEY="pub", WEB_PUSH_VAPID_PRIVATE_KEY="priv")
    assert settings.WEB_PUSH_ENABLED is False  # no subject
    _set_keys(
        monkeypatch,
        WEB_PUSH_VAPID_PUBLIC_KEY="pub",
        WEB_PUSH_VAPID_PRIVATE_KEY="priv",
        WEB_PUSH_SUBJECT="mailto:a@b.co",
    )
    assert settings.WEB_PUSH_ENABLED is True


def test_default_transport_adds_the_web_channel_only_when_configured(monkeypatch) -> None:
    monkeypatch.setattr(settings, "PUSH_ENABLED", False)
    _set_keys(monkeypatch)
    assert isinstance(expo.default_transport(dry_run=False), NullPushTransport)
    _set_keys(
        monkeypatch,
        WEB_PUSH_VAPID_PUBLIC_KEY="pub",
        WEB_PUSH_VAPID_PRIVATE_KEY="priv",
        WEB_PUSH_SUBJECT="mailto:a@b.co",
    )
    transport = expo.default_transport(dry_run=False)
    assert isinstance(transport, RoutingTransport)
    assert isinstance(transport.expo, NullPushTransport)  # Expo stays off on its own switch
    assert isinstance(expo.default_transport(dry_run=True), NullPushTransport)  # dry run sends nothing


async def test_no_web_rows_are_read_while_the_channel_is_off(monkeypatch) -> None:
    from app.alerts import web_subscriptions as store

    _set_keys(monkeypatch)

    class Boom:
        async def execute(self, *a: Any, **k: Any) -> Any:
            raise AssertionError("the table must not be queried while web push is off")

    assert await store.web_tokens_for_user(Boom(), uuid4()) == []  # type: ignore[arg-type]
    assert await store.located_web_devices(Boom(), cutoff=None) == []  # type: ignore[arg-type]


# ---------------------------------------------------------------- endpoints


@pytest.fixture
def api(monkeypatch: pytest.MonkeyPatch):
    from app.api.v1.endpoints import notifications as endpoints
    from app.core.database import get_db
    from app.core.security import get_current_user

    user_id = str(uuid4())
    stored: list[dict[str, Any]] = []

    async def fake_register(db: Any, **kwargs: Any):
        stored.append(kwargs)
        return uuid4()

    async def fake_delete(db: Any, *, user_id: Any, endpoint: str) -> bool:
        return any(row["endpoint"] == endpoint for row in stored)

    monkeypatch.setattr(endpoints, "register_web_subscription", fake_register)
    monkeypatch.setattr(endpoints, "delete_web_subscription", fake_delete)

    app = FastAPI()
    app.include_router(endpoints.router, prefix="/notifications")
    app.dependency_overrides[get_db] = lambda: None
    app.dependency_overrides[get_current_user] = lambda: {"user_id": user_id}
    return TestClient(app), stored


BODY = {"endpoint": ENDPOINT, "keys": {"p256dh": "p256dh-key-value", "auth": "auth-secret-value"}}


def test_the_key_endpoint_reports_off_without_keys(api, monkeypatch) -> None:
    http, _ = api
    _set_keys(monkeypatch)
    assert http.get("/notifications/web-push/key").json() == {"enabled": False, "public_key": None}


def test_the_key_endpoint_serves_only_the_public_key(api, monkeypatch) -> None:
    http, _ = api
    _set_keys(
        monkeypatch,
        WEB_PUSH_VAPID_PUBLIC_KEY="PUBLICKEY",
        WEB_PUSH_VAPID_PRIVATE_KEY="PRIVATEKEY",
        WEB_PUSH_SUBJECT="mailto:a@b.co",
    )
    response = http.get("/notifications/web-push/key")
    assert response.json() == {"enabled": True, "public_key": "PUBLICKEY"}
    assert "PRIVATEKEY" not in response.text


def test_registering_while_web_push_is_off_is_refused(api, monkeypatch) -> None:
    http, stored = api
    _set_keys(monkeypatch)
    assert http.post("/notifications/web-push", json=BODY).status_code == 503
    assert stored == []


def test_a_browser_can_register_and_unregister(api, monkeypatch) -> None:
    http, stored = api
    _set_keys(
        monkeypatch,
        WEB_PUSH_VAPID_PUBLIC_KEY="pub",
        WEB_PUSH_VAPID_PRIVATE_KEY="priv",
        WEB_PUSH_SUBJECT="mailto:a@b.co",
    )
    ok = http.post("/notifications/web-push", json={**BODY, "lat": 23.78, "lon": 90.4})
    assert ok.status_code == 200 and ok.json()["web_push_enabled"] is True
    assert stored[0]["endpoint"] == ENDPOINT and stored[0]["lat"] == 23.78
    gone = http.request("DELETE", "/notifications/web-push", json={"endpoint": ENDPOINT})
    assert gone.json() == {"removed": True}
    again = http.request("DELETE", "/notifications/web-push", json={"endpoint": "https://fcm.googleapis.com/x/other"})
    assert again.status_code == 200 and again.json() == {"removed": False}


def test_an_endpoint_that_is_not_a_push_service_is_rejected(api, monkeypatch) -> None:
    http, stored = api
    _set_keys(
        monkeypatch,
        WEB_PUSH_VAPID_PUBLIC_KEY="pub",
        WEB_PUSH_VAPID_PRIVATE_KEY="priv",
        WEB_PUSH_SUBJECT="mailto:a@b.co",
    )
    response = http.post("/notifications/web-push", json={**BODY, "endpoint": "https://169.254.169.254/latest"})
    assert response.status_code == 422
    assert stored == []
