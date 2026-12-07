"""
Browser push subscriptions, against the database. Phase 7 of the web build.

The counterpart of the device functions in `service.py`, for `web_push_subscriptions`.
Every read here returns nothing while `settings.WEB_PUSH_ENABLED` is off, so the
queries never touch the table on a server where the migration has not been applied
yet: the safety paths (journey check-ins, alert sweeps) must not break because an
optional channel's table is missing.
"""

from __future__ import annotations

from datetime import datetime
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings

# Same schema `service.py` uses; the extension lives in `extensions` on Supabase.
POSTGIS_SCHEMA = "extensions"

_TOKEN_SQL = "'webpush:' || endpoint || '|' || p256dh || '|' || auth"


async def register_web_subscription(
    db: AsyncSession,
    *,
    user_id: UUID,
    endpoint: str,
    p256dh: str,
    auth: str,
    user_agent: str | None,
    lat: float | None,
    lon: float | None,
    now: datetime,
) -> UUID:
    """
    Upsert on `endpoint`, overwriting `user_id`: the endpoint identifies the
    browser profile, so when someone else signs in there the alerts move with
    them. Location is optional and kept when omitted, like `register_device`.
    """
    has_location = lat is not None and lon is not None
    row = (
        await db.execute(
            text(
                f"""
                INSERT INTO public.web_push_subscriptions (
                    user_id, endpoint, p256dh, auth, user_agent,
                    last_location, last_location_at
                )
                VALUES (
                    :user_id, :endpoint, :p256dh, :auth, :user_agent,
                    CASE WHEN :has_location THEN
                        {POSTGIS_SCHEMA}.ST_SetSRID(
                            {POSTGIS_SCHEMA}.ST_MakePoint(:lon, :lat), 4326
                        )::{POSTGIS_SCHEMA}.geography
                    END,
                    CASE WHEN :has_location THEN cast(:now as timestamptz) END
                )
                ON CONFLICT (endpoint) DO UPDATE SET
                    user_id          = excluded.user_id,
                    p256dh           = excluded.p256dh,
                    auth             = excluded.auth,
                    user_agent       = coalesce(excluded.user_agent,
                                                public.web_push_subscriptions.user_agent),
                    last_location    = coalesce(excluded.last_location,
                                                public.web_push_subscriptions.last_location),
                    last_location_at = coalesce(excluded.last_location_at,
                                                public.web_push_subscriptions.last_location_at),
                    updated_at       = now()
                RETURNING id
                """
            ),
            {
                "user_id": str(user_id),
                "endpoint": endpoint,
                "p256dh": p256dh,
                "auth": auth,
                "user_agent": user_agent[:300] if user_agent else None,
                "has_location": has_location,
                "lat": lat,
                "lon": lon,
                "now": now,
            },
        )
    ).one()
    await db.commit()
    return UUID(str(row[0]))


async def delete_web_subscription(db: AsyncSession, *, user_id: UUID, endpoint: str) -> bool:
    """Forget one browser. Scoped to the user so an endpoint alone cannot unsubscribe someone."""
    result = await db.execute(
        text(
            """
            DELETE FROM public.web_push_subscriptions
            WHERE user_id = :user_id AND endpoint = :endpoint
            RETURNING id
            """
        ),
        {"user_id": str(user_id), "endpoint": endpoint},
    )
    await db.commit()
    return result.first() is not None


async def web_tokens_for_user(db: AsyncSession, user_id: object) -> list[str]:
    """This user's browsers as send tokens. Empty while web push is off."""
    if not settings.WEB_PUSH_ENABLED:
        return []
    result = await db.execute(
        text(
            f"SELECT {_TOKEN_SQL} FROM public.web_push_subscriptions WHERE user_id = :user_id"
        ),
        {"user_id": str(user_id)},
    )
    return [str(token) for token in result.scalars().all()]


async def count_web_subscriptions(db: AsyncSession, *, user_id: UUID) -> int:
    if not settings.WEB_PUSH_ENABLED:
        return 0
    row = (
        await db.execute(
            text("SELECT count(*) FROM public.web_push_subscriptions WHERE user_id = :user_id"),
            {"user_id": str(user_id)},
        )
    ).one()
    return int(row[0])


async def located_web_devices(db: AsyncSession, *, cutoff: datetime) -> list[tuple[UUID, str, float, float, datetime]]:
    """
    `(user_id, token, lat, lon, located_at)` for browsers seen recently enough to
    alert on. PostGIS stores (x, y) = (lon, lat); see `_active_devices`.
    """
    if not settings.WEB_PUSH_ENABLED:
        return []
    result = await db.execute(
        text(
            f"""
            SELECT user_id,
                   {_TOKEN_SQL} AS token,
                   {POSTGIS_SCHEMA}.ST_Y(last_location::{POSTGIS_SCHEMA}.geometry) AS lat,
                   {POSTGIS_SCHEMA}.ST_X(last_location::{POSTGIS_SCHEMA}.geometry) AS lon,
                   last_location_at
            FROM public.web_push_subscriptions
            WHERE last_location IS NOT NULL
              AND last_location_at >= cast(:cutoff as timestamptz)
            """
        ),
        {"cutoff": cutoff},
    )
    return [
        (row.user_id, str(row.token), float(row.lat), float(row.lon), row.last_location_at)
        for row in result
    ]


__all__ = [
    "count_web_subscriptions",
    "delete_web_subscription",
    "located_web_devices",
    "register_web_subscription",
    "web_tokens_for_user",
]
