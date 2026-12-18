"""
Phone numbers in, Applink addresses out.

Applink addresses look like `tel:8801XXXXXXXXX`. People type numbers every way
there is: `01912345678`, `+880 1912-345678`, `8801912345678`. This turns any of
those into the one form Applink accepts, or says why it can't.

Only Banglalink numbers can use the safety net: Applink runs on Banglalink's
network and nowhere else. Banglalink's prefixes are 019 and 014.
"""
from __future__ import annotations

import re

BANGLALINK_PREFIXES = ("19", "14")


class NotABanglalinkNumber(ValueError):
    pass


def to_address(raw: str) -> str:
    """
    `"01912-345678"` -> `"tel:8801912345678"`.

    Raises `NotABanglalinkNumber` with a sentence fit to show the user.
    """
    digits = re.sub(r"\D", "", raw or "")
    if digits.startswith("880"):
        digits = digits[3:]
    if digits.startswith("0"):
        digits = digits[1:]
    if len(digits) != 10 or not digits.startswith("1"):
        raise NotABanglalinkNumber("Enter an 11-digit Bangladeshi mobile number, like 01912345678.")
    if digits[:2] not in BANGLALINK_PREFIXES:
        raise NotABanglalinkNumber(
            "SMS Safety Net works on Banglalink numbers only (starting 019 or 014)."
        )
    return f"tel:880{digits}"


def hint(address: str) -> str:
    """The last three digits, for "number ending 678"."""
    digits = re.sub(r"\D", "", address)
    return digits[-3:]


def clean(address: str) -> str:
    """
    Normalise an address Applink sent us, for comparing and storing.

    Applink's own examples sometimes carry a space (`"tel: 8801..."`). Masked
    addresses are opaque, so this only strips whitespace -- it never rewrites
    what follows `tel:`.
    """
    return re.sub(r"\s+", "", address or "")


def canonical(address: str) -> str:
    """
    One spelling per address, for matching what different Applink callbacks send.

    Live finding, 26 Nov: the subscription notice's `subscriberId` did not match
    the masked id that OTP verify and incoming texts carry (same length class,
    same ending). Tolerates the plausible differences -- whitespace,
    URL-encoding, a missing `tel:` prefix -- without ever rewriting the opaque
    part itself.
    """
    from urllib.parse import unquote

    a = clean(address)
    if "%" in a:
        a = unquote(a)
    if not a.lower().startswith("tel:"):
        a = "tel:" + a
    return "tel:" + a[4:]


def shape(address: str) -> str:
    """For diagnosing a mismatch in logs without logging the id: length, head, tail."""
    a = address or ""
    return f"len={len(a)} head={a[:6]!r} tail={a[-3:]!r} space={' ' in a} pct={'%' in a}"


def redact(address: str) -> str:
    """For logs: `tel:...678`. Never log a full address."""
    a = clean(address)
    return f"tel:...{a[-3:]}" if len(a) > 3 else "tel:..."
