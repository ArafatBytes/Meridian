"""
The SMS Safety Net flows.

    turn on        request_code / confirm_code        (OTP -> Applink subscription)
    invite         invite_contact                     (code the contact texts back)
    SOS            text_contacts_about_sos            (in-app SOS and SOS-by-text)
    journey        text_check_in / text_guardian      (Journey Guardian's rungs)
    inbound        handle_incoming_text               (every text to 21213)
                   handle_delivery_report, handle_subscription_notice

Two Applink apps share the short code (see `client.MAIN` / `client.ALERTS`):
the traveller's paid plan, and MeriAlert, free, for emergency contacts. A
message to a contact goes through the app on the contact's link; a message to
the traveller goes through the main app. `Clients` hands out one client per
app for the length of a flow.

Two rules hold everywhere:

- **Sending never raises.** `_send` catches every Applink failure, logs the
  code and records the attempt. One failed SMS must not stop the next contact
  from being texted, or the email from going out, or a journey sweep from
  finishing.
- **Nothing logs a full address or a message body.** Addresses are redacted to
  their last three characters; bodies of incoming texts are never logged.
"""
from __future__ import annotations

import asyncio
import logging
import time
from collections import deque
from datetime import datetime, timedelta, timezone
from typing import Any, Final

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.applink import commands, messages, numbers, store
from app.applink.client import (
    ALERTS,
    MAIN,
    ApplinkClient,
    ApplinkError,
    SendResult,
    any_configured,
    contacts_app,
    is_configured,
    keyword,
    normalize_status,
)
from app.core.config import settings
from app.core.database import AsyncSessionLocal

logger = logging.getLogger(__name__)

#: Applink's OTP lives five minutes. We expire it on our side too.
OTP_LIFETIME: Final = timedelta(minutes=5)
#: Wrong codes allowed per OTP before a fresh one must be requested.
OTP_MAX_ATTEMPTS: Final = 5
#: Minimum gap between OTP requests for one account (each one is a paid SMS).
OTP_COOLDOWN: Final = timedelta(seconds=60)


class SafetyNetError(Exception):
    """A user-facing failure. `message` is fit to show on the screen."""

    def __init__(self, message: str, *, status: int = 400) -> None:
        super().__init__(message)
        self.message = message
        self.status = status


# ------------------------------------------------------------------ sending


class Clients:
    """One `ApplinkClient` per app, opened on first use, all closed together."""

    def __init__(self) -> None:
        self._open: dict[str, ApplinkClient] = {}

    def __getitem__(self, app: str) -> ApplinkClient:
        if app not in self._open:
            self._open[app] = ApplinkClient(app=app)
        return self._open[app]

    async def __aenter__(self) -> "Clients":
        return self

    async def __aexit__(self, *_: object) -> None:
        for client in self._open.values():
            await client.aclose()


async def _send(
    db: AsyncSession,
    client: ApplinkClient,
    *,
    address: str,
    body: str,
    purpose: str,
    user_id: str | None,
    contact_id: str | None = None,
    sos_incident_id: str | None = None,
    journey_id: object | None = None,
) -> bool:
    try:
        result = await client.send_sms(address, body)
    except ApplinkError as problem:
        logger.warning(
            "applink sms %s to %s failed: %s", purpose, numbers.redact(address), problem.code
        )
        result = SendResult(request_id=None, status_code=problem.code, ok=False)
    await store.log_sms(
        db,
        user_id=user_id,
        purpose=purpose,
        address=address,
        request_id=result.request_id,
        status_code=result.status_code,
        contact_id=contact_id,
        sos_incident_id=sos_incident_id,
        journey_id=journey_id,
        app=client.app,
    )
    return result.ok


# ------------------------------------------------------------------ turn on


def _require_configured() -> None:
    if not is_configured():
        raise SafetyNetError("SMS Safety Net is not available on this server yet.", status=503)


