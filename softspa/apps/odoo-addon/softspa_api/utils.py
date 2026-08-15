"""Shared helpers.

Kept deliberately small and dependency-free so they can be unit-tested
without booting Odoo — `tests/test_utils.py` runs under plain pytest.
"""

import hmac
import re
import unicodedata

ARABIC_DIACRITICS = re.compile(r"[ؐ-ًؚ-ٰٟۖ-ۭـ]")
SAUDI_COUNTRY_CODE = "966"

# Arabic-Indic and Eastern Arabic-Indic digits, which Saudi customers do type.
DIGIT_TRANSLATION = str.maketrans(
    "٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹",
    "01234567890123456789",
)


def slugify(value):
    """URL slug that keeps Arabic readable.

    Mirrors `slugify()` in packages/core so a slug derived here and one
    derived in the web app agree. If you change one, change both —
    `tests/test_utils.py` pins the shared cases.
    """
    if not value:
        return ""

    text = unicodedata.normalize("NFKC", value)
    text = ARABIC_DIACRITICS.sub("", text)
    # Unify alef and yeh variants so "حمّام" and "حمام" produce one URL.
    text = re.sub(r"[أإآٱ]", "ا", text)
    text = text.replace("ى", "ي").replace("ة", "ه")
    text = text.lower().strip()

    text = re.sub(r"[^a-z0-9ء-ي]+", "-", text)
    return text.strip("-")


def normalize_saudi_phone(value):
    """Normalise to E.164 without the leading '+', or return None.

    The phone number is the customer's identity in Odoo, on the website and
    on WhatsApp. Two spellings of one number means two partner records, two
    loyalty balances, and a reminder sent to nobody.

    Mirrors `normalizeSaudiPhone()` in packages/core.
    """
    if not value or not isinstance(value, str):
        return None

    digits = value.translate(DIGIT_TRANSLATION)
    digits = re.sub(r"[\s\-()._]", "", digits)

    if digits.startswith("+"):
        digits = digits[1:]
    if digits.startswith("00"):
        digits = digits[2:]
    if not digits.isdigit():
        return None

    if digits.startswith(SAUDI_COUNTRY_CODE):
        national = digits[len(SAUDI_COUNTRY_CODE) :]
    elif digits.startswith("0"):
        national = digits[1:]
    else:
        national = digits

    if national.startswith("0"):
        national = national[1:]

    if not re.fullmatch(r"5\d{8}", national):
        return None

    return SAUDI_COUNTRY_CODE + national


def mask_phone(value):
    """Last four digits only. Never log a complete phone number."""
    digits = re.sub(r"\D", "", value or "")
    if len(digits) < 4:
        return "***"
    return "*" * (len(digits) - 4) + digits[-4:]


def constant_time_equals(left, right):
    """Compare secrets without leaking their length through timing.

    A plain `==` on the API key returns faster the earlier it finds a
    mismatching byte, which is enough to recover the key one byte at a time
    given enough requests.
    """
    if not isinstance(left, str) or not isinstance(right, str):
        return False
    return hmac.compare_digest(left.encode("utf-8"), right.encode("utf-8"))
