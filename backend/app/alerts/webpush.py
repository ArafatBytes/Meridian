"""
Getting a notification into a browser. Phase 7 of the web build.

The same job as `expo.py` for a different address type, and it plugs into the same
seam: a `PushTransport` takes `(token, message)` pairs and answers with one
`PushReceipt` each. Nothing above the transport changes, which is the point.

## The token is the whole subscription

A browser push subscription is three strings: an endpoint URL on the vendor's push
service, and two keys (`p256dh`, `auth`) used to encrypt for that browser. The
dispatcher and the journey agent only pass a single string around, so a web
"token" is all three packed into one:

    webpush:<endpoint>|<p256dh>|<auth>

SQL can build it (`'webpush:' || endpoint || '|' || p256dh || '|' || auth`) and
`split_web_token` takes it apart. Expo tokens look like `ExponentPushToken[...]`,
so the prefix routes without ambiguity. Nothing is ever shown to the user.

## Off by default, and installable later

With no VAPID settings the channel is off (`settings.WEB_PUSH_ENABLED`), no web
rows are read and no web send is attempted. `pywebpush` is imported inside the
send, so a server whose image predates the dependency still starts and runs.

## What the endpoint is allowed to be

`register` stores a URL the client chose and the server later POSTs to it, which
is a server-side request forgery if the URL can be anything. `is_push_service_url`
therefore only accepts the hosts real browsers use (FCM, Mozilla autopush, Apple,
Windows). A subscription from a browser that uses another service is refused at
registration with a clear message rather than failing silently at send time.
"""

from __future__ import annotations

import asyncio
import json
import logging
from collections.abc import Awaitable, Callable
from typing import Any, Final
from urllib.parse import urlparse

from app.alerts.compose import PushMessage
from app.alerts.expo import PushReceipt, PushTransport
from app.core.config import settings

logger = logging.getLogger(__name__)

__all__ = [
    "WEB_TOKEN_PREFIX",
    "RoutingTransport",
    "WebPushTransport",
    "build_payload",
    "is_push_service_url",
    "is_web_token",
    "make_web_token",
    "split_web_token",
]

WEB_TOKEN_PREFIX: Final[str] = "webpush:"

TTL_S: Final[int] = 3600
"""Same one-hour rule as Expo: a stale road alert is worse than none."""

TIMEOUT_S: Final[float] = 15.0

_GONE_STATUS: Final[frozenset[int]] = frozenset({404, 410})
"""
The push service's way of saying the subscription is dead: the user revoked
permission, cleared site data, or the browser rotated it. Only these two mean
delete. A 400/401/403 is *our* fault (bad VAPID key) and 413 is a payload problem;
dropping the user's subscription for those would unsubscribe them for our bug.
"""

_PUSH_HOST_SUFFIXES: Final[tuple[str, ...]] = (
    "fcm.googleapis.com",  # Chrome, Edge, Samsung Internet, Opera, Brave
    "push.services.mozilla.com",  # Firefox
    "push.apple.com",  # Safari, installed iOS web apps
    "notify.windows.com",  # legacy Edge
)

CHECK_IN_ACTION_CATEGORY: Final[str] = "journey_check_in"
CHECK_IN_ACTION_OK: Final[str] = "journey_ok"


def is_push_service_url(url: str) -> bool:
    """True for an https URL on a known browser push service. See module note."""
    if "|" in url or len(url) > 2048:
        return False
    try:
        parsed = urlparse(url)
    except ValueError:
        return False
    host = (parsed.hostname or "").lower()
    if parsed.scheme != "https" or not host or parsed.username or parsed.password:
        return False
    return any(host == suffix or host.endswith("." + suffix) for suffix in _PUSH_HOST_SUFFIXES)


def make_web_token(endpoint: str, p256dh: str, auth: str) -> str:
    return f"{WEB_TOKEN_PREFIX}{endpoint}|{p256dh}|{auth}"


def is_web_token(token: str) -> bool:
    return token.startswith(WEB_TOKEN_PREFIX)


def split_web_token(token: str) -> tuple[str, str, str]:
    """`(endpoint, p256dh, auth)`. Raises ValueError for anything else."""
    if not is_web_token(token):
        raise ValueError("not a web push token")
    parts = token[len(WEB_TOKEN_PREFIX) :].rsplit("|", 2)
    if len(parts) != 3 or not all(parts):
        raise ValueError("malformed web push token")
    return parts[0], parts[1], parts[2]


def build_payload(message: PushMessage) -> dict[str, Any]:
    """
    What the service worker receives. Kept small (push services cap ~4 KB).

    `tag` collapses a repeat of the same flag into one notification instead of a
    stack. The check-in carries an action button, the web counterpart of the
    lock-screen action on Android.
    """
    data = dict(message.data)
    tag = data.get("flagId") or data.get("journeyId") or data.get("type") or "meridian"
    payload: dict[str, Any] = {
        "title": message.title,
        "body": message.body,
        "tag": str(tag),
        "data": data,
    }
    if message.action_category == CHECK_IN_ACTION_CATEGORY:
        payload["actions"] = [{"action": CHECK_IN_ACTION_OK, "title": "I'm fine"}]
        payload["requireInteraction"] = True
    return payload


