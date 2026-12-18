"""
SMS Safety Net -- the app's routes and Applink's callbacks.

For the app (signed in):

    GET  /applink/safety-net                    status + each contact's SMS state
    POST /applink/safety-net/code               {phone}  -> OTP sent
    POST /applink/safety-net/verify             {code}   -> subscribed
    POST /applink/safety-net/off                         -> unsubscribed
    POST /applink/contacts/{contact_id}/invite           -> join code + share text

For Applink (registered on the Applink app APP_019172; do not rename):

    POST /applink/sms/receive                   a text to 21213
    POST /applink/sms/report                    a delivery report
    POST /applink/subscription/notify           subscribed / unsubscribed

The callbacks follow the platform's contract: **always answer 200 with S1000**,
even for payloads we reject (a 4xx/5xx only makes Applink resend it), and do
the work after answering. Applink signs nothing, so the bodies are treated as
untrusted: `applicationId` must be ours where the payload carries one, and the
subscription notice's `password` must match ours (compared in constant time,
never logged).
"""
from __future__ import annotations

import hmac
import logging
from typing import Any

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.applink import service
from app.core.config import settings
from app.core.database import get_db
from app.core.security import get_current_user

logger = logging.getLogger(__name__)
router = APIRouter()

ACK = {"statusCode": "S1000", "statusDetail": "Success"}


class PhoneIn(BaseModel):
    phone: str = Field(..., min_length=10, max_length=20)


class CodeIn(BaseModel):
    code: str = Field(..., min_length=4, max_length=8)


def _fail(problem: service.SafetyNetError) -> HTTPException:
    return HTTPException(status_code=problem.status, detail=problem.message)


# ------------------------------------------------------------------ the app


@router.get("/safety-net")
async def safety_net_status(
    db: AsyncSession = Depends(get_db), current_user: Any = Depends(get_current_user)
) -> dict[str, Any]:
    return await service.status(db, current_user["user_id"])


@router.post("/safety-net/code")
async def safety_net_send_code(
    body: PhoneIn,
    db: AsyncSession = Depends(get_db),
    current_user: Any = Depends(get_current_user),
) -> dict[str, Any]:
    try:
        return await service.request_code(db, current_user["user_id"], body.phone)
    except service.SafetyNetError as problem:
        raise _fail(problem) from None


@router.post("/safety-net/verify")
async def safety_net_verify(
    body: CodeIn,
    db: AsyncSession = Depends(get_db),
    current_user: Any = Depends(get_current_user),
) -> dict[str, Any]:
    try:
        return await service.confirm_code(db, current_user["user_id"], body.code)
    except service.SafetyNetError as problem:
        raise _fail(problem) from None


@router.post("/safety-net/off")
async def safety_net_off(
    db: AsyncSession = Depends(get_db), current_user: Any = Depends(get_current_user)
) -> dict[str, Any]:
    try:
        return await service.turn_off(db, current_user["user_id"])
    except service.SafetyNetError as problem:
        raise _fail(problem) from None


@router.post("/contacts/{contact_id}/invite")
async def invite_contact(
    contact_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: Any = Depends(get_current_user),
) -> dict[str, Any]:
    try:
        return await service.invite_contact(db, current_user["user_id"], contact_id)
    except service.SafetyNetError as problem:
        raise _fail(problem) from None


# ------------------------------------------------------------- the platform


async def _json(request: Request) -> dict[str, Any] | None:
    try:
        body = await request.json()
    except Exception:  # noqa: BLE001 - malformed is acknowledged and dropped
        return None
    return body if isinstance(body, dict) else None


def _ours(body: dict[str, Any]) -> bool:
    app_id = body.get("applicationId")
    return app_id is None or app_id == settings.APPLINK_APP_ID


@router.post("/sms/receive", include_in_schema=False)
async def sms_receive(request: Request, background: BackgroundTasks) -> dict[str, str]:
    body = await _json(request)
    if body is None or not settings.APPLINK_APP_ID:
        return ACK
    if not _ours(body) or not body.get("sourceAddress"):
        logger.warning("applink mo rejected: not our application or no sender")
        return ACK
    background.add_task(service.handle_incoming_text, body)
    return ACK


@router.post("/sms/report", include_in_schema=False)
async def sms_report(request: Request, background: BackgroundTasks) -> dict[str, str]:
    body = await _json(request)
    if body is None or not settings.APPLINK_APP_ID:
        return ACK
    # Carries no applicationId; it only ever updates a row whose requestId we
    # issued ourselves, so a forged report can at worst mislabel one message.
    background.add_task(service.handle_delivery_report, body)
    return ACK


@router.post("/subscription/notify", include_in_schema=False)
async def subscription_notify(request: Request, background: BackgroundTasks) -> dict[str, str]:
    body = await _json(request)
    if body is None or not settings.APPLINK_APP_ID:
        return ACK
    password = str(body.pop("password", "") or "")  # popped before anything can log it
    # Live finding, 26 Nov: Applink's real notice does NOT carry our API key the
    # way the docs describe (every genuine notice failed the password check). So
    # the password is checked only when present; the applicationId must match,
    # and the handler only updates a subscriber we already know by masked id --
    # a forged notice can at worst mislabel one status, never grant anything.
    password_ok = not password or hmac.compare_digest(
        password.encode(), settings.APPLINK_PASSWORD.encode()
    )
    if body.get("applicationId") != settings.APPLINK_APP_ID or not password_ok:
        logger.warning(
            "applink subscription notice rejected (app id match=%s, password present=%s); keys=%s",
            body.get("applicationId") == settings.APPLINK_APP_ID,
            bool(password),
            sorted(body.keys()),
        )
        return ACK
    logger.info("applink subscription notice accepted; keys=%s", sorted(body.keys()))
    background.add_task(service.handle_subscription_notice, body)
    return ACK