async def _reconcile(db: AsyncSession, sub: store.Subscriber) -> store.Subscriber:
    """
    Ask Applink whether an "active" subscriber really is, and correct our record.

    Not optional: on 26 Nov a real STOP's subscription notice could not be matched
    to its subscriber, so our row stayed REGISTERED while Applink had already
    unregistered the number. The notice is a hint; this read is the truth. Free
    and read-only. Applink answers E1951 ("...User Already UnRegistered") for a
    number that is no longer subscribed. Any other failure leaves the row alone.
    """
    if not (sub.active and sub.subscriber_id and is_configured()):
        return sub
    try:
        async with ApplinkClient() as client:
            data = await client._post(
                "/subscription/getSubscriberChargingInfo", {"subscriberIds": [sub.subscriber_id]}
            )
    except ApplinkError as problem:
        logger.info("reconcile skipped: %s", problem.code)
        return sub
    code = str(data.get("statusCode") or "")
    per = (data.get("destinationResponses") or [{}])[0] or {}
    if code == "E1951":
        live = "UNREGISTERED"
    elif code.startswith("S"):
        live = normalize_status(per.get("subscriptionStatus"), default=sub.status)
    else:
        return sub
    if live != sub.status:
        logger.warning("reconcile: user %s was %s, Applink says %s", sub.user_id, sub.status, live)
        await store.set_status_by_address(db, sub.subscriber_id, live)
        await db.commit()
        return await store.get_subscriber(db, sub.user_id) or sub
    return sub


async def status(db: AsyncSession, user_id: str) -> dict[str, Any]:
    sub = await store.get_subscriber(db, user_id)
    if sub:
        sub = await _reconcile(db, sub)
    return {
        "available": is_configured(),
        "short_code": settings.APPLINK_SHORT_CODE,
        "keyword": settings.APPLINK_KEYWORD.upper(),
        "status": "ON" if sub and sub.active else ("PENDING" if sub and sub.status == "PENDING_OTP" else "OFF"),
        "applink_status": sub.status if sub else None,
        "number_hint": sub.number_hint if sub else None,
        "contacts": await store.contact_statuses(db, user_id),
        # What contacts text, and whether that costs them anything. MeriAlert is
        # free; without it, contacts join through the paid main app.
        "contacts_available": any_configured(),
        "contacts_keyword": keyword(contacts_app()),
        "contacts_free": contacts_app() == ALERTS,
    }


async def request_code(db: AsyncSession, user_id: str, phone: str) -> dict[str, Any]:
    _require_configured()
    try:
        address = numbers.to_address(phone)
    except numbers.NotABanglalinkNumber as problem:
        raise SafetyNetError(str(problem)) from None

    existing = await store.get_subscriber(db, user_id)
    if existing and existing.otp_requested_at:
        wait = existing.otp_requested_at + OTP_COOLDOWN - datetime.now(timezone.utc)
        if wait.total_seconds() > 0:
            raise SafetyNetError(
                f"Please wait {int(wait.total_seconds()) + 1} seconds before asking for another code.",
                status=429,
            )

    async with ApplinkClient() as client:
        try:
            reference = await client.request_otp(address)
        except ApplinkError as problem:
            logger.warning("otp request for %s failed: %s", numbers.redact(address), problem.code)
            raise SafetyNetError(_otp_request_failure(problem.code), status=502) from None

    await store.start_otp(db, user_id, reference=reference, hint=numbers.hint(address))
    await db.commit()
    return {"sent": True, "number_hint": numbers.hint(address), "expires_in_seconds": 300}


def _otp_request_failure(code: str) -> str:
    if code in ("E1317", "E1325", "E1343"):
        return "That number can't receive codes yet. Check it's a Banglalink number."
    if code in ("E1603", "TRANSPORT"):
        return "Banglalink's service didn't answer. Try again in a minute."
    return "Couldn't send a code right now. Try again in a minute."


async def confirm_code(db: AsyncSession, user_id: str, otp: str) -> dict[str, Any]:
    _require_configured()
    otp = "".join(ch for ch in otp if ch.isdigit())
    sub = await store.get_subscriber(db, user_id)
    if not sub or not sub.otp_reference or not sub.otp_requested_at:
        raise SafetyNetError("Ask for a code first.")
    if datetime.now(timezone.utc) - sub.otp_requested_at > OTP_LIFETIME:
        raise SafetyNetError("That code has expired. Ask for a new one.")
    if sub.otp_attempts >= OTP_MAX_ATTEMPTS:
        raise SafetyNetError("Too many wrong codes. Ask for a new one.", status=429)
    if not otp:
        raise SafetyNetError("Enter the code from the SMS.")

    async with ApplinkClient() as client:
        try:
            verified = await client.verify_otp(sub.otp_reference, otp)
        except ApplinkError as problem:
            await store.count_otp_attempt(db, user_id)
            await db.commit()
            if problem.code == "E1850":
                raise SafetyNetError("That code is wrong. Check the SMS and try again.") from None
            if problem.code in ("E1851", "E1855"):
                raise SafetyNetError("That code has expired. Ask for a new one.") from None
            logger.warning("otp verify failed: %s", problem.code)
            raise SafetyNetError("Couldn't check the code right now. Try again.", status=502) from None

    await store.mark_verified(
        db,
        user_id,
        subscriber_id=numbers.clean(verified.subscriber_id),
        status=verified.subscription_status,
    )
    await db.commit()
    return await status(db, user_id)


