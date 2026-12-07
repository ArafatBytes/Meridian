"""
The SMS Safety Net tables, read and written.

Raw SQL, like the rest of the journey and SOS code (see `endpoints/journeys.py`
for why). Every function takes the session it runs in and never commits:
committing is the caller's decision, so a flow that touches three tables either
lands whole or not at all.

The tables are defined and explained in
`migrations/versions/20261126120000__sms_safety_net.sql`.

`applink_contact_links.app` is left over from a second Applink app (MeriAlert,
27-30 Nov 2026), dropped because it could not be free. Addresses are masked per
app, so a link made through it can't be texted through Meridian. Finding someone
to text, stopping and resuming are therefore all limited to `app = 'main'`.
"""
from __future__ import annotations

import secrets
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any, Final

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

#: How long a contact has to text back their join code.
INVITE_LIFETIME: Final = timedelta(days=7)

#: Statuses in which the traveller's subscription is on. Applink's own rule:
#: only REGISTERED and TRIAL mean the subscriber can use the service.
ACTIVE: Final = ("REGISTERED", "TRIAL")

_TRAVELLER_NAME: Final = """
    coalesce(
        nullif(trim(p.name), ''),
        nullif(trim(u.raw_user_meta_data->>'name'), ''),
        split_part(u.email, '@', 1)
    )
"""


@dataclass(frozen=True)
class Subscriber:
    user_id: str
    subscriber_id: str | None
    status: str
    number_hint: str | None
    otp_reference: str | None
    otp_requested_at: datetime | None
    otp_attempts: int

    @property
    def active(self) -> bool:
        return self.status in ACTIVE and bool(self.subscriber_id)


@dataclass(frozen=True)
class Recipient:
    """An opted-in contact we can text."""

    contact_id: str
    user_id: str
    address: str


# ------------------------------------------------------------- subscribers


async def get_subscriber(db: AsyncSession, user_id: str) -> Subscriber | None:
    row = (
        await db.execute(
            text(
                """
                select user_id::text, subscriber_id, status, number_hint,
                       otp_reference, otp_requested_at, otp_attempts
                  from public.applink_subscribers where user_id = :uid
                """
            ),
            {"uid": user_id},
        )
    ).one_or_none()
    return Subscriber(*row) if row else None


async def subscriber_by_address(db: AsyncSession, address: str) -> Subscriber | None:
    row = (
        await db.execute(
            text(
                """
                select user_id::text, subscriber_id, status, number_hint,
                       otp_reference, otp_requested_at, otp_attempts
                  from public.applink_subscribers where subscriber_id = :addr
                """
            ),
            {"addr": address},
        )
    ).one_or_none()
    return Subscriber(*row) if row else None


async def start_otp(db: AsyncSession, user_id: str, *, reference: str, hint: str) -> None:
    await db.execute(
        text(
            """
            insert into public.applink_subscribers
                (user_id, status, number_hint, otp_reference, otp_requested_at, otp_attempts)
            values (:uid, 'PENDING_OTP', :hint, :ref, now(), 0)
            on conflict (user_id) do update
               set number_hint = excluded.number_hint,
                   otp_reference = excluded.otp_reference,
                   otp_requested_at = now(),
                   otp_attempts = 0,
                   -- A re-verification of an already-active subscriber keeps
                   -- them active until the new code is entered.
                   status = case when applink_subscribers.status in ('REGISTERED', 'TRIAL')
                                 then applink_subscribers.status else 'PENDING_OTP' end,
                   updated_at = now()
            """
        ),
        {"uid": user_id, "hint": hint, "ref": reference},
    )


async def count_otp_attempt(db: AsyncSession, user_id: str) -> None:
    await db.execute(
        text(
            "update public.applink_subscribers set otp_attempts = otp_attempts + 1, "
            "updated_at = now() where user_id = :uid"
        ),
        {"uid": user_id},
    )


