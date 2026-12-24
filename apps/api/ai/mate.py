"""Strict validation of the model output for POST /ai/mate.

The response is built field by field from a whitelist; nothing the model wrote
passes through unless it matches the user's own sentence or the app's own values.
"""

import re
import unicodedata
from datetime import date

from .currency import classify, is_default

QUERY_TYPES = (
    "owed_to_me",
    "i_owe",
    "group_total",
    "by_category",
    "by_person",
    "by_day",
    "recent",
)
REFUSE = {"intent": "refuse"}
_ISO = re.compile(r"\d{4}-\d{2}-\d{2}")
_PUNCT = re.compile(r"^[\W_]+|[\W_]+$")


def _norm(value):
    return unicodedata.normalize("NFC", value).strip().casefold()


def _tokens(value):
    out = []
    for tok in _norm(value).split():
        tok = _PUNCT.sub("", tok)
        if tok:
            out.append(tok)
    return out


def _pick(value, allowed):
    if not isinstance(value, str):
        return None
    wanted = _norm(value)
    for item in allowed:
        if _norm(item) == wanted:
            return item
    return None


def _name(value, sentence):
    """The model's name only if every word is in the sentence, in order; user words returned."""
    if not isinstance(value, str):
        return None
    name_tokens = _tokens(value)
    if not name_tokens:
        return None
    words = _tokens(sentence)
    pos = 0
    for tok in name_tokens:
        try:
            pos = words.index(tok, pos) + 1
        except ValueError:
            return None
    name = " ".join(name_tokens)
    return name if len(name) <= 100 else None


def _date(value, today):
    if not isinstance(value, str) or not _ISO.fullmatch(value):
        return None
    try:
        parsed = date.fromisoformat(value)
    except ValueError:
        return None
    return parsed.isoformat() if parsed <= today else None


def clean_mate(raw, sentence, categories, members, today, currency="VND", decimals=0):
    """`today` is a datetime.date. Returns the validated response body."""
    if not isinstance(raw, dict):
        return dict(REFUSE)
    intent = raw.get("intent")
    if intent == "query":
        query = raw.get("query")
        qtype = query.get("type") if isinstance(query, dict) else None
        if isinstance(qtype, str) and qtype in QUERY_TYPES:
            return {"intent": "query", "query": {"type": qtype}}
        return dict(REFUSE)
    if intent == "add_expense":
        expense = raw.get("expense")
        if not isinstance(expense, dict):
            return dict(REFUSE)
        other = None
        code = currency
        if is_default(currency, decimals):
            amount = expense.get("amount")
            if isinstance(amount, bool) or not isinstance(amount, int) or amount <= 0:
                return dict(REFUSE)
        else:
            amount, currency, other = classify(
                expense.get("amount"),
                currency,
                decimals,
                stated=expense.get("stated_currency"),
                vnd_multiplier=expense.get("vnd_multiplier"),
                text=sentence,
            )
            if other is None and (amount is None or amount <= 0):
                return dict(REFUSE)
        body = {
            "amount": amount,
            "name": _name(expense.get("name"), sentence),
            "payer": _pick(expense.get("payer"), members),
            "category": _pick(expense.get("category"), categories),
            "split": "equal",
            "date": _date(expense.get("date"), today),
        }
        if not is_default(code, decimals):
            body["currency"] = currency
            body["other_currency"] = other
        return {"intent": "add_expense", "expense": body}
    return dict(REFUSE)