async def turn_off(db: AsyncSession, user_id: str) -> dict[str, Any]:
    _require_configured()
    sub = await store.get_subscriber(db, user_id)
    if sub and sub.subscriber_id and sub.active:
        async with ApplinkClient() as client:
            try:
                new_status = await client.set_subscription(sub.subscriber_id, subscribe=False)
            except ApplinkError as problem:
                logger.warning("unsubscribe failed: %s", problem.code)
                raise SafetyNetError("Couldn't turn it off right now. Try again.", status=502) from None
        await store.set_status_by_address(db, sub.subscriber_id, new_status)
        await db.commit()
    return await status(db, user_id)


# ------------------------------------------------------------------ invites


async def invite_contact(db: AsyncSession, user_id: str, contact_id: str) -> dict[str, Any]:
    if not any_configured():
        raise SafetyNetError("SMS alerts are not available on this server yet.", status=503)
    if not await store.owns_contact(db, user_id, contact_id):
        raise SafetyNetError("No such contact.", status=404)
    code = await store.create_invite(db, user_id, contact_id)
    name = await store.traveller_name(db, user_id)
    await db.commit()
    return {
        "contact_id": contact_id,
        "code": code,
        "expires_in_days": store.INVITE_LIFETIME.days,
        "app": contacts_app(),
        "message": messages.invite(traveller=name, code=code, app=contacts_app()),
    }


# ---------------------------------------------------------------------- SOS


async def text_contacts_about_sos(
    db: AsyncSession,
    clients: Clients,
    *,
    user_id: str,
    incident_id: str | None,
    lat: float | None,
    lon: float | None,
    at: datetime | None,
) -> int:
    """Text every opted-in contact. Returns how many sends Applink accepted."""
    recipients = await store.recipients(db, user_id)
    if not recipients:
        return 0
    body = messages.sos_alert(
        traveller=await store.traveller_name(db, user_id), lat=lat, lon=lon, at=at
    )
    sent = 0
    for r in recipients:
        if await _send(
            db,
            clients[r.app],
            address=r.address,
            body=body,
            purpose="sos",
            user_id=user_id,
            contact_id=r.contact_id,
            sos_incident_id=incident_id,
        ):
            sent += 1
    logger.warning("sos for user %s texted %d of %d contacts", user_id, sent, len(recipients))
    return sent


_background: set[asyncio.Task[Any]] = set()


def spawn_sos_texts(*, user_id: str, incident_id: str | None, lat: float, lon: float) -> None:
    """
    Fire-and-forget the SMS half of an in-app SOS, in its own session.

    Not FastAPI's BackgroundTasks: those only run when the endpoint returns
    successfully, and the SOS endpoint answers 400 when the *email* fails. The
    SMS must go out in exactly that case too.
    """
    if not any_configured():
        return

    async def run() -> None:
        try:
            async with AsyncSessionLocal() as db, Clients() as clients:
                await text_contacts_about_sos(
                    db,
                    clients,
                    user_id=user_id,
                    incident_id=incident_id,
                    lat=lat,
                    lon=lon,
                    at=datetime.now(timezone.utc),
                )
                await db.commit()
        except Exception:  # noqa: BLE001 - background; must be logged, never raised
            logger.exception("sos sms for user %s failed", user_id)

    task = asyncio.get_running_loop().create_task(run())
    _background.add(task)
    task.add_done_callback(_background.discard)


