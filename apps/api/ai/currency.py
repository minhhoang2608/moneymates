"""Group currency handling for the AI endpoints.

Amounts are integers in the minor unit of the group currency. The model's numbers are
never trusted: they are parsed with Decimal (never float math), and a currency other
than the group's is reported as `other_currency` with `amount: null`. No conversion.
"""

import math
import re
from decimal import Decimal, InvalidOperation

DEFAULT_CURRENCY = "VND"
CODE = re.compile(r"^[A-Z]{3}$")
# Minor-unit digits of the built-in currencies (ISO 4217).
ISO_DECIMALS = {
    "VND": 0,
    "USD": 2,
    "EUR": 2,
    "GBP": 2,
    "AUD": 2,
    "CAD": 2,
    "SGD": 2,
    "CHF": 2,
    "CNY": 2,
    "HKD": 2,
    "THB": 2,
    "MYR": 2,
    "NZD": 2,
    "JPY": 0,
    "KRW": 0,
    "IDR": 2,
    "TWD": 2,
    "INR": 2,
    "PHP": 2,
}
_VND_UNIT = re.compile(r"\d\s*(k|nghìn|nghin|ngàn|ngan|tr|triệu|trieu|đ|vnd)(?!\w)", re.I)


def default_decimals(code):
    return ISO_DECIMALS.get(code)


def is_default(code, decimals):
    return code == DEFAULT_CURRENCY and decimals == 0


def to_minor(raw, decimals):
    """Integer minor units from a model number, or None. No floats, negatives or extra digits."""
    if raw is None or isinstance(raw, bool):
        return None
    if isinstance(raw, float):
        if not math.isfinite(raw):
            return None
        raw = str(raw)
    if isinstance(raw, int):
        value = Decimal(raw)
    elif isinstance(raw, str):
        text = raw.replace(" ", "").strip()
        if "," in text and "." in text:
            if text.rfind(",") > text.rfind("."):
                text = text.replace(".", "").replace(",", ".")
            else:
                text = text.replace(",", "")
        elif "," in text:
            head, _, tail = text.partition(",")
            text = head + tail if (decimals == 0 and len(tail) == 3) else head + "." + tail
        elif text.count(".") == 1 and decimals == 0:
            head, _, tail = text.partition(".")
            if len(tail) == 3 and head:
                text = head + tail
        if not re.fullmatch(r"\d+(\.\d+)?", text):
            return None
        try:
            value = Decimal(text)
        except InvalidOperation:
            return None
    else:
        return None
    scaled = value * (10**decimals)
    if scaled != scaled.to_integral_value() or scaled < 0:
        return None
    return int(scaled)


def classify(raw, code, decimals, stated=None, vnd_multiplier=False, text=None):
    """Return (amount, currency, other_currency) for one model amount in the group currency."""
    if stated is not None:
        if not (isinstance(stated, str) and CODE.match(stated)):
            return None, code, None
        if stated != code:
            return None, stated, stated
    if decimals > 0 and code != "VND":
        if vnd_multiplier is True or (isinstance(text, str) and _VND_UNIT.search(text)):
            return None, "VND", "VND"
    return to_minor(raw, decimals), code, None
