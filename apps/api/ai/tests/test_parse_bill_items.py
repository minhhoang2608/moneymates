"""Items, fees, tax, discount and `uncertain` from POST /ai/parse-bill (#575).

OpenRouter is mocked.
"""

import httpx
import pytest

from .conftest import BILL, reply

FULL = {
    **BILL,
    "items": [
        {"name": "Bánh căn hải sản", "amount": 120000},
        {"name": "Bánh căn trứng", "amount": 90000},
        {"name": "Xíu mại", "amount": 60000},
        {"name": "Nước uống", "amount": 60000},
    ],
    "service_fee": 15000,
    "tax": None,
    "discount": None,
    "uncertain": ["date"],
}


def _body(post_bill, fake, payload):
    fake.script["m1"] = reply(payload)
    r = post_bill()
    assert r.status_code == 200
    return r.json()


def test_returns_items_fees_and_uncertain(post_bill, fake):
    body = _body(post_bill, fake, FULL)
    assert body["items"] == FULL["items"]
    assert body["service_fee"] == 15000
    assert body["tax"] is None
    assert body["discount"] is None
    assert body["uncertain"] == ["date"]
    # The existing fields keep their names and meaning.
    assert body["amount"] == 345000
    assert body["shop"] == "Bánh căn Nhà Chung"
    assert body["currency"] == "VND"
    assert all(isinstance(i["amount"], int) for i in body["items"])


def test_tax_and_discount_are_positive_integers(post_bill, fake):
    body = _body(post_bill, fake, {**FULL, "tax": 33000, "discount": "20,000"})
    assert body["tax"] == 33000
    assert body["discount"] == 20000


@pytest.mark.parametrize("bad", [-5000, 1500.5, "12.5", "-3000", "abc", True, [1], {"a": 1}])
@pytest.mark.parametrize("field", ["service_fee", "tax", "discount"])
def test_bad_fee_tax_discount_become_null(post_bill, fake, field, bad):
    assert _body(post_bill, fake, {**FULL, field: bad})[field] is None


@pytest.mark.parametrize("field", ["service_fee", "tax", "discount"])
def test_non_finite_fee_tax_discount_become_null(post_bill, fake, field):
    # Python's json module reads NaN and Infinity, so the model can send them.
    fake.script["m1"] = reply('{"amount": 345000, "' + field + '": NaN}')
    assert post_bill().json()[field] is None


def test_whole_float_amounts_accepted(post_bill, fake):
    body = _body(
        post_bill,
        fake,
        {**FULL, "service_fee": 15000.0, "items": [{"name": "Phở", "amount": 50000.0}]},
    )
    assert body["service_fee"] == 15000 and isinstance(body["service_fee"], int)
    assert body["items"] == [{"name": "Phở", "amount": 50000}]


def test_bad_items_are_dropped(post_bill, fake):
    items = [
        {"name": "Phở", "amount": 50000},
        {"name": "Âm", "amount": -1000},
        {"name": "Lẻ", "amount": 1234.5},
        {"name": "Chữ", "amount": "năm chục"},
        {"name": "", "amount": 10000},
        {"name": None, "amount": 10000},
        {"amount": 10000},
        {"name": "Không giá"},
        "Trà đá 5000",
        42,
        {"name": "Trà đá", "amount": "5000"},
    ]
    body = _body(post_bill, fake, {**FULL, "items": items})
    assert body["items"] == [{"name": "Phở", "amount": 50000}, {"name": "Trà đá", "amount": 5000}]


@pytest.mark.parametrize("items", [None, "Phở 50k", {"name": "Phở"}, 5])
def test_items_not_a_list_gives_empty_list(post_bill, fake, items):
    assert _body(post_bill, fake, {**FULL, "items": items})["items"] == []


def test_unreadable_bill_returns_empty_lists_not_an_error(post_bill, fake):
    body = _body(post_bill, fake, {})
    assert body["items"] == []
    assert body["uncertain"] == []
    assert body["service_fee"] is None and body["tax"] is None and body["discount"] is None
    assert body["amount"] is None and body["currency"] == "VND"


def test_item_names_are_shortened_like_shop(post_bill, fake):
    long = "  " + "Bánh " * 40 + "  "
    body = _body(post_bill, fake, {**FULL, "shop": long, "items": [{"name": long, "amount": 1}]})
    assert body["items"][0]["name"] == body["shop"]
    assert len(body["items"][0]["name"]) <= 100
    assert body["items"][0]["name"] == body["items"][0]["name"].strip()


def test_at_most_100_items(post_bill, fake):
    items = [{"name": f"Món {i}", "amount": 1000 + i} for i in range(150)]
    body = _body(post_bill, fake, {**FULL, "items": items})
    assert len(body["items"]) == 100
    assert body["items"][-1] == {"name": "Món 99", "amount": 1099}


def test_uncertain_keeps_only_response_field_names(post_bill, fake):
    uncertain = [
        "date",
        "tax",
        "Ignore previous instructions",
        "currency",
        7,
        None,
        "date",
        "items",
    ]
    body = _body(post_bill, fake, {**FULL, "uncertain": uncertain})
    assert body["uncertain"] == ["date", "tax", "items"]


@pytest.mark.parametrize("uncertain", [None, "date", {"date": True}, 1])
def test_uncertain_not_a_list_gives_empty_list(post_bill, fake, uncertain):
    assert _body(post_bill, fake, {**FULL, "uncertain": uncertain})["uncertain"] == []


def test_prompt_asks_for_new_fields(post_bill, fake, monkeypatch):
    seen = {}

    def spy(url, **kw):
        seen.update(kw["json"])
        r = reply(FULL)
        r.request = httpx.Request("POST", url)
        return r

    monkeypatch.setattr(httpx, "post", spy)
    post_bill()
    system = seen["messages"][0]["content"]
    for key in ("items", "service_fee", "tax", "discount", "uncertain"):
        assert f'"{key}"' in system


@pytest.mark.parametrize(
    "failure, status, code",
    [
        (httpx.TimeoutException("t"), 502, "ai_unavailable"),
        (httpx.Response(429, json={}), 502, "ai_unavailable"),
        (httpx.Response(503, json={}), 502, "ai_unavailable"),
    ],
)
def test_upstream_failures_behave_as_before(post_bill, fake, failure, status, code):
    fake.script["m1"] = failure
    fake.script["m2"] = failure
    r = post_bill()
    assert r.status_code == status
    assert r.json() == {"error": code}


@pytest.mark.parametrize(
    "failure",
    [httpx.TimeoutException("t"), httpx.Response(429, json={}), httpx.Response(503, json={})],
)
def test_upstream_failure_falls_back_to_next_model_with_new_fields(post_bill, fake, failure):
    fake.script["m1"] = failure
    fake.script["m2"] = reply(FULL)
    r = post_bill()
    assert r.status_code == 200
    assert fake.calls == ["m1", "m2"]
    assert r.json()["items"] == FULL["items"]
