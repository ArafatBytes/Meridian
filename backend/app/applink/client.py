"""
The Applink API, as four calls.

Everything Applink does is one HTTPS POST with a JSON body carrying
`applicationId` and `password`. Three things about it shape this module:

1. **HTTP 200 is not success.** Applink answers 200 for application-level
   failures and puts the outcome in `statusCode`: `S...` success, `E...` error,
   `P...` pending. Every method here decides from `statusCode` and raises
   `ApplinkError` for anything that is not `S`.

2. **The password travels in every body.** It is never logged: `_post` logs the
   path and the status code, and `ApplinkError` carries the code and detail only.

3. **Calls only work from the allow-listed server IP** (E1303 otherwise). That
   is why nothing here is ever called from the app, and why local testing points
   `APPLINK_BASE_URL` at the hSenid mock server instead.

The client is stateless apart from its `httpx.AsyncClient`, and every value it
sends is a string, as Applink requires.
"""
from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Any, Final, Literal

import httpx

from app.core.config import settings

logger = logging.getLogger(__name__)

_JSON = {"Content-Type": "application/json;charset=utf-8"}

#: Codes that mean "try again shortly" rather than "this will never work".
RETRYABLE = frozenset({"E1603", "E1318"})


class ApplinkError(Exception):
    """A non-success answer from Applink, or no answer at all."""

    def __init__(self, code: str, detail: str = "") -> None:
        super().__init__(f"{code}: {detail}" if detail else code)
        self.code = code
        self.detail = detail

    @property
    def retryable(self) -> bool:
        return self.code in RETRYABLE


class ApplinkDisabled(ApplinkError):
    """Credentials are not configured on this server."""

    def __init__(self) -> None:
        super().__init__("DISABLED", "Applink credentials are not configured")


@dataclass(frozen=True)
class SendResult:
    """One SMS to one address."""

    request_id: str | None
    status_code: str
    ok: bool


@dataclass(frozen=True)
class Verified:
    """A successful OTP verification."""

    subscriber_id: str
    subscription_status: str


SUBSCRIPTION_STATES = frozenset(
    {"INITIAL", "REG_PENDING", "TRIAL", "REGISTERED", "UNREGISTERED", "TEMPORARY_BLOCKED"}
)


def normalize_status(value: object, *, default: str) -> str:
    """
    `"UNREGISTERED."` -> `"UNREGISTERED"`.

    Applink's own published sample answers carry stray punctuation and spacing
    (found by the mock-server run: the unsubscribe response says
    `"UNREGISTERED."`). Anything that is still not a known state after cleaning
    becomes `default`, so a surprise from the platform can never break a write.
    """
    cleaned = "".join(ch for ch in str(value or "").upper() if ch.isalpha() or ch == "_")
    return cleaned if cleaned in SUBSCRIPTION_STATES else default


#: Our two Applink apps. `main` is Meridian (APP_019172), the traveller's paid
#: plan. `alerts` is MeriAlert (APP_019223), free, which emergency contacts
#: subscribe to. Each has its own credentials, keyword and callbacks, and --
#: because masking is per app -- its own opaque addresses: an address learnt
#: through one app is only ever sent to through that same app.
MAIN: Final = "main"
ALERTS: Final = "alerts"
App = Literal["main", "alerts"]


def credentials(app: str = MAIN) -> tuple[str, str]:
    if app == ALERTS:
        return settings.APPLINK_ALERTS_APP_ID, settings.APPLINK_ALERTS_PASSWORD
    return settings.APPLINK_APP_ID, settings.APPLINK_PASSWORD


def keyword(app: str = MAIN) -> str:
    return (settings.APPLINK_ALERTS_KEYWORD if app == ALERTS else settings.APPLINK_KEYWORD).lower()


def is_configured(app: str = MAIN) -> bool:
    app_id, password = credentials(app)
    return bool(app_id and password)


def contacts_app() -> App:
    """The app new contacts join through: MeriAlert when it is set up."""
    return ALERTS if is_configured(ALERTS) else MAIN


def any_configured() -> bool:
    return is_configured(MAIN) or is_configured(ALERTS)


