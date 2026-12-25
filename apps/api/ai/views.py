import base64
import math
import re
import unicodedata
from datetime import date, datetime
from decimal import ROUND_HALF_UP, Decimal
from zoneinfo import ZoneInfo

from django.conf import settings
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from core.views import FEATURES

from .client import AIUnavailable, call_openrouter
from .currency import classify, is_default, to_minor
from .limits import AppSecretPermission, check_device_limit
from .mate import clean_mate
from .prompts import build_bill_messages, build_mate_messages, build_messages
from .serializers import (
    MateRequestSerializer,
    ParseBillRequestSerializer,
    ParseTextRequestSerializer,
    sniff_image_mime,
)


def _norm(value):
    return unicodedata.normalize("NFC", value).strip().casefold()


def _pick(value, allowed):
    if not isinstance(value, str) or not allowed:
        return None
    wanted = _norm(value)
    for item in allowed:
        if _norm(item) == wanted:
            return item
    return None


_NUMBER = re.compile(r"^\d+(\.\d+)?$")


def _amount(value):
    """Coerce a model-provided amount to integer VND without float math on ints/strings."""
    if isinstance(value, bool) or value is None:
        return None
    if isinstance(value, int):
        return value if value >= 0 else None
    if isinstance(value, float):
        if not math.isfinite(value):
            return None
        amount = int(round(value))
        return amount if amount >= 0 else None
    if isinstance(value, str):
        text = value.replace(",", "").strip()
        if not _NUMBER.match(text):
            return None
        return int(Decimal(text).quantize(Decimal(1), rounding=ROUND_HALF_UP))
    return None


def _note(value):
    if not isinstance(value, str):
        return None
    value = value.strip()[:100].strip()
    return value or None


NO_FIELD = object()


def _drop_unset(body):
    """Requests without a group currency keep today's response shape (no `other_currency`)."""
    return {k: v for k, v in body.items() if v is not NO_FIELD}


def _err(code, status):
    return Response({"error": code}, status=status)


class _AIView(APIView):
    permission_classes = [AppSecretPermission]

    def permission_denied(self, request, message=None, code=None):
        raise _Respond(_err("unauthorized", 401))

    def handle_exception(self, exc):
        if isinstance(exc, _Respond):
            return exc.response
        return super().handle_exception(exc)


class ParseTextView(_AIView):
    def post(self, request):
        if not (FEATURES.get("ai_enabled") and FEATURES.get("ai_parse_text")):
            return _err("ai_disabled", 403)
        ser = ParseTextRequestSerializer(data=request.data)
        device_id = request.headers.get("X-Device-Id", "").strip()
        if not device_id or len(device_id) > 100 or not ser.is_valid():
            return _err("invalid_input", 400)
        if not check_device_limit(device_id):
            return _err("quota_exceeded", 429)
        data = ser.validated_data
        categories = data.get("categories", [])
        members = data.get("members", [])
        code, decimals = data["currency"], data["decimals"]
        try:
            raw = call_openrouter(
                build_messages(data["text"], categories, members, code, decimals),
                endpoint="text",
            )
        except AIUnavailable:
            return _err("ai_unavailable", 502)
        if is_default(code, decimals):
            amount, currency, other = _amount(raw.get("amount")), "VND", NO_FIELD
        else:
            amount, currency, other = classify(
                raw.get("amount"),
                code,
                decimals,
                stated=raw.get("stated_currency"),
                vnd_multiplier=raw.get("vnd_multiplier"),
                text=data["text"],
            )
        body = {
            "amount": amount,
            "currency": currency,
            "other_currency": other,
            "note": _note(raw.get("note")),
            "category": _pick(raw.get("category"), categories),
            "payer": _pick(raw.get("payer"), members),
        }
        return Response(_drop_unset(body))


def _shop(value):
    if not isinstance(value, str):
        return None
    return value.strip()[:100].strip() or None


def _date(value):
    if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value.strip()):
        return None
    try:
        return date.fromisoformat(value.strip()).isoformat()
    except ValueError:
        return None


BILL_MAX_ITEMS = 100
BILL_UNCERTAIN_FIELDS = (
    "amount",
    "shop",
    "date",
    "category",
    "items",
    "service_fee",
    "tax",
    "discount",
)
_DIGITS = re.compile(r"^\d+$")


def _strict_amount(value):
    """A non-negative integer VND from the model, or None. Fractions and negatives are rejected."""
    if isinstance(value, bool) or value is None:
        return None
    if isinstance(value, int):
        return value if value >= 0 else None
    if isinstance(value, float):
        if not math.isfinite(value) or not value.is_integer() or value < 0:
            return None
        return int(value)
    if isinstance(value, str):
        text = value.replace(",", "").replace(" ", "").strip()
        return int(text) if _DIGITS.match(text) else None
    return None


def _fee_sum(value, parse):
    """One fee value, or the sum of several fee lines when the model returns a list."""
    if not isinstance(value, list):
        return parse(value)
    parts = []
    for entry in value:
        if isinstance(entry, dict):
            entry = entry.get("amount")
        amount = parse(entry)
        if amount is not None:
            parts.append(amount)
    return sum(parts) if parts else None


