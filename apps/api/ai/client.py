import json
import logging
import time

import httpx
from django.conf import settings

logger = logging.getLogger(__name__)

OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"
OVERALL_DEADLINE_S = 20.0
MIN_ATTEMPT_S = 2.0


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


def _outcome(exc):
    """A short, safe label for a failed attempt. Never includes the exception message."""
    if isinstance(exc, httpx.TimeoutException):
        return "timeout"
    if isinstance(exc, httpx.HTTPStatusError):
        return str(exc.response.status_code)
    if isinstance(exc, httpx.HTTPError):
        return "network"
    return "malformed"


def _ms(seconds):
    return int(seconds * 1000)


def call_openrouter(messages, models=None, malformed_ok=False):
    """Try each configured model in order; raise AIUnavailable if all fail.

    The per-model timeout is capped at half of OVERALL_DEADLINE_S so a first model that
    times out still leaves room for a second attempt.
    With malformed_ok, if no model returned a JSON object but at least one answered
    HTTP 200 with malformed content, return {} instead of raising.
    """
    start = time.monotonic()
    malformed = False
    attempts = 0
    for model in models if models is not None else settings.OPENROUTER_MODELS:
        remaining = OVERALL_DEADLINE_S - (time.monotonic() - start)
        if remaining < MIN_ATTEMPT_S:
            logger.warning("openrouter model=%s outcome=skipped_deadline latency_ms=0", model)
            break
        per_model = min(settings.OPENROUTER_TIMEOUT_S, OVERALL_DEADLINE_S / 2, remaining)
        timeout = httpx.Timeout(per_model, connect=min(5.0, per_model))
        attempts += 1
        t0 = time.monotonic()
        try:
            data = _call_model(model, messages, timeout)
        except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError) as exc:
            logger.warning(
                "openrouter model=%s outcome=%s latency_ms=%d",
                model,
                _outcome(exc),
                _ms(time.monotonic() - t0),
            )
            malformed = malformed or isinstance(exc, MalformedContent)
            continue
        logger.info(
            "openrouter model=%s outcome=ok latency_ms=%d", model, _ms(time.monotonic() - t0)
        )
        return data
    if malformed_ok and malformed:
        return {}
    logger.warning(
        "openrouter all_models_failed attempts=%d elapsed_ms=%d",
        attempts,
        _ms(time.monotonic() - start),
    )
    raise AIUnavailable()