GoneCallback = Callable[[list[str]], Awaitable[None]]


class WebPushTransport:
    """
    Delivers through the Web Push protocol with VAPID, via `pywebpush`.

    `on_gone` is told the endpoints that answered 404/410 so the caller can delete
    them; `default_transport` wires it to the database. It lives here rather than
    in each caller because there are four send sites (the sweep, the test send and
    two journey rings) and a cleanup that depends on each remembering it is one
    that rots.
    """

    def __init__(
        self,
        *,
        private_key: str | None = None,
        subject: str | None = None,
        on_gone: GoneCallback | None = None,
    ) -> None:
        self._private_key = private_key or settings.WEB_PUSH_VAPID_PRIVATE_KEY
        self._subject = subject or settings.WEB_PUSH_SUBJECT
        self._on_gone = on_gone

    async def aclose(self) -> None:  # symmetry with HttpPushTransport
        return None

    def _send_one(self, token: str, message: PushMessage) -> PushReceipt:
        # Blocking (requests under the hood), so the caller runs it in a thread.
        try:
            endpoint, p256dh, auth = split_web_token(token)
        except ValueError as problem:
            return PushReceipt(token=token, ok=False, error=str(problem))

        try:
            from pywebpush import WebPushException, webpush
        except ImportError:
            return PushReceipt(token=token, ok=False, error="pywebpush is not installed")

        try:
            response = webpush(
                subscription_info={"endpoint": endpoint, "keys": {"p256dh": p256dh, "auth": auth}},
                data=json.dumps(build_payload(message)),
                vapid_private_key=self._private_key,
                # A fresh dict: pywebpush writes `aud` into it.
                vapid_claims={"sub": self._subject},
                ttl=TTL_S,
                headers={"Urgency": "high"},
                timeout=TIMEOUT_S,
            )
        except WebPushException as problem:
            status = getattr(getattr(problem, "response", None), "status_code", None)
            logger.warning("web push failed (%s): %s", status, problem)
            return PushReceipt(
                token=token,
                ok=False,
                error=f"HTTP {status}" if status else str(problem)[:300],
                device_gone=status in _GONE_STATUS,
            )
        except Exception as problem:  # network, bad key material, ...
            logger.warning("web push error: %s", problem)
            return PushReceipt(token=token, ok=False, error=str(problem)[:300])

        # pywebpush returns a requests.Response when it did not raise.
        status = int(getattr(response, "status_code", 201) or 201)
        if status in _GONE_STATUS:
            return PushReceipt(token=token, ok=False, error=f"HTTP {status}", device_gone=True)
        ok = 200 <= status < 300
        return PushReceipt(token=token, ok=ok, error=None if ok else f"HTTP {status}")

    async def send(self, messages: list[tuple[str, PushMessage]]) -> list[PushReceipt]:
        receipts = await asyncio.gather(
            *(asyncio.to_thread(self._send_one, token, message) for token, message in messages)
        )
        gone = [split_web_token(r.token)[0] for r in receipts if r.device_gone and is_web_token(r.token)]
        if gone and self._on_gone is not None:
            try:
                await self._on_gone(gone)
            except Exception as problem:  # cleanup must never fail a send
                logger.warning("could not drop dead web push subscriptions: %s", problem)
        return list(receipts)


class RoutingTransport:
    """
    Sends web tokens through one transport and everything else through another.

    Receipts come back in input order, which is the contract callers rely on.
    """

    def __init__(self, expo: PushTransport, web: PushTransport) -> None:
        self.expo = expo
        self.web = web

    async def aclose(self) -> None:
        for part in (self.expo, self.web):
            close = getattr(part, "aclose", None)
            if close is not None:
                await close()

    async def send(self, messages: list[tuple[str, PushMessage]]) -> list[PushReceipt]:
        web_idx = [i for i, (token, _) in enumerate(messages) if is_web_token(token)]
        expo_idx = [i for i, (token, _) in enumerate(messages) if not is_web_token(token)]
        results: list[PushReceipt | None] = [None] * len(messages)
        if expo_idx:
            for i, receipt in zip(expo_idx, await self.expo.send([messages[i] for i in expo_idx]), strict=True):
                results[i] = receipt
        if web_idx:
            for i, receipt in zip(web_idx, await self.web.send([messages[i] for i in web_idx]), strict=True):
                results[i] = receipt
        return [r for r in results if r is not None]


async def drop_gone_subscriptions(endpoints: list[str]) -> None:
    """Delete subscriptions the push service reported gone, on a session of its own."""
    from sqlalchemy import text

    from app.core.database import AsyncSessionLocal

    async with AsyncSessionLocal() as db:
        await db.execute(
            text("DELETE FROM public.web_push_subscriptions WHERE endpoint = ANY(:endpoints)"),
            {"endpoints": endpoints},
        )
        await db.commit()
