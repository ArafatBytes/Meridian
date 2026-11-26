"""
SMS Safety Net -- the Applink (Banglalink) integration.

    client.py     the HTTP calls to api.applink.com.bd, and nothing else
    numbers.py    phone numbers in, Applink addresses out
    commands.py   what an incoming text means ("meridian sos" -> SOS)
    messages.py   every SMS we send, worded in one place
    store.py      the four server-only tables (see the migration)
    service.py    the flows that tie them together

The plan this implements is `.appquest/06-integration-plan.md` (local notes).
"""