class ApplinkClient:
    def __init__(
        self,
        *,
        app: str = MAIN,
        app_id: str | None = None,
        password: str | None = None,
        base_url: str | None = None,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        default_id, default_password = credentials(app)
        self.app = app
        self._app_id = app_id if app_id is not None else default_id
        self._password = password if password is not None else default_password
        self._http = httpx.AsyncClient(
            base_url=(base_url or settings.APPLINK_BASE_URL).rstrip("/"),
            timeout=settings.APPLINK_TIMEOUT_SECONDS,
            headers=_JSON,
            transport=transport,
        )

    async def aclose(self) -> None:
        await self._http.aclose()

    async def __aenter__(self) -> "ApplinkClient":
        return self

    async def __aexit__(self, *_: object) -> None:
        await self.aclose()

    # ------------------------------------------------------------------ core

    async def _post(self, path: str, body: dict[str, Any]) -> dict[str, Any]:
        if not (self._app_id and self._password):
            raise ApplinkDisabled()
        payload = {"applicationId": self._app_id, "password": self._password, **body}
        try:
            response = await self._http.post(path, json=payload)
        except httpx.HTTPError as problem:
            logger.warning("applink %s: transport error %s", path, type(problem).__name__)
            raise ApplinkError("TRANSPORT", type(problem).__name__) from problem
        try:
            data = response.json()
        except ValueError:
            logger.warning("applink %s: HTTP %s with a non-JSON body", path, response.status_code)
            raise ApplinkError(f"HTTP{response.status_code}", "non-JSON response") from None
        if not isinstance(data, dict):
            raise ApplinkError(f"HTTP{response.status_code}", "unexpected response shape")
        code = str(data.get("statusCode") or "")
        logger.info("applink %s -> %s", path, code or f"HTTP{response.status_code}")
        return data

    @staticmethod
    def _require_success(data: dict[str, Any]) -> None:
        code = str(data.get("statusCode") or "")
        if not code.startswith("S"):
            raise ApplinkError(code or "UNKNOWN", str(data.get("statusDetail") or ""))

    # ------------------------------------------------------------------- SMS

    async def send_sms(self, address: str, message: str) -> SendResult:
        """
        One SMS to one address, with a delivery report requested.

        One address per request on purpose: the delivery report quotes the
        request's `requestId`, so one destination per request makes that id
        identify exactly one message.

        Does **not** raise on a per-destination failure -- an SOS going to three
        contacts must still try the other two -- but does raise when the whole
        request failed (bad credentials, wrong IP, platform down).
        """
        data = await self._post(
            "/sms/send",
            {
                "version": "1.0",
                "message": message,
                "destinationAddresses": [address],
                "deliveryStatusRequest": "1",
            },
        )
        top = str(data.get("statusCode") or "")
        per = data.get("destinationResponses") or []
        first = per[0] if per and isinstance(per[0], dict) else {}
        code = str(first.get("statusCode") or top or "UNKNOWN")
        if not top.startswith(("S", "P")) and not per:
            raise ApplinkError(top or "UNKNOWN", str(data.get("statusDetail") or ""))
        request_id = data.get("requestId") or first.get("messageId")
        return SendResult(
            request_id=str(request_id) if request_id else None,
            status_code=code,
            ok=code.startswith("S"),
        )

    # ------------------------------------------------------------------- OTP

    async def request_otp(self, address: str) -> str:
        """Send an OTP to `tel:8801...`. Returns Applink's referenceNo."""
        data = await self._post(
            "/otp/request",
            {
                "subscriberId": address,
                "applicationMetaData": {
                    "client": "MOBILEAPP",
                    "device": "Meridian",
                    "os": "android",
                    "appCode": "https://meridian-backend.duckdns.org",
                },
            },
        )
        self._require_success(data)
        reference = data.get("referenceNo")
        if not reference:
            raise ApplinkError("NO_REFERENCE", "OTP request succeeded without a referenceNo")
        return str(reference)

    async def verify_otp(self, reference: str, otp: str) -> Verified:
        """Check the code. On success Applink activates the subscription."""
        data = await self._post("/otp/verify", {"referenceNo": reference, "otp": otp})
        self._require_success(data)
        subscriber = data.get("subscriberId")
        if not subscriber:
            raise ApplinkError("NO_SUBSCRIBER", "OTP verified without a subscriberId")
        return Verified(
            subscriber_id=str(subscriber),
            subscription_status=normalize_status(
                data.get("subscriptionStatus"), default="REGISTERED"
            ),
        )

    # ---------------------------------------------------------- subscription

    async def set_subscription(self, subscriber_id: str, *, subscribe: bool) -> str:
        """Register (`True`) or unregister. Returns the new subscriptionStatus."""
        data = await self._post(
            "/subscription/send",
            {"subscriberId": subscriber_id, "action": "1" if subscribe else "0"},
        )
        self._require_success(data)
        return normalize_status(
            data.get("subscriptionStatus"),
            default="REGISTERED" if subscribe else "UNREGISTERED",
        )
