import json

from django.conf import settings
from rest_framework import serializers

from .currency import CODE, DEFAULT_CURRENCY, default_decimals


class StrictCharField(serializers.CharField):
    """CharField that rejects numbers and booleans instead of coercing them."""

    def to_internal_value(self, data):
        if not isinstance(data, str):
            self.fail("invalid")
        return super().to_internal_value(data)


class CurrencyFieldsMixin(serializers.Serializer):
    """Optional group currency: `currency` (ISO or own code) and `decimals` (0-4)."""

    currency = StrictCharField(max_length=3, required=False)
    decimals = serializers.IntegerField(min_value=0, max_value=4, required=False)
    currency_decimals = serializers.IntegerField(min_value=0, max_value=4, required=False)

    def to_internal_value(self, data):
        for key in ("decimals", "currency_decimals"):
            value = data.get(key) if hasattr(data, "get") else None
            if isinstance(value, bool) or (
                value is not None and not isinstance(value, int) and not str(value).isdigit()
            ):
                raise serializers.ValidationError({key: "invalid"})
        return super().to_internal_value(data)

    def validate_currency(self, value):
        if not CODE.match(value):
            raise serializers.ValidationError("invalid")
        return value

    def validate(self, attrs):
        decimals = attrs.pop("decimals", None)
        alias = attrs.pop("currency_decimals", None)
        if decimals is not None and alias is not None and decimals != alias:
            raise serializers.ValidationError("decimals_mismatch")
        decimals = decimals if decimals is not None else alias
        code = attrs.get("currency")
        if code is None:
            if decimals not in (None, 0):
                raise serializers.ValidationError("decimals_without_currency")
            code, decimals = DEFAULT_CURRENCY, 0
        elif decimals is None:
            decimals = default_decimals(code)
            if decimals is None:
                raise serializers.ValidationError("unknown_currency")
        attrs["currency"], attrs["decimals"] = code, decimals
        return attrs


class ParseTextRequestSerializer(CurrencyFieldsMixin):
    text = StrictCharField(max_length=500)
    categories = serializers.ListField(
        child=StrictCharField(max_length=100), required=False, max_length=50
    )
    members = serializers.ListField(
        child=StrictCharField(max_length=100), required=False, max_length=20
    )


class MateRequestSerializer(CurrencyFieldsMixin):
    sentence = StrictCharField(max_length=300)
    categories = serializers.ListField(child=StrictCharField(max_length=100), max_length=50)
    members = serializers.ListField(child=StrictCharField(max_length=100), max_length=20)


JPEG_MAGIC = b"\xff\xd8\xff"
PNG_MAGIC = b"\x89PNG"


def sniff_image_mime(head):
    if head.startswith(JPEG_MAGIC):
        return "image/jpeg"
    if head.startswith(PNG_MAGIC):
        return "image/png"
    return None


class ParseBillRequestSerializer(CurrencyFieldsMixin):
    image = serializers.FileField()
    categories = serializers.JSONField(required=False)

    def validate_image(self, image):
        if image.size > settings.AI_BILL_MAX_BYTES:
            raise serializers.ValidationError("too_large")
        head = image.read(4)
        image.seek(0)
        if sniff_image_mime(head) is None:
            raise serializers.ValidationError("bad_type")
        return image

    def validate_categories(self, value):
        if isinstance(value, str):
            try:
                value = json.loads(value)
            except ValueError:
                raise serializers.ValidationError("invalid") from None
        if not isinstance(value, list) or len(value) > 50:
            raise serializers.ValidationError("invalid")
        for item in value:
            if not isinstance(item, str) or len(item) > 100:
                raise serializers.ValidationError("invalid")
        return value
