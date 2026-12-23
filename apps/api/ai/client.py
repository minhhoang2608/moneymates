import json
import logging
import time

import httpx
from django.conf import settings

logger = logging.getLogger(__name__)

OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"
OVERALL_DEADLINE_S = 20.0


class AIUnavailable(Exception):
    pass


class MalformedContent(ValueError):
    """The model answered HTTP 200 but its content is not a JSON object."""


def _call_model(model, messages, timeout):
    resp = httpx.post(
        OPENROUTER_URL,
        headers={"Authorization": f"Bearer {settings.OPENROUTER_API_KEY}"},
        json={
            "model": model,
            "messages": messages,
            "response_format": {"type": "json_object"},
        },
        timeout=timeout,
    )
    resp.raise_for_status()
    content = resp.json()["choices"][0]["message"]["content"]
    try:
        data = json.loads(content)
    except (ValueError, TypeError):
        raise MalformedContent("not json") from None
    if not isinstance(data, dict):
        raise MalformedContent("not an object")
    return data


def call_openrouter(messages, models=None, malformed_ok=False):
    """Try each configured model in order; raise AIUnavailable if all fail.

    With malformed_ok, if no model returned a JSON object but at least one answered
    HTTP 200 with malformed content, return {} instead of raising.
    """
    start = time.monotonic()
    malformed = False
    for model in models if models is not None else settings.OPENROUTER_MODELS:
        remaining = OVERALL_DEADLINE_S - (time.monotonic() - start)
        if remaining <= 0:
            break
        t0 = time.monotonic()
        try:
            data = _call_model(model, messages, min(settings.OPENROUTER_TIMEOUT_S, remaining))
        except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError) as exc:
            logger.warning(
                "openrouter model=%s outcome=%s latency=%.2fs",
                model,
                type(exc).__name__,
                time.monotonic() - t0,
            )
            malformed = malformed or isinstance(exc, MalformedContent)
            continue
        logger.info("openrouter model=%s outcome=ok latency=%.2fs", model, time.monotonic() - t0)
        return data
    if malformed_ok and malformed:
        return {}
    raise AIUnavailable()
