"""Contract check: the mobile parse-text fixture (single source of truth) matches the endpoint."""

import json
from pathlib import Path

from .conftest import BODY, reply

FIXTURE = Path(__file__).resolve().parents[4] / "apps/mobile/e2e/fixtures/parse-text.json"
DATA = json.loads(FIXTURE.read_text(encoding="utf-8"))
CONTRACT = DATA["contract"]
USD = {"currency": "USD", "decimals": 2}


def test_request_keys_are_the_ones_the_view_takes():
    assert CONTRACT["path"] == "/ai/parse-text"
    assert sorted(CONTRACT["requestKeys"]) == sorted(BODY)
    assert sorted(CONTRACT["currencyRequestKeys"]) == sorted({**BODY, **USD})


def test_vnd_response_is_the_legacy_shape(post, fake):
    fake.script["m1"] = reply({k: v for k, v in DATA["responseVnd"].items() if k != "currency"})
    body = post().json()
    assert body == DATA["responseVnd"]
    assert sorted(body) == sorted(CONTRACT["responseKeys"])


def test_usd_response_matches_fixture(post, fake):
    fake.script["m1"] = reply(
        {"amount": "12,5", "note": "taxi", "category": "Di chuyển", "payer": "An"}
    )
    body = post({**BODY, "text": "An trả taxi 12,5", **USD}).json()
    assert body == DATA["responseUsd"]
    assert sorted(body) == sorted(CONTRACT["currencyResponseKeys"])


def test_other_currency_response_matches_fixture(post, fake):
    fake.script["m1"] = reply(
        {
            "amount": "20",
            "stated_currency": "EUR",
            "note": "lẩu",
            "category": "Ăn uống",
            "payer": "An",
        }
    )
    body = post({**BODY, "text": "An trả lẩu 20 euro", **USD}).json()
    assert body == DATA["responseOther"]
    assert sorted(body) == sorted(CONTRACT["currencyResponseKeys"])