async def _sos_by_text(db: AsyncSession, clients: Clients, user_id: str, reply_to: str) -> None:
    from app.services.sos_service import sos_service  # heavy import; only on this path

    seen = await store.last_known_position(db, user_id)
    lat, lon, at = seen if seen else (None, None, None)
    incident_id: str | None = None
    thana: str | None = None

    # The email half (contacts' inboxes + the nearest thana) needs a position:
    # the thana is chosen from it. Without one, SMS is all we can do.
    if lat is not None and lon is not None:
        name = await store.traveller_name(db, user_id) or await store.user_email(db, user_id)
        result = await sos_service.trigger_sos_alert(
            user_id=user_id,
            user_name=name or "A Meridian user",
            location={"latitude": lat, "longitude": lon},
            video_file=None,
            db=db,
        )
        incident_id = result.get("incident_id")
        thana = result.get("police_station") if result.get("success") else None

    texted = await text_contacts_about_sos(
        db, clients, user_id=user_id, incident_id=incident_id, lat=lat, lon=lon, at=at
    )
    await _send(
        db,
        clients[MAIN],
        address=reply_to,
        body=messages.sos_receipt(contacts_texted=texted, thana=thana),
        purpose="sos_receipt",
        user_id=user_id,
        sos_incident_id=incident_id,
    )


# ------------------------------------------------------------------ journey

_JOURNEY_FOR_SMS: Final = text(
    """
    select j.user_id::text as user_id, j.destination_label, j.started_at,
           extensions.ST_Y(j.last_position::extensions.geometry) as lat,
           extensions.ST_X(j.last_position::extensions.geometry) as lon,
           j.last_position_at
      from public.journeys j
     where j.journey_id = :jid
    """
)


async def text_check_in(db: AsyncSession, *, journey_id: object, user_id: object) -> bool | None:
    """Journey rung two: the question again, by SMS. None when not subscribed."""
    if not is_configured():
        return None
    sub = await store.get_subscriber(db, str(user_id))
    if not sub or not sub.active:
        return None
    row = (await db.execute(_JOURNEY_FOR_SMS, {"jid": journey_id})).one_or_none()
    async with ApplinkClient() as client:
        return await _send(
            db,
            client,
            address=sub.subscriber_id or "",
            body=messages.check_in(destination=row.destination_label if row else None),
            purpose="check_in",
            user_id=str(user_id),
            journey_id=journey_id,
        )


async def text_guardian(db: AsyncSession, *, journey_id: object) -> bool | None:
    """Journey rung three: the guardian, by SMS. None when they haven't opted in."""
    if not any_configured():
        return None
    guardian = await store.guardian_recipient(db, journey_id)
    if guardian is None:
        return None
    row = (await db.execute(_JOURNEY_FOR_SMS, {"jid": journey_id})).one_or_none()
    if row is None:
        return None
    body = messages.guardian_alert(
        traveller=await store.traveller_name(db, row.user_id),
        destination=row.destination_label,
        started_at=row.started_at,
        lat=row.lat,
        lon=row.lon,
        seen_at=row.last_position_at,
    )
    async with ApplinkClient(app=guardian.app) as client:
        return await _send(
            db,
            client,
            address=guardian.address,
            body=body,
            purpose="guardian_alert",
            user_id=row.user_id,
            contact_id=guardian.contact_id,
            journey_id=journey_id,
        )


_OPEN_QUESTION: Final = text(
    """
    select journey_id, contacts_notified_at
      from public.journeys
     where user_id = cast(:uid as uuid) and state = 'active'
       and escalation_state <> 'normal'
     order by started_at desc
     limit 1
    """
)


async def _safe_by_text(db: AsyncSession, clients: Clients, user_id: str, reply_to: str) -> None:
    from app.api.v1.endpoints.journeys import _CHECK_IN
    from app.journeys.deadline import ANSWER_EXTENSION, MAX_DEADLINE

    open_q = (await db.execute(_OPEN_QUESTION, {"uid": user_id})).one_or_none()
    if open_q is None:
        await _send(db, clients[MAIN], address=reply_to, body=messages.nothing_to_answer(),
                    purpose="reply", user_id=user_id)
        return

    # The same statement the app's "I'm fine" button runs, so an SMS answer and a
    # tap are indistinguishable to the rest of Journey Guardian.
    await db.execute(
        _CHECK_IN,
        {
            "journey_id": open_q.journey_id,
            "user_id": user_id,
            "extension_seconds": ANSWER_EXTENSION.total_seconds(),
            "ceiling_seconds": MAX_DEADLINE.total_seconds(),
        },
    )
    await _send(
        db, clients[MAIN], address=reply_to,
        body=messages.fit("Meridian: thanks, we've noted you're safe."),
        purpose="reply", user_id=user_id, journey_id=open_q.journey_id,
    )
    # The guardian was already alarmed: tell them it's over.
    if open_q.contacts_notified_at is not None:
        guardian = await store.guardian_recipient(db, open_q.journey_id)
        if guardian:
            await _send(
                db, clients[guardian.app], address=guardian.address,
                body=messages.all_clear(traveller=await store.traveller_name(db, user_id)),
                purpose="all_clear", user_id=user_id,
                contact_id=guardian.contact_id, journey_id=open_q.journey_id,
            )


