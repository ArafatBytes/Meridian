-- ===========================================================================
-- 20261126120000__sms_safety_net
-- SMS Safety Net: Applink (Banglalink) subscribers, contact opt-ins, SMS log
-- ===========================================================================
-- Meridian's safety features all assumed mobile data: SOS went by email,
-- Journey Guardian by push then email. The SMS Safety Net adds Applink SMS,
-- which needs no data and reaches any Banglalink phone, including a contact
-- who has never installed the app.
--
-- ---------------------------------------------------------------------------
-- Why three new tables instead of columns on existing ones
-- ---------------------------------------------------------------------------
-- `emergency_contacts` is on the Supabase-direct plane (ADR 0001): the app
-- writes it straight through RLS, and its update policy lets the owner change
-- any column. An Applink address on that table would therefore be writable by
-- the app, and a user could paste someone else's address onto their contact
-- and start receiving that person's SOS texts.
--
-- So everything Applink tells us lives in tables the app cannot write:
--
--   applink_subscribers    one row per Meridian user who verified a Banglalink
--                          number by OTP (and so subscribed to the plan)
--   applink_contact_links  one row per emergency contact invited by SMS
--   sms_messages           every SMS we sent, and what Applink said about it
--
-- RLS is enabled on all three with **no policies at all**: the anon and
-- authenticated roles can neither read nor write them. The backend connects as
-- the database owner, which RLS does not restrict, and serves the app what it
-- needs through `/api/v1/applink/*`.
--
-- ---------------------------------------------------------------------------
-- Addresses are opaque
-- ---------------------------------------------------------------------------
-- The Applink app has number masking forced on, so `subscriber_id` and
-- `address` hold values like `tel:a1b2c3...`, not phone numbers. They are
-- stored exactly as Applink sent them and only ever handed back to Applink.
-- `number_hint` keeps the last three digits of the number the user typed, so
-- the screen can say "number ending 247" without the full number on file.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- The traveller's subscription
-- ---------------------------------------------------------------------------
create table if not exists public.applink_subscribers (
    user_id            uuid primary key references auth.users (id) on delete cascade,

    -- Set when the OTP verifies. Null while a verification is pending.
    subscriber_id      text unique,

    -- Applink's own vocabulary, mirrored: REGISTERED and TRIAL are the two that
    -- mean the service is on. `PENDING_OTP` is ours, for the gap between
    -- requesting a code and entering it.
    status             text not null default 'PENDING_OTP'
        check (status in (
            'PENDING_OTP', 'INITIAL', 'REG_PENDING', 'TRIAL',
            'REGISTERED', 'UNREGISTERED', 'TEMPORARY_BLOCKED'
        )),

    number_hint        text check (number_hint ~ '^[0-9]{3}$'),

    -- The OTP in flight. `otp_reference` is Applink's referenceNo: it never
    -- leaves the server (a client that could choose it could verify against
    -- somebody else's code). Cleared once used.
    otp_reference      text,
    otp_requested_at   timestamptz,
    otp_attempts       smallint not null default 0,

    subscribed_at      timestamptz,
    updated_at         timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- An emergency contact who agreed to SMS alerts
-- ---------------------------------------------------------------------------
create table if not exists public.applink_contact_links (
    contact_id         uuid primary key
        references public.emergency_contacts (id) on delete cascade,
    user_id            uuid not null references auth.users (id) on delete cascade,

    -- What the contact texts back: "meridian join 482913". Six digits, single
    -- use, and only live until `invite_expires_at`: the receive callback is a
    -- public URL, so a short or reusable code would let a stranger forge a join
    -- and start receiving this person's SOS location.
    invite_code        text check (invite_code ~ '^[0-9]{6}$'),
    invite_expires_at  timestamptz,

    status             text not null default 'invited'
        check (status in ('invited', 'active', 'stopped')),

    -- The contact's Applink address, learnt from their own text. Never typed in.
    address            text,

    invited_at         timestamptz not null default now(),
    linked_at          timestamptz,
    updated_at         timestamptz not null default now()
);

-- A live code must identify exactly one invite.
create unique index if not exists applink_contact_links_live_code
    on public.applink_contact_links (invite_code)
    where invite_code is not null;

create index if not exists applink_contact_links_user
    on public.applink_contact_links (user_id);

create index if not exists applink_contact_links_address
    on public.applink_contact_links (address)
    where address is not null;

-- ---------------------------------------------------------------------------
-- Every SMS sent, and its fate
-- ---------------------------------------------------------------------------
create table if not exists public.sms_messages (
    id                 uuid primary key default gen_random_uuid(),

    -- Whose safety net this message belongs to. Null only for replies to
    -- strangers (someone texting the keyword who is not linked to anybody).
    user_id            uuid references auth.users (id) on delete cascade,

    purpose            text not null check (purpose in (
        'sos',              -- SOS alert to a contact
        'sos_receipt',      -- "your SOS went to 2 contacts" back to the traveller
        'check_in',         -- journey check-in to the traveller
        'guardian_alert',   -- missed-arrival alert to the journey's guardian
        'all_clear',        -- "she replied SAFE" to a guardian already alerted
        'join_confirm',     -- contact opted in
        'reply'             -- answer to any other text command
    )),

    contact_id         uuid references public.emergency_contacts (id) on delete set null,
    sos_incident_id    uuid,
    journey_id         uuid,

    -- The masked address it went to.
    address            text not null,

    -- What Applink answered when we sent it, and the requestId the delivery
    -- report will quote back.
    request_id         text,
    status_code        text,

    -- From the delivery report: DELIVERED, EXPIRED, DELETED, UNDELIVERABLE,
    -- ACCEPTED, UNKNOWN, REJECTED. Null until one arrives.
    delivery_status    text,
    delivered_at       timestamptz,

    sent_at            timestamptz not null default now()
);

create index if not exists sms_messages_request
    on public.sms_messages (request_id)
    where request_id is not null;

create index if not exists sms_messages_incident
    on public.sms_messages (sos_incident_id)
    where sos_incident_id is not null;

-- ---------------------------------------------------------------------------
-- Incoming texts already handled, so a redelivered callback is not run twice
-- (a duplicated "sos" must not send a second round of alerts).
-- ---------------------------------------------------------------------------
create table if not exists public.applink_inbound_seen (
    request_id         text primary key,
    seen_at            timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Locked to the server
-- ---------------------------------------------------------------------------
alter table public.applink_subscribers   enable row level security;
alter table public.applink_contact_links enable row level security;
alter table public.sms_messages          enable row level security;
alter table public.applink_inbound_seen  enable row level security;
-- No policies, deliberately. See the header.
