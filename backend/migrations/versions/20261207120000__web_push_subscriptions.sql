-- ===========================================================================
-- 20261207120000__web_push_subscriptions
-- Web push: one row per browser that agreed to receive Meridian notifications
-- ===========================================================================
-- Expo push tokens do not exist in a browser. A browser gives the page a push
-- subscription instead: an endpoint URL on the browser vendor's push service,
-- plus two keys the server needs to encrypt the message for that browser.
-- Sending goes through the Web Push protocol (VAPID), next to the Expo send.
--
-- Backend-only, like push_devices: RLS is on with no policies, so only the
-- service connection reads or writes it. A subscription is a delivery address;
-- a client that could write the table could register one against someone
-- else's user_id.
--
-- Dead subscriptions (the push service answers 404 or 410) are deleted by the
-- sender, and sign-out deletes the row. There is no "disabled" state.
-- ===========================================================================

create table if not exists public.web_push_subscriptions (
    id               uuid primary key default gen_random_uuid(),
    user_id          uuid not null references auth.users (id) on delete cascade,

    -- Unique per browser profile. Re-subscribing on another account moves it.
    endpoint         text not null unique,
    p256dh           text not null,
    auth             text not null,

    user_agent       text,

    -- Same meaning as push_devices.last_location: ONE overwritten foreground
    -- point, not a track. Lets nearby-road alerts reach a browser the user
    -- opened recently. Both null or both set.
    last_location    extensions.geography(Point, 4326),
    last_location_at timestamptz,

    created_at       timestamptz not null default now(),
    updated_at       timestamptz not null default now(),

    constraint web_push_subscriptions_endpoint_https
        check (endpoint like 'https://%'),
    constraint web_push_subscriptions_location_has_a_time
        check ((last_location is null) = (last_location_at is null))
);

comment on table public.web_push_subscriptions is
    'One row per browser push subscription. Holds a delivery address and the '
    'keys to encrypt to it, plus the last foreground position. Deleted on '
    'sign-out and when the push service reports it gone (404/410).';

create index if not exists idx_web_push_subscriptions_user_id
    on public.web_push_subscriptions (user_id);

alter table public.web_push_subscriptions enable row level security;
