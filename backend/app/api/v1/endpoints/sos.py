"""
SOS Emergency endpoints
"""
import json
import logging
from datetime import datetime, timezone
from sqlalchemy import text
from fastapi import APIRouter, Depends, HTTPException, status, UploadFile, File, Form
from sqlalchemy.ext.asyncio import AsyncSession
from typing import Optional, Any, Final
from app.core.database import get_db
from app.core.security import get_current_user
from app.schemas.sos import (
    SOSTriggerRequest,
    SOSResponse,
    SOSHistoryEntry,
    SOSHistoryResponse,
    SOSSmsDelivery,
)
from app.services.sos_service import sos_service
from app.applink import service as applink_service
from app.applink import store as applink_store

logger = logging.getLogger(__name__)

router = APIRouter()


# Defect 9. The name an emergency contact reads, and where it has to come from.
#
# `email_service` prints this string in the alert's **subject**
# (`EMERGENCY: {user_name} needs help`) and five more times in the body,
# including the instruction *"Try calling {user_name}."* It is the only name the
# alert ever carries, so it is the one field here that a stranger acts on.
#
# This used to be `email.split("@")[0]`, invented by an auto-provisioning block
# that wrote a mirror row into `public.users` on first SOS. That produced
# alerts reading *"EMERGENCY: nakib1990saleh needs help"* -- a real row, found
# and recorded by migration 20261010160000 while it was fixing the GD form for
# the same reason. It also never self-healed: the block only ran when the mirror
# row was absent, so editing your name in the app updated `profiles` and left
# the alert saying the derived string forever.
#
# `public.profiles` is the app's profile table. `auth.service.ts` writes `name`
# at registration and `EditProfileScreen` edits it, so it is both correct and
# current. Raw SQL rather than a model because the backend has no `profiles`
# model and does not need one for a single column.
_NAME_SQL: Final = text("select name from public.profiles where id = :uid")


async def _display_name(db: AsyncSession, user_id: str, email: str | None) -> str:
    """
    The complainant's name for the alert, or an honest substitute.

    Falls back to the **whole email address**, never a part of one. An address
    is a true and complete identifier that the contact may well recognise, and
    it is visibly an address rather than something shaped like a name -- which
    is the distinction the old code got wrong. A plausible-looking wrong name is
    worse than an obviously mechanical one, in an email whose whole purpose is
    to tell somebody who needs help.

    A missing `profiles` row means registration did not complete normally, so it
    is logged. It does not raise: an SOS is not the moment to refuse to send an
    alert over a display string.
    """
    row = (await db.execute(_NAME_SQL, {"uid": str(user_id)})).first()
    if row and row[0] and row[0].strip():
        return row[0].strip()

    logger.warning(
        "No profiles.name for user %s; alert will identify them by email. "
        "A profile row should exist from registration.",
        user_id,
    )
    return email or "A Meridian user"


@router.post("/trigger", status_code=status.HTTP_201_CREATED)
async def trigger_sos(
    latitude: float = Form(...),
    longitude: float = Form(...),
    video: Optional[UploadFile] = File(None),
    # B8 / S18. Whether a hot word started this, rather than the button or the
    # shake. Defaults false, so every existing caller is unchanged.
    voice_activated: bool = Form(False),
    db: AsyncSession = Depends(get_db),
    current_user: Any = Depends(get_current_user)
):
    """
    Trigger SOS emergency
    - Get emergency contacts
    - Send email alerts with video attachment (if provided)
    - Video must be less than 25MB
    """
    try:
        # current_user from security is a dict {"user_id": ..., "email": ...}.
        # `user_id` is the Supabase JWT's `sub` -- the auth.users id, which is
        # what every user_id column in the schema actually references. Nothing
        # needs to be provisioned first; see `_display_name` above for what the
        # block that used to sit here was really doing, and defect 9.
        user_id = current_user["user_id"]
        user_name = await _display_name(db, user_id, current_user.get("email"))

        location = {
            "latitude": latitude,
            "longitude": longitude
        }

        result = await sos_service.trigger_sos_alert(
            user_id=user_id,
            user_name=user_name,
            location=location,
            video_file=video,
            db=db,
            voice_activated=voice_activated,
        )

        # SMS Safety Net: text every contact who opted in by SMS. Started here,
        # before the success check, because it must go out even when the email
        # half failed -- that is exactly the case SMS is the backup for.
        applink_service.spawn_sos_texts(
            user_id=user_id,
            incident_id=result.get("incident_id"),
            lat=latitude,
            lon=longitude,
        )

        if not result["success"]:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=result["message"]
            )

        return {
            "message": result["message"],
            "contacts_notified": result["contacts_notified"],
            # The station's name, or None when none was emailed. Leaving it out
            # made the app say "None in range" even when one had been.
            "police_station": result.get("police_station"),
            "video_attached": result.get("video_attached", False),
            "location": location,
            # Defect 35: the id of the row now written to sos_incidents. None
            # means the alert went out but the audit write failed, which is worth
            # being able to tell apart from the alert itself failing.
            "incident_id": result.get("incident_id"),
        }

    except HTTPException:
        raise
    except Exception as e:
        print(f"❌ SOS TRIGGER ERROR: {str(e)}")
        import traceback
        traceback.print_exc()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to trigger SOS: {str(e)}"
        )


