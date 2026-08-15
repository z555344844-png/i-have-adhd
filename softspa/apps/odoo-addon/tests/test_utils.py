"""Tests for the addon's dependency-free helpers.

These run under plain pytest without booting Odoo, which means they run in
CI on every push rather than only when someone remembers to spin up a
database.

The important thing they pin is *parity with the TypeScript*. `slugify` and
`normalize_saudi_phone` exist in both languages, and the two must agree — a
phone normalised one way on the website and another way in Odoo produces two
partner records for one person.
"""

import importlib.util
from pathlib import Path

import pytest

# Load utils.py directly rather than importing the package. `softspa_api/
# __init__.py` pulls in the models, which import Odoo — and the whole point
# of keeping these helpers dependency-free is that they can be tested
# without it.
_spec = importlib.util.spec_from_file_location(
    "softspa_api_utils",
    Path(__file__).resolve().parents[1] / "softspa_api" / "utils.py",
)
_utils = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_utils)

constant_time_equals = _utils.constant_time_equals
mask_phone = _utils.mask_phone
normalize_saudi_phone = _utils.normalize_saudi_phone
slugify = _utils.slugify


class TestNormalizeSaudiPhone:
    """Every case here is mirrored in packages/core/src/phone.test.ts."""

    @pytest.mark.parametrize(
        "raw",
        [
            "0501234567",
            "501234567",
            "966501234567",
            "+966501234567",
            "00966501234567",
            "+966 50 123 4567",
            "+966-50-123-4567",
            "(966) 50 123 4567",
            "9660501234567",
            "٠٥٠١٢٣٤٥٦٧",
            "+٩٦٦٥٠١٢٣٤٥٦٧",
        ],
    )
    def test_accepts_every_form_a_customer_might_type(self, raw):
        assert normalize_saudi_phone(raw) == "966501234567"

    def test_is_idempotent(self):
        once = normalize_saudi_phone("0501234567")
        assert normalize_saudi_phone(once) == once

    @pytest.mark.parametrize(
        "raw",
        [
            "",
            "   ",
            "0401234567",  # not a mobile prefix
            "050123456",  # too short
            "05012345678",  # too long
            "+971501234567",  # not Saudi
            "05012a4567",
            None,
        ],
    )
    def test_rejects_anything_that_is_not_a_saudi_mobile(self, raw):
        assert normalize_saudi_phone(raw) is None

    @pytest.mark.parametrize(
        "prefix", ["50", "51", "53", "54", "55", "56", "57", "58", "59"]
    )
    def test_accepts_every_prefix_in_use(self, prefix):
        assert normalize_saudi_phone(f"0{prefix}1234567") == f"966{prefix}1234567"


class TestSlugify:
    """Mirrored in packages/core/src/slug.test.ts."""

    def test_keeps_arabic_readable(self):
        assert slugify("حمّام مغربي") == "حمام-مغربي"
        assert slugify("العناية بالبشرة") == "العنايه-بالبشره"

    def test_normalises_alef_and_yeh_variants(self):
        assert slugify("إسترخاء") == slugify("استرخاء")
        assert slugify("مساج علاجى") == slugify("مساج علاجي")

    def test_handles_english(self):
        assert slugify("Moroccan Bath") == "moroccan-bath"
        assert slugify("  Deep-Tissue   Massage!  ") == "deep-tissue-massage"

    def test_collapses_separators(self):
        assert slugify("a -- b") == "a-b"
        assert slugify("---") == ""
        assert slugify("") == ""
        assert slugify(None) == ""


class TestMaskPhone:
    def test_keeps_only_the_last_four_digits(self):
        assert mask_phone("+966501234567") == "********4567"

    def test_never_leaks_a_short_value(self):
        assert mask_phone("12") == "***"
        assert mask_phone("") == "***"
        assert mask_phone(None) == "***"


class TestConstantTimeEquals:
    def test_matches_identical_secrets(self):
        assert constant_time_equals("abc123", "abc123")

    def test_rejects_a_different_secret(self):
        assert not constant_time_equals("abc123", "abc124")

    def test_rejects_a_prefix(self):
        # The reason this function exists: a plain == returns faster the
        # earlier it finds a mismatch, which leaks the key a byte at a time.
        assert not constant_time_equals("abc123", "abc")

    def test_rejects_a_missing_or_non_string_value(self):
        assert not constant_time_equals("abc123", None)
        assert not constant_time_equals(None, "abc123")
        assert not constant_time_equals("abc123", "")
