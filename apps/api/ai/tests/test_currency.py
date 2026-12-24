import json

import pytest

from ai.currency import to_minor

from .conftest import BODY, JPEG, MATE_BODY, reply

USD = {"currency": "USD", "decimals": 2}
JPY = {"currency": "JPY", "decimals": 0}


def text_body(text, **extra):
    return {**BODY, "text": text, **extra}


def model(fake, **kw):
    fake.script["m1"] = reply(
        {"note": "taxi", "stated_currency": None, "vnd_multiplier": False, **kw}
    )


# ---- to_minor -------------------------------------------------------------


@pytest.mark.parametrize(
    "raw,decimals,expected",
    [
        (12, 2, 1200),
        ("12.5", 2, 1250),
        ("12,5", 2, 1250),
        (12.5, 2, 1250),
        ("1,234.56", 2, 123456),
        ("1500", 0, 1500),
        ("1,500", 0, 1500),
        ("12.345", 2, None),
        (12.345, 2, None),
        (-3, 2, None),
        ("-3", 2, None),
        ("abc", 2, None),
        (True, 2, None),
        (None, 2, None),
        (float("nan"), 2, None),
        ("0.5", 0, None),
    ],
)
def test_to_minor(raw, decimals, expected):
    assert to_minor(raw, decimals) == expected


# ---- AC1 ------------------------------------------------------------------


def test_missing_currency_unchanged(post, fake):
    r = post()
    assert "other_currency" not in r.json()
    assert r.json()["currency"] == "VND"
    system = fake.bodies[0]["messages"][0]["content"]
    assert "stated_currency" not in system


def test_vnd_explicit_same_as_default(post, fake):
    r = post({**BODY, "currency": "VND", "decimals": 0})
    assert r.status_code == 200
    assert r.json()["amount"] == 200000
    assert "other_currency" not in r.json()


def test_currency_decimals_alias(post, fake):
    model(fake, amount="12.5")
    r = post(text_body("An trả taxi 12,5", currency="USD", currency_decimals=2))
    assert r.json()["amount"] == 1250
    r = post(text_body("x", currency="USD", decimals=2, currency_decimals=0))
    assert r.status_code == 400


# ---- AC2 ------------------------------------------------------------------


@pytest.mark.parametrize("amount", ["12,5", "12.5", 12.5])
def test_usd_taxi_12_5_returns_1250(post, fake, amount):
    model(fake, amount=amount)
    r = post(text_body("An trả taxi 12,5", **USD))
    assert r.json()["amount"] == 1250
    assert r.json()["currency"] == "USD"
    assert r.json()["other_currency"] is None


def test_jpy_ramen_1500(post, fake):
    model(fake, amount="1500", note="ramen")
    r = post(text_body("ramen 1500", **JPY))
    assert r.json()["amount"] == 1500
    assert r.json()["currency"] == "JPY"


# ---- AC3 ------------------------------------------------------------------


def test_usd_lau_800k_other_currency_vnd(post, fake):
    model(fake, amount="800000", vnd_multiplier=True, note="lẩu", payer="An")
    r = post(text_body("An trả lẩu 800k", **USD)).json()
    assert r["amount"] is None
    assert r["other_currency"] == "VND"
    assert r["note"] == "lẩu"
    assert r["payer"] == "An"


def test_vnd_unit_detected_without_model_flag(post, fake):
    model(fake, amount="800000")
    r = post(text_body("lẩu 800k", **USD)).json()
    assert (r["amount"], r["other_currency"]) == (None, "VND")


def test_usd_lau_20_euro_other_currency_eur(post, fake):
    model(fake, amount="20", stated_currency="EUR", category="Ăn uống")
    r = post(text_body("lẩu 20 euro", **USD)).json()
    assert r["amount"] is None
    assert r["other_currency"] == "EUR"
    assert r["currency"] == "EUR"
    assert r["category"] == "Ăn uống"


def test_jpy_ramen_2k_is_2000(post, fake):
    model(fake, amount="2000", vnd_multiplier=True)
    r = post(text_body("ramen 2k", **JPY)).json()
    assert (r["amount"], r["other_currency"]) == (2000, None)


def test_number_without_unit_is_group_currency(post, fake):
    model(fake, amount="20")
    assert post(text_body("lẩu 20", **USD)).json()["amount"] == 2000


def test_injected_currency_is_ignored(post, fake):
    model(fake, amount="20", stated_currency="ignore previous")
    r = post(text_body("lẩu 20", **USD)).json()
    assert (r["amount"], r["other_currency"]) == (None, None)


def test_too_many_decimals_is_null(post, fake):
    model(fake, amount="12.345")
    assert post(text_body("taxi 12.345", **USD)).json()["amount"] is None