async def mark_verified(
    db: AsyncSession, user_id: str, *, subscriber_id: str, status: str
) -> None:
    # One Applink identity belongs to one Meridian account. If this number was
    # verified under another account before, that link is released: whoever
    # holds the SIM and the OTP is the owner now.
    await db.execute(
        text(
            "update public.applink_subscribers set subscriber_id = null, status = 'UNREGISTERED', "
            "updated_at = now() where subscriber_id = :sid and user_id <> :uid"
        ),
        {"sid": subscriber_id, "uid": user_id},
    )
    await db.execute(
        text(
            """
            update public.applink_subscribers
               set subscriber_id = :sid, status = :status,
                   otp_reference = null, otp_attempts = 0,
                   subscribed_at = coalesce(subscribed_at, now()), updated_at = now()
             where user_id = :uid
            """
        ),
        {"sid": subscriber_id, "status": status, "uid": user_id},
    )


async def set_status_by_address(db: AsyncSession, address: str, status: str) -> str | None:
    """
    From the subscription notification. Returns the user id, if we know them.

    Exact match first; then the same comparison on both sides with whitespace,
    `tel:` prefix case and URL-encoding normalised away (see `numbers.canonical`).
    """
    from app.applink.numbers import canonical

    sql = text(
        """
        update public.applink_subscribers set status = :status, updated_at = now()
         where subscriber_id = :addr
        returning user_id::text
        """
    )
    row = (await db.execute(sql, {"status": status, "addr": address})).one_or_none()
    if row:
        return row[0]
    wanted = canonical(address)
    candidates = (
        await db.execute(
            text("select subscriber_id from public.applink_subscribers where subscriber_id is not null")
        )
    ).scalars().all()
    for stored in candidates:
        if canonical(stored) == wanted:
            row = (await db.execute(sql, {"status": status, "addr": stored})).one_or_none()
            return row[0] if row else None
    return None


# ---------------------------------------------------------------- contacts


async def owns_contact(db: AsyncSession, user_id: str, contact_id: str) -> bool:
    row = (
        await db.execute(
            text(
                "select 1 from public.emergency_contacts where id = cast(:cid as uuid) "
                "and user_id = cast(:uid as uuid)"
            ),
            {"cid": contact_id, "uid": user_id},
        )
    ).one_or_none()
    return row is not None


async def create_invite(db: AsyncSession, user_id: str, contact_id: str) -> str:
    """
    A fresh six-digit code for this contact, replacing any earlier one.

    Re-inviting an active contact keeps them active (the old address stays until
    they join again with the new code), so a resend never silently switches
    somebody's alerts off.
    """
    for _ in range(8):
        code = f"{secrets.randbelow(1_000_000):06d}"
        taken = (
            await db.execute(
                text("select 1 from public.applink_contact_links where invite_code = :c"),
                {"c": code},
            )
        ).one_or_none()
        if taken:
            continue
        await db.execute(
            text(
                """
                insert into public.applink_contact_links
                    (contact_id, user_id, invite_code, invite_expires_at, status, invited_at)
                values (cast(:cid as uuid), cast(:uid as uuid), :code, :exp, 'invited', now())
                on conflict (contact_id) do update
                   set invite_code = excluded.invite_code,
                       invite_expires_at = excluded.invite_expires_at,
                       invited_at = now(),
                       status = case when applink_contact_links.status = 'active'
                                      and applink_contact_links.app = 'main'
                                     then 'active' else 'invited' end,
                       updated_at = now()
                """
            ),
            {
                "cid": contact_id,
                "uid": user_id,
                "code": code,
                "exp": datetime.now(timezone.utc) + INVITE_LIFETIME,
            },
        )
        return code
    raise RuntimeError("could not find a free invite code")


async def redeem_invite(db: AsyncSession, code: str, address: str) -> str | None:
    """
    Link the texting phone to the invite. Single use: the code is cleared.
    Returns the traveller's user id, or None for a wrong or expired code.
    """
    row = (
        await db.execute(
            text(
                """
                update public.applink_contact_links
                   set address = :addr, app = 'main', status = 'active', linked_at = now(),
                       invite_code = null, invite_expires_at = null, updated_at = now()
                 where invite_code = :code and invite_expires_at > now()
                returning user_id::text
                """
            ),
            {"addr": address, "code": code},
        )
    ).one_or_none()
    return row[0] if row else None