# ------------------------------------------------------------------ inbound

#: Failed join attempts across everyone, last hour. The receive URL is public and
#: unsigned, so this caps how fast anyone can guess at invite codes: past the
#: cap, joins are refused until the window clears. Per process -- the API runs
#: one -- and that is enough for a cap whose job is to make guessing pointless.
_FAILED_JOINS: deque[float] = deque()
_FAILED_JOIN_CAP: Final = 30


def _joins_locked() -> bool:
    cutoff = time.monotonic() - 3600
    while _FAILED_JOINS and _FAILED_JOINS[0] < cutoff:
        _FAILED_JOINS.popleft()
    return len(_FAILED_JOINS) >= _FAILED_JOIN_CAP


async def handle_incoming_text(body: dict[str, Any], app: str = MAIN) -> None:
    """One text to 21213. Runs after the callback has already answered S1000."""
    address = numbers.clean(str(body.get("sourceAddress") or ""))
    request_id = str(body.get("requestId") or "")
    if not address:
        return

    async with AsyncSessionLocal() as db, Clients() as clients:
        if request_id and not await store.first_time_seen(db, request_id):
            logger.info("applink mo %s already handled", request_id)
            return
        await db.commit()

        command = commands.parse(str(body.get("message") or ""), keyword(app))
        logger.info(
            "applink mo %s (%s) from %s: %s", request_id, app, numbers.redact(address), command.kind
        )
        try:
            if app == ALERTS:
                await _contact_text(db, clients[ALERTS], address, command)
            else:
                await _traveller_text(db, clients, address, command)
            await db.commit()
        except Exception:  # noqa: BLE001 - logged; the callback already answered
            await db.rollback()
            logger.exception("applink mo %s (%s) failed", request_id, command.kind)


async def _join(db: AsyncSession, client: ApplinkClient, address: str, code: str) -> None:
    """`<keyword> join 482913`, through whichever app it arrived on."""
    user_id = None
    if code and not _joins_locked():
        user_id = await store.redeem_invite(db, code, address, client.app)
    if user_id:
        await _send(
            db, client, address=address,
            body=messages.join_confirmed(
                traveller=await store.traveller_name(db, user_id), app=client.app
            ),
            purpose="join_confirm", user_id=user_id,
        )
    else:
        _FAILED_JOINS.append(time.monotonic())
        await _send(db, client, address=address, body=messages.join_failed(),
                    purpose="reply", user_id=None)


async def _contact_text(
    db: AsyncSession, client: ApplinkClient, address: str, command: commands.Command
) -> None:
    """
    A text to MeriAlert. Its senders are emergency contacts: they join, stop or
    ask for help. They can't raise an SOS or answer a check-in -- those are the
    traveller's, on the main app -- so anything else gets the contact help.
    """
    if command.kind == "join":
        await _join(db, client, address, command.argument)

    elif command.kind == "stop":
        stopped_for = await store.stop_contact_links(db, address, ALERTS)
        names = [await store.traveller_name(db, uid) for uid in stopped_for]
        # Reply before unsubscribing: once they have left, we may not text them.
        await _send(
            db, client, address=address,
            body=messages.contact_stopped(travellers=names) if names
            else messages.fit("Meridian Alerts: you will no longer get alerts."),
            purpose="reply", user_id=stopped_for[0] if stopped_for else None,
        )
        try:
            await client.set_subscription(address, subscribe=False)
        except ApplinkError as problem:
            # They stay subscribed (free) but linked to nobody, so nothing is sent.
            logger.warning("alerts stop: unsubscribe failed %s", problem.code)

    elif command.kind == "start":
        # Already subscribed, or the text would not have reached us.
        resumed = await store.resume_contact_links(db, address, ALERTS)
        if resumed:
            await _send(
                db, client, address=address,
                body=messages.join_confirmed(
                    traveller=await store.traveller_name(db, resumed[0]), app=ALERTS
                ),
                purpose="join_confirm", user_id=resumed[0],
            )
        else:
            await _send(db, client, address=address, body=messages.contact_help(),
                        purpose="reply", user_id=None)

    else:
        await _send(db, client, address=address, body=messages.contact_help(),
                    purpose="reply", user_id=None)


