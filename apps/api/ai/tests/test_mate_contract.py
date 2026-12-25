"""Contract check: the mobile Mate fixtures (single source of truth) match the endpoint."""

import datetime
import json
from pathlib import Path

import pytest

from ai.mate import QUERY_TYPES

from .conftest import MATE_BODY, reply

FIXTURES = Path(__file__).resolve().parents[4] / "apps/mobile/src/lib/mate/__fixtures__"
ANSWERS = json.loads((FIXTURES / "answers.json").read_text(encoding="utf-8"))
CONTRACT = json.loads((FIXTURES / "contract.json").read_text(encoding="utf-8"))
CURRENCY_ANSWERS = json.loads((FIXTURES / "answersCurrency.json").read_text(encoding="utf-8"))
CATEGORIES = ["Ăn uống", "Khác"]
MEMBERS = ["Tôi", "An", "Bình"]


@pytest.fixture(autouse=True)
def _today(monkeypatch):
    monkeypatch.setattr("ai.views._today", lambda: datetime.date(2026, 12, 23))


def _ask(post_mate, fake, answer, sentence=MATE_BODY["sentence"]):
    fake.script["m1"] = reply(answer)
    return post_mate({"sentence": sentence, "categories": CATEGORIES, "members": MEMBERS})


@pytest.mark.parametrize("name", sorted(ANSWERS))
def test_fixture_is_a_possible_answer(post_mate, fake, name):
    """A model answer equal to the fixture comes back unchanged (`name` in lower case)."""
    answer = ANSWERS[name]
    said = (answer.get("expense") or {}).get("name")
    r = _ask(post_mate, fake, answer, sentence=f"{said} 200k 300k" if said else "200k 300k")
    assert r.status_code == 200
    expected = json.loads(json.dumps(answer))
    if said:
        expected["expense"]["name"] = said.lower()
    assert r.json() == expected


def test_name_outside_the_sentence_is_null(post_mate, fake):
    r = _ask(post_mate, fake, ANSWERS["foreignName"], sentence="lẩu 200k 300k")
    assert r.json()["expense"]["name"] is None


def test_response_shape(post_mate, fake):
    body = _ask(post_mate, fake, ANSWERS["addExpense"], sentence="ăn tối 200k 300k").json()
    assert sorted(body["expense"]) == sorted(CONTRACT["expenseKeys"])
    assert list(QUERY_TYPES) == CONTRACT["queryTypes"]
    assert CONTRACT["path"] == "/ai/mate"
    assert sorted(CONTRACT["requestKeys"]) == sorted(MATE_BODY)


def _body(**kw):
    return {"sentence": "lẩu 200k", "categories": ["Khác"], "members": ["An"], **kw}


@pytest.mark.parametrize("over", [0, 1])
@pytest.mark.parametrize("field", ["sentence", "categories", "members", "name"])
def test_limits_are_the_ones_the_app_uses(post_mate, fake, field, over):
    fake.script["m1"] = reply(ANSWERS["refuse"])
    size = CONTRACT["limits"][field] + over
    body = {
        "sentence": _body(sentence="a" * size),
        "categories": _body(categories=[f"c{i}" for i in range(size)]),
        "members": _body(members=[f"m{i}" for i in range(size)]),
        "name": _body(members=["n" * size]),
    }[field]
    assert post_mate(body).status_code == (400 if over else 200)


def test_blank_member_is_refused(post_mate):
    """Why the app sends "Tôi" when the user has no profile name."""
    assert post_mate(_body(members=["", "An"])).status_code == 400


@pytest.mark.parametrize("name", sorted(CURRENCY_ANSWERS))
def test_currency_fixture_is_what_a_usd_group_gets(post_mate, fake, name):
    """A USD group gets the fixture back, with `currency` and `other_currency`."""
    answer = CURRENCY_ANSWERS[name]
    model_says = {
        "intent": "add_expense",
        "expense": {
            **answer["expense"],
            "amount": "25" if name == "usdAmount" else "20",
            "stated_currency": answer["expense"]["other_currency"],
        },
    }
    fake.script["m1"] = reply(model_says)
    body = {
        "sentence": "lẩu 25 hai mươi",
        "categories": CATEGORIES,
        "members": MEMBERS,
        "currency": "USD",
        "decimals": 2,
    }
    r = post_mate(body)
    assert r.status_code == 200
    assert r.json() == answer
    assert sorted(r.json()["expense"]) == sorted(CONTRACT["currencyExpenseKeys"])
    assert sorted(body) == sorted(CONTRACT["currencyRequestKeys"])