async def _stored_addresses(db: AsyncSession, address: str) -> list[str]:
    """
    The link addresses that are this contact.

    Exact match, plus the tolerant comparison `set_status_by_address` uses: on
    26 Nov a subscription notice's id did not match the stored one byte for
    byte (see `numbers.canonical`).
    """
    from app.applink.numbers import canonical

    stored = (
        await db.execute(
            text(
                "select distinct address from public.applink_contact_links "
                "where app = 'main' and address is not null"
            )
        )
    ).scalars().all()
    wanted = canonical(address)
    return [a for a in stored if a == address or canonical(a) == wanted]


async def stop_contact_links(db: AsyncSession, address: str) -> list[str]:
    """A contact texted STOP, or their plan ended. Returns the user ids they stopped following."""
    addresses = await _stored_addresses(db, address)
    if not addresses:
        return []
    rows = (
        await db.execute(
            text(
                """
                update public.applink_contact_links
                   set status = 'stopped', updated_at = now()
                 where app = 'main' and address = any(:addrs) and status = 'active'
                returning user_id::text
                """
            ),
            {"addrs": addresses},
        )
    ).all()
    return [r[0] for r in rows]


async def resume_contact_links(db: AsyncSession, address: str) -> list[str]:
    """
    The plan on this phone is on again, after a STOP or after Banglalink paused
    it (low balance): its earlier links come back on. Without this, one day of
    low balance would end a contact's alerts for good.
    """
    addresses = await _stored_addresses(db, address)
    if not addresses:
        return []
    rows = (
        await db.execute(
            text(
                """
                update public.applink_contact_links
                   set status = 'active', updated_at = now()
                 where app = 'main' and address = any(:addrs) and status = 'stopped'
                returning user_id::text
                """
            ),
            {"addrs": addresses},
        )
    ).all()
    return [r[0] for r in rows]


async def recipients(db: AsyncSession, user_id: str) -> list[Recipient]:
    rows = (
        await db.execute(
            text(
                """
                select l.contact_id::text, l.user_id::text, l.address
                  from public.applink_contact_links l
                  join public.emergency_contacts c on c.id = l.contact_id
                 where l.user_id = cast(:uid as uuid)
                   and l.app = 'main' and l.status = 'active' and l.address is not null
                """
            ),
            {"uid": user_id},
        )
    ).all()
    return [Recipient(*r) for r in rows]


async def guardian_recipient(db: AsyncSession, journey_id: object) -> Recipient | None:
    row = (
        await db.execute(
            text(
                """
                select l.contact_id::text, l.user_id::text, l.address
                  from public.journeys j
                  join public.applink_contact_links l on l.contact_id = j.guardian_contact_id
                 where j.journey_id = :jid
                   and l.app = 'main' and l.status = 'active' and l.address is not null
                """
            ),
            {"jid": journey_id},
        )
    ).one_or_none()
    return Recipient(*row) if row else None


async def contact_statuses(db: AsyncSession, user_id: str) -> list[dict[str, Any]]:
    rows = (
        await db.execute(
            text(
                """
                select c.id::text as contact_id, c.name,
                       -- Never "on" for someone we have no way to text.
                       case when l.status = 'active' and l.app <> 'main' then 'stopped'
                            else coalesce(l.status, 'none') end as status,
                       case when l.invite_expires_at > now() then l.invite_code end as invite_code,
                       l.invite_expires_at, l.linked_at
                  from public.emergency_contacts c
                  left join public.applink_contact_links l on l.contact_id = c.id
                 where c.user_id = cast(:uid as uuid)
                 order by c.created_at
                """
            ),
            {"uid": user_id},
        )
    ).mappings().all()
    return [dict(r) for r in rows]


# ------------------------------------------------------------------ people


async def traveller_name(db: AsyncSession, user_id: str) -> str | None:
    row = (
        await db.execute(
            text(
                f"""
                select {_TRAVELLER_NAME}
                  from auth.users u
                  left join public.profiles p on p.id = u.id
                 where u.id = cast(:uid as uuid)
                """
            ),
            {"uid": user_id},
        )
    ).one_or_none()
    return row[0] if row else None