async def _traveller_text(
    db: AsyncSession, clients: Clients, address: str, command: commands.Command
) -> None:
    """A text to the main app: the traveller's commands, plus contacts who joined here before MeriAlert."""
    client = clients[MAIN]
    sub = await store.subscriber_by_address(db, address)

    if command.kind == "sos":
        if sub:  # linked, subscribed or not: an SOS is never refused over billing
            await _sos_by_text(db, clients, sub.user_id, address)
        else:
            await _send(db, client, address=address, body=messages.not_linked(),
                        purpose="reply", user_id=None)

    elif command.kind == "safe":
        if sub:
            await _safe_by_text(db, clients, sub.user_id, address)
        else:
            await _send(db, client, address=address, body=messages.not_linked(),
                        purpose="reply", user_id=None)

    elif command.kind == "join":
        await _join(db, client, address, command.argument)

    elif command.kind == "stop":
        stopped_for = await store.stop_contact_links(db, address, MAIN)
        if stopped_for:
            names = [await store.traveller_name(db, uid) for uid in stopped_for]
            await _send(db, client, address=address,
                        body=messages.contact_stopped(travellers=names),
                        purpose="reply", user_id=stopped_for[0])
        if sub and sub.active:
            # Applink sends the un-subscription message itself.
            try:
                new_status = await client.set_subscription(address, subscribe=False)
                await store.set_status_by_address(db, address, new_status)
            except ApplinkError as problem:
                logger.warning("sms stop: unsubscribe failed %s", problem.code)

    elif command.kind == "start":
        if sub and not sub.active:
            # They asked, by text, from the linked SIM: that is consent.
            # Applink sends the welcome message itself.
            try:
                new_status = await client.set_subscription(address, subscribe=True)
                await store.set_status_by_address(db, address, new_status)
            except ApplinkError as problem:
                logger.warning("sms start: subscribe failed %s", problem.code)
        elif not sub:
            await _send(db, client, address=address, body=messages.not_linked(),
                        purpose="reply", user_id=None)

    else:
        await _send(db, client, address=address, body=messages.help_text(),
                    purpose="reply", user_id=sub.user_id if sub else None)


async def handle_delivery_report(body: dict[str, Any]) -> None:
    """Either app's report: request ids are Applink's own, unique across apps."""
    request_id = str(body.get("requestId") or "")
    delivery = str(body.get("deliveryStatus") or "").upper()
    if not request_id or not delivery:
        return
    async with AsyncSessionLocal() as db:
        matched = await store.record_delivery(db, request_id, delivery)
        await db.commit()
    if not matched:
        logger.info("delivery report for unknown request %s", request_id)


async def handle_subscription_notice(body: dict[str, Any], app: str = MAIN) -> None:
    address = numbers.clean(str(body.get("subscriberId") or ""))
    new_status = normalize_status(body.get("status"), default="")
    if not address or not new_status:
        return
    if app == ALERTS:
        await _contact_subscription(address, new_status)
        return
    async with AsyncSessionLocal() as db:
        user_id = await store.set_status_by_address(db, address, new_status)
        await db.commit()
    if user_id:
        logger.info("subscription notice %s for %s (known)", new_status, numbers.redact(address))
    else:
        # Logged with the id's *shape*, never the id: this is how the 26 Nov
        # mismatch is diagnosed. `status()` reconciles with Applink regardless.
        logger.warning(
            "subscription notice %s matched no subscriber; id %s",
            new_status, numbers.shape(address),
        )


async def _contact_subscription(address: str, new_status: str) -> None:
    """
    A contact joined or left MeriAlert (`START mguard` / `STOP mguard`, both
    handled by Applink itself; this notice is all we hear of them).

    Leaving stops every link they have through MeriAlert. Coming back turns
    their stopped links on again. A first-time START matches no link -- we don't
    know who they are until they text their join code -- and is only logged.
    """
    async with AsyncSessionLocal() as db:
        if new_status in store.ACTIVE:
            changed = await store.resume_contact_links(db, address, ALERTS)
        elif new_status in ("UNREGISTERED", "TEMPORARY_BLOCKED"):
            changed = await store.stop_contact_links(db, address, ALERTS)
        else:
            changed = []
        await db.commit()
    logger.info(
        "alerts subscription %s for %s: %d link(s) changed",
        new_status, numbers.redact(address), len(changed),
    )