def _items(value):
    """Valid line items only: a short name and a non-negative integer amount; at most 100."""
    if not isinstance(value, list):
        return []
    items = []
    for raw in value:
        if len(items) >= BILL_MAX_ITEMS:
            break
        if not isinstance(raw, dict):
            continue
        name = _shop(raw.get("name"))
        amount = _strict_amount(raw.get("amount"))
        if name is None or amount is None:
            continue
        items.append({"name": name, "amount": amount})
    return items


def _uncertain(value):
    """Names of response fields the model was unsure about; anything else is dropped."""
    if not isinstance(value, list):
        return []
    seen = []
    for name in value:
        if isinstance(name, str) and name in BILL_UNCERTAIN_FIELDS and name not in seen:
            seen.append(name)
    return seen


def _bill_money(raw, code, decimals):
    """Bill amounts in the group currency's minor units, or only `other_currency` if it differs."""
    amount, currency, other = classify(
        raw.get("amount"), code, decimals, stated=raw.get("stated_currency")
    )
    if other is not None:
        return {
            "amount": None,
            "currency": currency,
            "other_currency": other,
            "items": [],
            "service_fee": None,
            "tax": None,
            "discount": None,
        }
    items = []
    for item in raw.get("items") if isinstance(raw.get("items"), list) else []:
        if len(items) >= BILL_MAX_ITEMS:
            break
        if not isinstance(item, dict):
            continue
        name, value = _shop(item.get("name")), to_minor(item.get("amount"), decimals)
        if name is not None and value is not None:
            items.append({"name": name, "amount": value})
    return {
        "amount": amount,
        "currency": code,
        "other_currency": None,
        "items": items,
        "service_fee": _fee_sum(raw.get("service_fee"), lambda v: to_minor(v, decimals)),
        "tax": to_minor(raw.get("tax"), decimals),
        "discount": to_minor(raw.get("discount"), decimals),
    }


class ParseBillView(_AIView):
    parser_classes = [MultiPartParser]

    def post(self, request):
        if not (FEATURES.get("ai_enabled") and FEATURES.get("ai_parse_bill")):
            return _err("ai_disabled", 403)
        ser = ParseBillRequestSerializer(data=request.data)
        device_id = request.headers.get("X-Device-Id", "").strip()
        if not device_id or len(device_id) > 100 or not ser.is_valid():
            return _err("invalid_input", 400)
        if not check_device_limit(device_id):
            return _err("quota_exceeded", 429)
        data = ser.validated_data
        categories = data.get("categories", [])
        image = data["image"]
        raw_bytes = image.read()
        mime = sniff_image_mime(raw_bytes[:4])
        image_b64 = base64.b64encode(raw_bytes).decode("ascii")
        models = settings.OPENROUTER_VISION_MODELS or settings.OPENROUTER_MODELS
        code, decimals = data["currency"], data["decimals"]
        try:
            raw = call_openrouter(
                build_bill_messages(image_b64, mime, categories, code, decimals),
                models=models,
                endpoint="bill",
                model_timeout_s=settings.AI_BILL_MODEL_TIMEOUT_S,
                total_timeout_s=settings.AI_BILL_TOTAL_TIMEOUT_S,
            )
        except AIUnavailable:
            return _err("ai_unavailable", 502)
        if is_default(code, decimals):
            money = {
                "amount": _amount(raw.get("amount")),
                "currency": "VND",
                "other_currency": NO_FIELD,
                "items": _items(raw.get("items")),
                "service_fee": _fee_sum(raw.get("service_fee"), _strict_amount),
                "tax": _strict_amount(raw.get("tax")),
                "discount": _strict_amount(raw.get("discount")),
            }
        else:
            money = _bill_money(raw, code, decimals)
        body = {
            "amount": money["amount"],
            "currency": money["currency"],
            "other_currency": money["other_currency"],
            "shop": _shop(raw.get("shop")),
            "date": _date(raw.get("date")),
            "category": _pick(raw.get("category"), categories),
            "items": money["items"],
            "service_fee": money["service_fee"],
            "tax": money["tax"],
            "discount": money["discount"],
            "uncertain": _uncertain(raw.get("uncertain")),
        }
        return Response(_drop_unset(body))


def _today():
    return datetime.now(ZoneInfo("Asia/Ho_Chi_Minh")).date()


class MateView(_AIView):
    def post(self, request):
        if not (FEATURES.get("ai_enabled") and FEATURES.get("ai_mate")):
            return _err("ai_disabled", 503)
        ser = MateRequestSerializer(data=request.data)
        device_id = request.headers.get("X-Device-Id", "").strip()
        if not device_id or len(device_id) > 100 or not ser.is_valid():
            return _err("invalid_input", 400)
        if not check_device_limit(device_id):
            return _err("quota_exceeded", 429)
        data = ser.validated_data
        today = _today()
        code, decimals = data["currency"], data["decimals"]
        messages = build_mate_messages(
            data["sentence"], data["categories"], data["members"], today.isoformat(), code, decimals
        )
        try:
            raw = call_openrouter(messages, malformed_ok=True, endpoint="mate")
        except AIUnavailable:
            return _err("ai_unavailable", 503)
        return Response(
            clean_mate(
                raw, data["sentence"], data["categories"], data["members"], today, code, decimals
            )
        )


class _Respond(Exception):
    def __init__(self, response):
        self.response = response