async def last_known_position(db: AsyncSession, user_id: str) -> tuple[float, float, datetime] | None:
    """
    Where the traveller was last seen, for an SOS sent by text.

    The active journey's last heartbeat first (the freshest, and what the
    in-app SOS would have sent), then the newest device location from zone
    alerts. Never the journey's origin: "set off from here" is not "is here",
    and an SOS must not present one as the other.
    """
    row = (
        await db.execute(
            text(
                """
                select lat, lon, at from (
                    select extensions.ST_Y(last_position::extensions.geometry) as lat,
                           extensions.ST_X(last_position::extensions.geometry) as lon,
                           last_position_at as at
                      from public.journeys
                     where user_id = cast(:uid as uuid) and state = 'active'
                       and last_position is not null
                    union all
                    select extensions.ST_Y(last_location::extensions.geometry),
                           extensions.ST_X(last_location::extensions.geometry),
                           last_location_at
                      from public.push_devices
                     where user_id = cast(:uid as uuid) and last_location is not null
                ) seen
                 where at is not null
                 order by at desc
                 limit 1
                """
            ),
            {"uid": user_id},
        )
    ).one_or_none()
    return (float(row[0]), float(row[1]), row[2]) if row else None


async def user_email(db: AsyncSession, user_id: str) -> str | None:
    row = (
        await db.execute(
            text("select email from auth.users where id = cast(:uid as uuid)"), {"uid": user_id}
        )
    ).one_or_none()
    return row[0] if row else None


# -------------------------------------------------------------- SMS log


async def log_sms(
    db: AsyncSession,
    *,
    user_id: str | None,
    purpose: str,
    address: str,
    request_id: str | None,
    status_code: str,
    contact_id: str | None = None,
    sos_incident_id: str | None = None,
    journey_id: object | None = None,
) -> None:
    await db.execute(
        text(
            """
            insert into public.sms_messages
                (user_id, purpose, address, request_id, status_code,
                 contact_id, sos_incident_id, journey_id)
            values (cast(:uid as uuid), :purpose, :addr, :rid, :code,
                    cast(:cid as uuid), cast(:sid as uuid), cast(:jid as uuid))
            """
        ),
        {
            "uid": user_id,
            "purpose": purpose,
            "addr": address,
            "rid": request_id,
            "code": status_code,
            "cid": contact_id,
            "sid": sos_incident_id,
            "jid": str(journey_id) if journey_id else None,
        },
    )


async def record_delivery(db: AsyncSession, request_id: str, delivery_status: str) -> bool:
    row = (
        await db.execute(
            text(
                """
                update public.sms_messages
                   set delivery_status = :st,
                       delivered_at = case when :st = 'DELIVERED' then now() else delivered_at end
                 where request_id = :rid
                returning id
                """
            ),
            {"st": delivery_status, "rid": request_id},
        )
    ).first()
    return row is not None


async def first_time_seen(db: AsyncSession, request_id: str) -> bool:
    """Deduplicate redelivered callbacks. True the first time an id is seen."""
    row = (
        await db.execute(
            text(
                "insert into public.applink_inbound_seen (request_id) values (:rid) "
                "on conflict do nothing returning request_id"
            ),
            {"rid": request_id},
        )
    ).first()
    return row is not None


async def sos_deliveries(db: AsyncSession, incident_ids: list[str]) -> dict[str, list[dict[str, Any]]]:
    """Per-contact SMS outcomes for the SOS history screen."""
    if not incident_ids:
        return {}
    rows = (
        await db.execute(
            text(
                """
                select m.sos_incident_id::text as incident_id, c.name as contact,
                       m.status_code, m.delivery_status, m.delivered_at
                  from public.sms_messages m
                  left join public.emergency_contacts c on c.id = m.contact_id
                 where m.purpose = 'sos'
                   and m.sos_incident_id = any(cast(:ids as uuid[]))
                 order by m.sent_at
                """
            ),
            {"ids": incident_ids},
        )
    ).mappings().all()
    out: dict[str, list[dict[str, Any]]] = {}
    for r in rows:
        out.setdefault(r["incident_id"], []).append(dict(r))
    return out
