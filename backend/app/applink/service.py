"""
The SMS Safety Net flows.

    turn on        request_code / confirm_code        (OTP -> Applink subscription)
    invite         invite_contact                     (code the contact texts back)
    SOS            text_contacts_about_sos            (in-app SOS and SOS-by-text)
    journey        text_check_in / text_guardian      (Journey Guardian's rungs)
    inbound        handle_incoming_text               (every text to 21213)
                   handle_delivery_report, handle_subscription_notice

One Applink app and one plan (Meridian, APP_019172) for both roles. Whoever pays
for it can be a traveller, someone's emergency contact, or both on one number.
When a number's plan ends its contact alerts end too, because Applink only lets
us text subscribers. `_apply_plan` keeps the two in step.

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
import re
import time
from collections import deque
from datetime import datetime, timedelta, timezone
from typing import Any, Final

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.applink import commands, messages, numbers, store
from app.applink.client import (
    ApplinkClient,
    ApplinkError,
    SendResult,
    is_configured,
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
    )
    return result.ok


# ------------------------------------------------------------------ turn on


def _require_configured() -> None:
    if not is_configured():
        raise SafetyNetError("SMS Safety Net is not available on this server yet.", status=503)


async def _sync_links(db: AsyncSession, address: str, status: str) -> int:
    """
    Turn this number's contact alerts on or off to match its plan.

    A contact whose plan has ended can't be texted (E1951), so the traveller
    must not be shown "SMS alerts on" for them. Statuses that mean neither "on"
    nor "ended" (a charge still pending) change nothing.
    """
    if status in store.ACTIVE:
        return len(await store.resume_contact_links(db, address))
    if status in ("UNREGISTERED", "TEMPORARY_BLOCKED"):
        return len(await store.stop_contact_links(db, address))
    return 0


async def _apply_plan(db: AsyncSession, address: str, status: str) -> tuple[str | None, int]:
    """
    Record a number's plan status for both of its possible roles. Returns the
    traveller it belongs to (None if it is only a contact's), and how many
    contact links changed.
    """
    user_id = await store.set_status_by_address(db, address, status)
    return user_id, await _sync_links(db, address, status)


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
        await _apply_plan(db, sub.subscriber_id, live)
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
        "price": settings.APPLINK_PRICE,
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
            logger.warning(
                "otp request for %s failed: %s (%s)",
                numbers.redact(address), problem.code, _safe_detail(problem.detail),
            )
            raise SafetyNetError(
                _otp_request_failure(problem.code),
                status=409 if problem.code == OTP_ALREADY_REGISTERED else 502,
            ) from None

    await store.start_otp(db, user_id, reference=reference, hint=numbers.hint(address))
    await db.commit()
    return {"sent": True, "number_hint": numbers.hint(address), "expires_in_seconds": 300}


#: Not in Applink's published list. Live test, 30 Nov: a number that already had
#: the plan got this from `/otp/request`; the same number got a code on 26 Nov,
#: when it had no plan. Ideamart documents it as "user already registered".
#: It says nothing about who owns the number, so it must never link anyone.
OTP_ALREADY_REGISTERED: Final = "E1351"


def _safe_detail(detail: str) -> str:
    """Applink's `statusDetail` for the log, without addresses or long numbers."""
    detail = re.sub(r"tel:\S+|\d{5,}", "***", " ".join(detail.split()))
    return detail[:120] or "no detail"


def _otp_request_failure(code: str) -> str:
    if code == OTP_ALREADY_REGISTERED:
        return messages.otp_already_registered()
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
    await _sync_links(db, numbers.clean(verified.subscriber_id), verified.subscription_status)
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
        await _apply_plan(db, sub.subscriber_id, new_status)
        await db.commit()
    return await status(db, user_id)


# ------------------------------------------------------------------ invites


async def invite_contact(db: AsyncSession, user_id: str, contact_id: str) -> dict[str, Any]:
    if not await store.owns_contact(db, user_id, contact_id):
        raise SafetyNetError("No such contact.", status=404)
    code = await store.create_invite(db, user_id, contact_id)
    name = await store.traveller_name(db, user_id)
    await db.commit()
    return {
        "contact_id": contact_id,
        "code": code,
        "expires_in_days": store.INVITE_LIFETIME.days,
        "message": messages.invite(traveller=name, code=code),
    }


# ---------------------------------------------------------------------- SOS


async def text_contacts_about_sos(
    db: AsyncSession,
    client: ApplinkClient,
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
            client,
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
    if not is_configured():
        return

    async def run() -> None:
        try:
            async with AsyncSessionLocal() as db, ApplinkClient() as client:
                await text_contacts_about_sos(
                    db,
                    client,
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


async def _sos_by_text(db: AsyncSession, client: ApplinkClient, user_id: str, reply_to: str) -> None:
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
        db, client, user_id=user_id, incident_id=incident_id, lat=lat, lon=lon, at=at
    )
    await _send(
        db,
        client,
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
    if not is_configured():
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
    async with ApplinkClient() as client:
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


async def _safe_by_text(db: AsyncSession, client: ApplinkClient, user_id: str, reply_to: str) -> None:
    from app.api.v1.endpoints.journeys import _CHECK_IN
    from app.journeys.deadline import ANSWER_EXTENSION, MAX_DEADLINE

    open_q = (await db.execute(_OPEN_QUESTION, {"uid": user_id})).one_or_none()
    if open_q is None:
        await _send(db, client, address=reply_to, body=messages.nothing_to_answer(),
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
        db, client, address=reply_to,
        body=messages.fit("Meridian: thanks, we've noted you're safe."),
        purpose="reply", user_id=user_id, journey_id=open_q.journey_id,
    )
    # The guardian was already alarmed: tell them it's over.
    if open_q.contacts_notified_at is not None:
        guardian = await store.guardian_recipient(db, open_q.journey_id)
        if guardian:
            await _send(
                db, client, address=guardian.address,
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


async def handle_incoming_text(body: dict[str, Any]) -> None:
    """One text to 21213. Runs after the callback has already answered S1000."""
    address = numbers.clean(str(body.get("sourceAddress") or ""))
    request_id = str(body.get("requestId") or "")
    if not address:
        return

    async with AsyncSessionLocal() as db, ApplinkClient() as client:
        if request_id and not await store.first_time_seen(db, request_id):
            logger.info("applink mo %s already handled", request_id)
            return
        await db.commit()

        command = commands.parse(str(body.get("message") or ""))
        sub = await store.subscriber_by_address(db, address)
        logger.info("applink mo %s from %s: %s", request_id, numbers.redact(address), command.kind)

        try:
            if command.kind == "sos":
                if sub:  # linked, subscribed or not: an SOS is never refused over billing
                    await _sos_by_text(db, client, sub.user_id, address)
                else:
                    await _send(db, client, address=address, body=messages.not_linked(),
                                purpose="reply", user_id=None)

            elif command.kind == "safe":
                if sub:
                    await _safe_by_text(db, client, sub.user_id, address)
                else:
                    await _send(db, client, address=address, body=messages.not_linked(),
                                purpose="reply", user_id=None)

            elif command.kind == "join":
                user_id = None
                if command.argument and not _joins_locked():
                    user_id = await store.redeem_invite(db, command.argument, address)
                if user_id:
                    await _send(
                        db, client, address=address,
                        body=messages.join_confirmed(traveller=await store.traveller_name(db, user_id)),
                        purpose="join_confirm", user_id=user_id,
                    )
                else:
                    _FAILED_JOINS.append(time.monotonic())
                    await _send(db, client, address=address, body=messages.join_failed(),
                                purpose="reply", user_id=None)

            elif command.kind == "stop":
                await _stop_by_text(db, client, address, sub.user_id if sub else None)

            elif command.kind == "start":
                # Only a subscriber's text reaches us, so their plan is already
                # on: bring back any paused contact alerts. Never subscribe from
                # here. That charges them, and nothing has told them the price.
                resumed = await store.resume_contact_links(db, address)
                if resumed:
                    await _send(
                        db, client, address=address,
                        body=messages.join_confirmed(
                            traveller=await store.traveller_name(db, resumed[0])
                        ),
                        purpose="join_confirm", user_id=resumed[0],
                    )
                else:
                    await _send(db, client, address=address, body=messages.how_to_start(),
                                purpose="reply", user_id=sub.user_id if sub else None)

            else:
                await _send(db, client, address=address, body=messages.help_text(),
                            purpose="reply", user_id=sub.user_id if sub else None)

            await db.commit()
        except Exception:  # noqa: BLE001 - logged; the callback already answered
            await db.rollback()
            logger.exception("applink mo %s (%s) failed", request_id, command.kind)


async def _stop_by_text(
    db: AsyncSession, client: ApplinkClient, address: str, user_id: str | None
) -> None:
    """
    `meridian stop`, our own spelling. Applink handles `STOP meridian` itself.

    Always cancels the plan, whoever texted. Someone who is only a contact has no
    subscriber row but still pays, so ending just their alerts would leave them
    paying for nothing.
    """
    stopped_for = await store.stop_contact_links(db, address)
    if stopped_for:
        # Before unsubscribing: once the plan has ended we may not text them.
        names = [await store.traveller_name(db, uid) for uid in stopped_for]
        await _send(db, client, address=address,
                    body=messages.contact_stopped(travellers=names),
                    purpose="reply", user_id=stopped_for[0])
    try:
        # Applink sends the un-subscription message itself.
        new_status = await client.set_subscription(address, subscribe=False)
    except ApplinkError as problem:
        logger.warning("sms stop: unsubscribe failed %s", problem.code)
        await _send(db, client, address=address, body=messages.stop_failed(),
                    purpose="reply", user_id=user_id)
        return
    await _apply_plan(db, address, new_status)


async def handle_delivery_report(body: dict[str, Any]) -> None:
    request_id = str(body.get("requestId") or "")
    delivery = str(body.get("deliveryStatus") or "").upper()
    if not request_id or not delivery:
        return
    async with AsyncSessionLocal() as db:
        matched = await store.record_delivery(db, request_id, delivery)
        await db.commit()
    if not matched:
        logger.info("delivery report for unknown request %s", request_id)


async def handle_subscription_notice(body: dict[str, Any]) -> None:
    """
    A number's plan started, ended or was paused. Applink handles
    `START meridian` and `STOP meridian` itself, so this is all we hear of them.

    A contact's first START matches nothing, because we don't know who they are
    until they text their join code. It is only logged.
    """
    address = numbers.clean(str(body.get("subscriberId") or ""))
    new_status = normalize_status(body.get("status"), default="")
    if not address or not new_status:
        return
    async with AsyncSessionLocal() as db:
        user_id, links = await _apply_plan(db, address, new_status)
        await db.commit()
    if user_id or links:
        logger.info(
            "subscription notice %s for %s: traveller %s, %d contact link(s) changed",
            new_status, numbers.redact(address), "known" if user_id else "none", links,
        )
    else:
        # Logged with the id's *shape*, never the id, to diagnose a mismatch like
        # the one on 26 Nov. Expected for a contact's first START.
        logger.warning(
            "subscription notice %s matched no traveller or contact link; id %s",
            new_status, numbers.shape(address),
        )
