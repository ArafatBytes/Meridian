-- ===========================================================================
-- 20261127200000__sms_two_apps
-- SMS Safety Net: record which Applink app each contact link and SMS uses
-- ===========================================================================
-- Meridian now has two Applink apps on the same short code (21213):
--
--   main    Meridian (APP_019172)   the traveller's paid plan: OTP subscribe,
--                                   SOS / SAFE by text, check-ins
--   alerts  MeriAlert (APP_019223)  free, for emergency contacts: they text
--                                   "START mguard", then "mguard join <code>"
--
-- A contact must be texted through the app they subscribed to, for two reasons:
-- Applink only lets an app text its own subscribers (E1951 otherwise), and with
-- number masking on, the opaque `tel:` address of one person differs between
-- apps. So a link records the app its address came from, and every SMS records
-- the app it went through.
--
-- Rows that exist already were all made through the main app: default 'main'.
-- ===========================================================================

alter table public.applink_contact_links
    add column if not exists app text not null default 'main'
        check (app in ('main', 'alerts'));

alter table public.sms_messages
    add column if not exists app text not null default 'main'
        check (app in ('main', 'alerts'));

-- STOP and subscription notices look links up by (app, address).
drop index if exists public.applink_contact_links_address;
create index if not exists applink_contact_links_app_address
    on public.applink_contact_links (app, address)
    where address is not null;
