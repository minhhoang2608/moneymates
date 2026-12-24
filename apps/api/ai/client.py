import json
import logging
import re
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


_FENCE = re.compile(r"```[a-zA-Z0-9]*\s*(.*?)```", re.DOTALL)
MAX_BRACE_SCANS = 50
ENDPOINTS = ("text", "bill", "mate")


def _extract_object(content):
    """Return the JSON object in a model answer: plain, fenced, or wrapped in prose."""
    if not isinstance(content, str):
        raise MalformedContent("not text")
    try:
        data = json.loads(content)
    except ValueError:
        data = None
    else:
        if isinstance(data, dict):
            return data
        raise MalformedContent("not an object")
    candidates = [m.group(1) for m in _FENCE.finditer(content)] + [content]
    decoder = json.JSONDecoder()
    scans = 0
    for text in candidates:
        pos = text.find("{")
        while pos != -1 and scans < MAX_BRACE_SCANS:
            scans += 1
            try:
                obj, _ = decoder.raw_decode(text, pos)
            except ValueError:
                obj = None
            if isinstance(obj, dict):
                return obj
            pos = text.find("{", pos + 1)
    raise MalformedContent("no json object")


# Models that rejected the `reasoning` field with HTTP 400/422 in this process.
_reasoning_rejected = set()


def _wants_reasoning_field(model):
    return (
        bool(settings.OPENROUTER_REASONING_EFFORT)
        and model not in settings.OPENROUTER_NO_REASONING_MODELS
        and model not in _reasoning_rejected
    )


def _request_body(model, messages, reasoning):
    body = {
        "model": model,
        "messages": messages,
        "response_format": {"type": "json_object"},
    }
    if reasoning:
        body["reasoning"] = {"effort": settings.OPENROUTER_REASONING_EFFORT, "exclude": True}
    return body


def _call_model(model, messages, timeout, reasoning=False):
    resp = httpx.post(
        OPENROUTER_URL,
        headers={"Authorization": f"Bearer {settings.OPENROUTER_API_KEY}"},
        json=_request_body(model, messages, reasoning),
        timeout=timeout,
    )
    resp.raise_for_status()
    content = resp.json()["choices"][0]["message"]["content"]
    return _extract_object(content)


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


def call_openrouter(
    messages,
    models=None,
    malformed_ok=False,
    endpoint="text",
    model_timeout_s=None,
    total_timeout_s=None,
):
    """Try each configured model in order; raise AIUnavailable if all fail.

    The per-model timeout is capped at half of OVERALL_DEADLINE_S so a first model that
    times out still leaves room for a second attempt.
    With malformed_ok, if no model returned a JSON object but at least one answered
    HTTP 200 with malformed content, return {} instead of raising.
    """
    if endpoint not in ENDPOINTS:
        raise ValueError("unknown endpoint")
    model_limit = settings.OPENROUTER_TIMEOUT_S if model_timeout_s is None else model_timeout_s
    total = OVERALL_DEADLINE_S if total_timeout_s is None else total_timeout_s
    start = time.monotonic()
    malformed = False
    attempts = 0
    for model in models if models is not None else settings.OPENROUTER_MODELS:
        remaining = total - (time.monotonic() - start)
        if remaining < MIN_ATTEMPT_S:
            logger.warning(
                "openrouter model=%s outcome=skipped_deadline latency_ms=0 endpoint=%s",
                model,
                endpoint,
            )
            break
        per_model = min(model_limit, total / 2, remaining)
        timeout = httpx.Timeout(per_model, connect=min(5.0, per_model))
        attempts += 1
        t0 = time.monotonic()
        try:
            try:
                data = _call_model(model, messages, timeout, _wants_reasoning_field(model))
            except httpx.HTTPStatusError as exc:
                if exc.response.status_code not in (400, 422) or not _wants_reasoning_field(model):
                    raise
                logger.warning(
                    "openrouter model=%s outcome=reasoning_rejected latency_ms=%d endpoint=%s",
                    model,
                    _ms(time.monotonic() - t0),
                    endpoint,
                )
                _reasoning_rejected.add(model)
                retry_s = min(per_model, max(total - (time.monotonic() - start), 0.5))
                retry_timeout = httpx.Timeout(retry_s, connect=min(5.0, retry_s))
                t0 = time.monotonic()
                data = _call_model(model, messages, retry_timeout, False)
        except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError) as exc:
            logger.warning(
                "openrouter model=%s outcome=%s latency_ms=%d endpoint=%s",
                model,
                _outcome(exc),
                _ms(time.monotonic() - t0),
                endpoint,
            )
            malformed = malformed or isinstance(exc, MalformedContent)
            continue
        logger.info(
            "openrouter model=%s outcome=ok latency_ms=%d endpoint=%s",
            model,
            _ms(time.monotonic() - t0),
            endpoint,
        )
        return data
    if malformed_ok and malformed:
        return {}
    logger.warning(
        "openrouter all_models_failed attempts=%d elapsed_ms=%d endpoint=%s",
        attempts,
        _ms(time.monotonic() - start),
        endpoint,
    )
    raise AIUnavailable()