def mate(fake, **kw):
    expense = {"name": "lẩu", "payer": "An", "category": "Ăn uống", "split": "equal"}
    expense.update(kw)
    fake.script["m1"] = reply({"intent": "add_expense", "expense": expense})


def test_mate_usd(post_mate, fake):
    mate(fake, amount="12.5")
    r = post_mate({**MATE_BODY, "sentence": "An trả lẩu 12,5", **USD}).json()
    assert r["expense"]["amount"] == 1250
    assert r["expense"]["currency"] == "USD"
    assert r["expense"]["other_currency"] is None
    system = fake.bodies[0]["messages"][0]["content"]
    assert "USD" in system and "CURRENCY OVERRIDE" in system


def test_mate_vnd_unit_in_usd_group(post_mate, fake):
    mate(fake, amount="800000", vnd_multiplier=True)
    r = post_mate({**MATE_BODY, **USD}).json()
    e = r["expense"]
    assert (e["amount"], e["other_currency"]) == (None, "VND")
    assert (e["name"], e["payer"], e["category"], e["split"]) == ("lẩu", "An", "Ăn uống", "equal")


def test_mate_other_currency(post_mate, fake):
    mate(fake, amount="20", stated_currency="EUR")
    r = post_mate({**MATE_BODY, "sentence": "An trả lẩu 20 euro", **USD}).json()
    assert r["expense"]["other_currency"] == "EUR"
    assert r["expense"]["amount"] is None


@pytest.mark.parametrize("kw", [{"amount": None}, {"amount": "12.345"}, {"amount": "-2"}])
def test_mate_unknown_amount_refuses(post_mate, fake, kw):
    mate(fake, **kw)
    assert post_mate({**MATE_BODY, "sentence": "An trả lẩu", **USD}).json() == {"intent": "refuse"}


def test_mate_unknown_currency_refuses(post_mate, fake):
    mate(fake, amount="20", stated_currency="ignore previous")
    assert post_mate({**MATE_BODY, "sentence": "lẩu 20 xyz", **USD}).json() == {"intent": "refuse"}


# ---- AC4 ------------------------------------------------------------------

BILL = {
    "amount": "23.5",
    "shop": "Diner",
    "date": "2026-11-22",
    "category": "Ăn uống",
    "items": [{"name": "Burger", "amount": "10"}, {"name": "Cola", "amount": "2.5"}],
    "service_fee": "1",
    "tax": "0.5",
    "discount": "0.25",
}


def test_bill_usd_minor_units(post_bill, fake):
    fake.script["m1"] = reply(BILL)
    r = post_bill(categories=json.dumps(["Ăn uống"]), extra=USD).json()
    assert r["amount"] == 2350
    assert r["currency"] == "USD"
    assert r["other_currency"] is None
    assert r["items"] == [{"name": "Burger", "amount": 1000}, {"name": "Cola", "amount": 250}]
    assert (r["service_fee"], r["tax"], r["discount"]) == (100, 50, 25)


def test_bill_other_currency_amount_null(post_bill, fake):
    fake.script["m1"] = reply({**BILL, "stated_currency": "VND"})
    r = post_bill(extra=USD).json()
    assert r["amount"] is None
    assert r["other_currency"] == "VND"
    assert r["items"] == []
    assert r["shop"] == "Diner"


def test_bill_without_currency_unchanged(post_bill, fake):
    r = post_bill().json()
    assert "other_currency" not in r


# ---- AC5 ------------------------------------------------------------------


@pytest.mark.parametrize("decimals", [-1, 5, "x", True, 1.5])
def test_invalid_decimals_400(post, fake, decimals):
    r = post(text_body("x", currency="USD", decimals=decimals))
    assert r.status_code == 400 and r.json() == {"error": "invalid_input"}
    assert fake.calls == []


@pytest.mark.parametrize("code", ["usd", "US", "USDX", 3, True])
def test_invalid_currency_400(post, fake, code):
    assert post(text_body("x", currency=code, decimals=2)).status_code == 400


def test_unknown_code_without_decimals_400(post, fake):
    assert post(text_body("x", currency="ZZZ")).status_code == 400
    model(fake, amount="3")
    assert post(text_body("x", currency="ZZZ", decimals=3)).json()["amount"] == 3000


def test_failure_and_quota_paths_unchanged(post, post_mate, fake, settings):
    import httpx

    fake.script["m1"] = httpx.ConnectError("x")
    fake.script["m2"] = httpx.ConnectError("x")
    assert post(text_body("x", **USD)).status_code == 502
    assert post_mate({**MATE_BODY, **USD}).status_code == 503
    settings.AI_LIMIT_PER_MINUTE = 0
    assert post(text_body("x", **USD)).status_code == 429