# ---------------------------------------------------------------------------
# D09 — "the alert was delivered, and here is the record"
# ---------------------------------------------------------------------------

# Raw SQL for one reason: `location` is a PostGIS geography, and reading it through
# the ORM hands back WKB that then needs decoding. `ST_Y`/`ST_X` in the query is
# what `scoring/surface_db.py` already does, and `extensions` is the schema PostGIS
# lives in on this Supabase project.
_HISTORY: Final = text(
    """
    select id, timestamp, status, voice_activated, contacts_notified,
           extensions.ST_Y(location::extensions.geometry) as lat,
           extensions.ST_X(location::extensions.geometry) as lon
    from public.sos_incidents
    where user_id = :user_id
    order by timestamp desc
    limit :limit
    """
)


def _as_utc(at: datetime) -> datetime:
    """
    `sos_incidents.timestamp` has no time zone and holds UTC. Sent without one,
    the app reads it as local time: 5:09 PM in Dhaka showed as 11:09 AM.
    """
    return at.replace(tzinfo=timezone.utc) if at.tzinfo is None else at


def _contact_count(blob: dict[str, Any]) -> int:
    """
    Contacts emailed, without the police station's inbox.

    Older rows only have the total, so it is capped at how many contacts there
    were. Subtracting the station would undercount when its inbox is also a
    contact's, because that address was only emailed once.
    """
    if blob.get("contact_count") is not None:
        return int(blob["contact_count"])
    total = int(blob.get("recipient_count") or 0)
    ids = blob.get("contact_ids")
    return min(total, len(ids)) if isinstance(ids, list) else total


def _entry(row: Any) -> SOSHistoryEntry:
    """
    One row to one history entry, tolerating every shape `contacts_notified` has had.

    Three shapes exist in this column. Rows written since defect 35 hold the JSON
    object the schema documents. Rows older than it hold null. And nothing stops a
    future writer putting a bare list there, which is what the column's name
    suggests. All three have to render, because an audit trail that fails to display
    its own oldest rows is not much of an audit trail — so an unreadable blob
    degrades to "delivered: not recorded" rather than to a 500.
    """
    blob: dict[str, Any] = {}
    if row.contacts_notified:
        try:
            parsed = json.loads(row.contacts_notified)
            if isinstance(parsed, dict):
                blob = parsed
        except (ValueError, TypeError):
            logger.warning("sos_incident %s has unparseable contacts_notified", row.id)

    return SOSHistoryEntry(
        id=str(row.id),
        timestamp=_as_utc(row.timestamp),
        latitude=float(row.lat),
        longitude=float(row.lon),
        status=row.status or "active",
        voice_activated=bool(row.voice_activated),
        delivered=blob.get("delivered"),
        recipient_count=_contact_count(blob),
        police_station_count=int(blob.get("police_station_count") or 0),
        video_attached=bool(blob.get("video_attached")),
    )


@router.get("/history", response_model=SOSHistoryResponse)
async def sos_history(
    limit: int = 50,
    db: AsyncSession = Depends(get_db),
    current_user: Any = Depends(get_current_user),
) -> SOSHistoryResponse:
    """
    This user's own past SOS alerts, most recent first.

    **Scoped to the caller by `user_id` in the WHERE clause, not by a filter applied
    afterwards.** An SOS record says where somebody was at a moment they were
    frightened; there is no route to anyone else's.

    `user_id` is the Supabase JWT's `sub`, which is exactly the value
    `trigger_sos` writes, so this matches without any mapping. The column's foreign
    key points at the `public.users` mirror rather than at `auth.users` — real debt,
    owned by ADR 0003 — but the *value* is the auth user id either way, which is why
    this needed no migration.

    No empty-list special case: zero alerts is a count of zero, and the screen says
    so in words. A 404 would mean "no such thing as your history", which is wrong.
    """
    rows = await db.execute(
        _HISTORY,
        {"user_id": current_user["user_id"], "limit": max(1, min(limit, 200))},
    )
    incidents = [_entry(row) for row in rows]

    # SMS Safety Net: what happened to each SMS, per contact. One query for the
    # whole page rather than one per incident.
    texts = await applink_store.sos_deliveries(db, [i.id for i in incidents])
    for incident in incidents:
        incident.sms = [
            SOSSmsDelivery(
                contact=t["contact"] or "A contact",
                state=_sms_state(t["status_code"], t["delivery_status"]),
                delivered_at=t["delivered_at"],
            )
            for t in texts.get(incident.id, [])
        ]
    return SOSHistoryResponse(count=len(incidents), incidents=incidents)


def _sms_state(status_code: str | None, delivery_status: str | None) -> str:
    """`delivered`, `failed` or `sent` (accepted, no delivery report yet)."""
    if delivery_status == "DELIVERED":
        return "delivered"
    if delivery_status in ("EXPIRED", "DELETED", "UNDELIVERABLE", "REJECTED"):
        return "failed"
    if not (status_code or "").startswith("S"):
        return "failed"
    return "sent"
