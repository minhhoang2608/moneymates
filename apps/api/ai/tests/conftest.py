import json

import httpx
import pytest
from django.core.cache import cache
from rest_framework.test import APIClient

SECRET = "test-secret"
GOOD = {
    "amount": 200000,
    "note": "Tiền xăng",
    "category": "Di chuyển",
    "payer": "Bình",
}
BODY = {
    "text": "Bình trả tiền xăng hai trăm nghìn",
    "categories": ["Ăn uống", "Di chuyển", "Cà phê", "Khác"],
    "members": ["Tôi", "An", "Bình"],
}


def reply(payload):
    """An OpenRouter-style 200 response carrying `payload` as the message content."""
    content = payload if isinstance(payload, str) else json.dumps(payload)
    return httpx.Response(200, json={"choices": [{"message": {"content": content}}]})


class FakeOpenRouter:
    """Replaces httpx.post. `script` maps model name -> response or exception."""

    def __init__(self):
        self.script = {}
        self.calls = []
        self.bodies = []
        self.sleeps = []

    def __call__(self, url, **kwargs):
        model = kwargs["json"]["model"]
        self.calls.append(model)
        self.bodies.append(kwargs["json"])
        result = self.script.get(model, reply(GOOD))
        if isinstance(result, list):  # one entry per call to this model; the last one repeats
            result = result.pop(0) if len(result) > 1 else result[0]
        if isinstance(result, Exception):
            raise result
        result.request = httpx.Request("POST", url)
        return result


@pytest.fixture(autouse=True)
def _isolate(settings, monkeypatch, db):
    cache.clear()
    from ai import client

    client._reasoning_rejected.clear()
    settings.OPENROUTER_REASONING_EFFORT = "none"
    settings.OPENROUTER_NO_REASONING_MODELS = []
    settings.APP_SHARED_SECRET = SECRET
    settings.OPENROUTER_API_KEY = "test-key"
    settings.OPENROUTER_MODELS = ["m1", "m2"]
    settings.AI_LIMIT_PER_MINUTE = 20
    settings.AI_LIMIT_PER_DAY = 50
    fake = FakeOpenRouter()
    monkeypatch.setattr(httpx, "post", fake)
    monkeypatch.setattr(client.time, "sleep", fake.sleeps.append)

    def no_network(*a, **k):
        raise AssertionError("real network call attempted")

    monkeypatch.setattr(httpx.Client, "send", no_network)
    return fake


@pytest.fixture
def fake(_isolate):
    return _isolate


@pytest.fixture
def post():
    def _post(body=BODY, device="dev-1", secret=SECRET):
        headers = {}
        if device is not None:
            headers["HTTP_X_DEVICE_ID"] = device
        if secret is not None:
            headers["HTTP_X_APP_SECRET"] = secret
        return APIClient().post("/ai/parse-text", body, format="json", **headers)

    return _post


JPEG = b"\xff\xd8\xff\xe0" + b"\x00" * 32
BILL = {
    "amount": 345000,
    "shop": "Bánh căn Nhà Chung",
    "date": "2026-11-22",
    "category": "Ăn uống",
}


@pytest.fixture
def post_bill():
    from django.core.files.uploadedfile import SimpleUploadedFile

    def _post(
        image=JPEG, categories=None, device="dev-1", secret=SECRET, name="bill.jpg", extra=None
    ):
        data = dict(extra or {})
        if image is not None:
            data["image"] = SimpleUploadedFile(name, image, content_type="image/jpeg")
        if categories is not None:
            data["categories"] = categories
        headers = {}
        if device is not None:
            headers["HTTP_X_DEVICE_ID"] = device
        if secret is not None:
            headers["HTTP_X_APP_SECRET"] = secret
        return APIClient().post("/ai/parse-bill", data, format="multipart", **headers)

    return _post


MATE_BODY = {
    "sentence": "An trả lẩu 800k",
    "categories": ["Ăn uống", "Khác"],
    "members": ["Tôi", "An", "Bình", "Chi"],
}


@pytest.fixture
def post_mate():
    def _post(body=MATE_BODY, device="dev-1", secret=SECRET):
        headers = {}
        if device is not None:
            headers["HTTP_X_DEVICE_ID"] = device
        if secret is not None:
            headers["HTTP_X_APP_SECRET"] = secret
        return APIClient().post("/ai/mate", body, format="json", **headers)

    return _post
