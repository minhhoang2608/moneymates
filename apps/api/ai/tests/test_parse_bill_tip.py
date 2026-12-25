"""Tip and service charge come back as service_fee from POST /ai/parse-bill (#976).

OpenRouter is mocked.
"""

import pytest

from .conftest import reply

USD = {"currency": "USD", "decimals": 2}


def _run(post_bill, fake, payload, extra=None):
    fake.script["m1"] = reply(payload)
    r = post_bill(extra=extra)
    assert r.status_code == 200
    return r.json()


def test_usd_bill_tip_is_service_fee(post_bill, fake):
    body = _run(
        post_bill,
        fake,
        {
            "amount": "50.10",
            "stated_currency": "USD",
            "shop": "Diner",
            "items": [
                {"name": "Burger", "amount": "24.00"},
                {"name": "Fries", "amount": "5.50"},
                {"name": "Coffee", "amount": "10.50"},
            ],
            "tax": "4.10",
            "service_fee": "6.00",
        },
        USD,
    )
    assert body["service_fee"] == 600
    assert body["tax"] == 410
    assert sum(i["amount"] for i in body["items"]) == 4000
    total = sum(i["amount"] for i in body["items"]) + body["tax"] + body["service_fee"]
    assert total - (body["discount"] or 0) == body["amount"] == 5010


def test_vnd_bill_service_fee_balances_total(post_bill, fake):
    body = _run(
        post_bill,
        fake,
        {
            "amount": 330000,
            "items": [{"name": "Lẩu", "amount": 280000}, {"name": "Bia", "amount": 20000}],
            "tax": 10000,
            "service_fee": 20000,
        },
    )
    assert sum(i["amount"] for i in body["items"]) + body["tax"] + body["service_fee"] == 330000


@pytest.mark.parametrize(
    "fee,extra,expected",
    [
        (["6.00", "2.50"], USD, 850),
        (
            [{"name": "Tip", "amount": "6.00"}, {"name": "Service charge", "amount": "3.00"}],
            USD,
            900,
        ),
        ([10000, 5000], None, 15000),
        (["6.00", "abc", -1, None], USD, 600),
        ([], USD, None),
        (["abc"], USD, None),
        ([], None, None),
    ],
)
def test_fee_lines(post_bill, fake, fee, extra, expected):
    body = _run(post_bill, fake, {"amount": 100 if extra else 100000, "service_fee": fee}, extra)
    assert body["service_fee"] == expected


@pytest.mark.parametrize("extra", [None, USD])
def test_prompt_names_tip_gratuity_service_charge(post_bill, fake, extra):
    _run(post_bill, fake, {"amount": 100000}, extra)
    system = fake.bodies[0]["messages"][0]["content"]
    for word in ("tip", "gratuity", "service charge", "service_fee", "add them together"):
        assert word in system
    assert "never put subtotal, tax, tip" in system
