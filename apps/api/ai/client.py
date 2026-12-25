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
RETRY_WAIT_S = 1.0
MAX_RETRY_WAIT_S = 10.0
MAX_ROUNDS = 10
MAX_ATTEMPTS = 16
LATER_ROUND_MODELS = 2
TRANSIENT_STATUSES = frozenset({408, 429, 500, 502, 503, 504})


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


def _raise_for_error_body(resp, body):
    """OpenRouter can answer HTTP 200 with {"error": {"code": N}}. Read only the numeric code."""
    error = body.get("error") if isinstance(body, dict) else None
    if not isinstance(error, dict):
        return
    code = error.get("code")
    if isinstance(code, int) and not isinstance(code, bool) and 400 <= code <= 599:
        raise httpx.HTTPStatusError(
            "upstream error",
            request=resp.request,
            response=httpx.Response(code, request=resp.request),
        )


def _call_model(model, messages, timeout, reasoning=False):
    resp = httpx.post(
        OPENROUTER_URL,
        headers={"Authorization": f"Bearer {settings.OPENROUTER_API_KEY}"},
        json=_request_body(model, messages, reasoning),
        timeout=timeout,
    )
    resp.raise_for_status()
    body = resp.json()
    _raise_for_error_body(resp, body)
    content = body["choices"][0]["message"]["content"]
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


def _is_transient(exc):
    """True for failures that may go away on their own: temporary HTTP errors, network, timeouts."""
    if isinstance(exc, httpx.HTTPStatusError):
        return exc.response.status_code in TRANSIENT_STATUSES
    return isinstance(exc, httpx.HTTPError)


def _retry_after_s(exc):
    """Seconds from a Retry-After header (numeric form only), or None."""
    if not isinstance(exc, httpx.HTTPStatusError):
        return None
    try:
        value = float(exc.response.headers.get("Retry-After"))
    except (TypeError, ValueError):
        return None
    return value if 0 <= value < float("inf") else None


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
    """Try the configured models; raise AIUnavailable if the call cannot succeed in time.

    The per-model timeout is capped at half of the total limit so a first model that
    times out still leaves room for a second attempt.
    With malformed_ok, if no model returned a JSON object but at least one answered
    HTTP 200 with malformed content, return {} instead of raising.
    Round 1 tries every model. Models that failed with a temporary error (429, 5xx, network,
    timeout) stay in play. Round N >= 2 waits min(RETRY_WAIT_S * 2**(N-2), MAX_RETRY_WAIT_S)
    (1, 2, 4, 8, 10, 10 s) and tries at most LATER_ROUND_MODELS of them, least recently tried
    first. A Retry-After header only blocks the model that sent it, until its time has come;
    when every remaining model is blocked the call waits for the earliest one. A call stops at
    permanent errors, at MAX_ATTEMPTS HTTP requests, at MAX_ROUNDS rounds, or when the next
    round no longer fits in the total limit. The final log line names the reason.
    """
    if endpoint not in ENDPOINTS:
        raise ValueError("unknown endpoint")
    model_limit = settings.OPENROUTER_TIMEOUT_S if model_timeout_s is None else model_timeout_s
    total = OVERALL_DEADLINE_S if total_timeout_s is None else total_timeout_s
    start = time.monotonic()
    malformed = False
    attempts = 0
    alive = list(models if models is not None else settings.OPENROUTER_MODELS)
    not_before = {}
    last_tried = {}
    rounds = 0
    round_no = 0
    reason = "max_rounds"
    while True:
        round_no += 1
        if round_no == 1:
            batch = list(alive)
        else:
            if not alive:
                reason = "permanent"
                break
            if round_no > MAX_ROUNDS:
                reason = "max_rounds"
                break
            if attempts >= MAX_ATTEMPTS:
                reason = "attempt_cap"
                break
            wait = min(RETRY_WAIT_S * 2 ** (round_no - 2), MAX_RETRY_WAIT_S)
            now = time.monotonic()
            if not any(not_before.get(m, 0) <= now + wait for m in alive):
                wait = min(not_before[m] for m in alive) - now
                blocked = True
            else:
                blocked = False
            left = total - (now - start)
            if wait + MIN_ATTEMPT_S > left:
                reason = "retry_after" if blocked else "deadline"
                break
            logger.warning(
                "openrouter retry_round round=%d wait_ms=%d endpoint=%s",
                round_no,
                _ms(wait),
                endpoint,
            )
            time.sleep(wait)
            now = time.monotonic()
            eligible = [m for m in alive if not_before.get(m, 0) <= now]
            for model in alive:
                if model not in eligible:
                    logger.warning(
                        "openrouter model=%s round=%d outcome=skipped_retry_after "
                        "latency_ms=0 endpoint=%s",
                        model,
                        round_no,
                        endpoint,
                    )
            eligible.sort(key=lambda m: last_tried.get(m, 0))
            batch = eligible[:LATER_ROUND_MODELS]
        rounds = round_no
        out_of_time = False
        for model in batch:
            if attempts >= MAX_ATTEMPTS:
                break
            remaining = total - (time.monotonic() - start)
            if remaining < MIN_ATTEMPT_S:
                logger.warning(
                    "openrouter model=%s round=%d outcome=skipped_deadline "
                    "latency_ms=0 endpoint=%s",
                    model,
                    round_no,
                    endpoint,
                )
                out_of_time = True
                break
            per_model = min(model_limit, total / 2, remaining)
            timeout = httpx.Timeout(per_model, connect=min(5.0, per_model))
            attempts += 1
            last_tried[model] = round_no
            t0 = time.monotonic()
            try:
                try:
                    data = _call_model(model, messages, timeout, _wants_reasoning_field(model))
                except httpx.HTTPStatusError as exc:
                    if exc.response.status_code not in (400, 422) or not _wants_reasoning_field(
                        model
                    ):
                        raise
                    logger.warning(
                        "openrouter model=%s round=%d outcome=reasoning_rejected "
                        "latency_ms=%d endpoint=%s",
                        model,
                        round_no,
                        _ms(time.monotonic() - t0),
                        endpoint,
                    )
                    attempts += 1
                    retry_s = min(per_model, max(total - (time.monotonic() - start), 0.5))
                    retry_timeout = httpx.Timeout(retry_s, connect=min(5.0, retry_s))
                    t0 = time.monotonic()
                    data = _call_model(model, messages, retry_timeout, False)
                    _reasoning_rejected.add(model)
            except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError) as exc:
                logger.warning(
                    "openrouter model=%s round=%d outcome=%s latency_ms=%d endpoint=%s",
                    model,
                    round_no,
                    _outcome(exc),
                    _ms(time.monotonic() - t0),
                    endpoint,
                )
                malformed = malformed or isinstance(exc, MalformedContent)
                if _is_transient(exc):
                    after = _retry_after_s(exc)
                    if after is not None:
                        not_before[model] = time.monotonic() + after
                else:
                    alive.remove(model)
                continue
            logger.info(
                "openrouter model=%s round=%d outcome=ok latency_ms=%d endpoint=%s",
                model,
                round_no,
                _ms(time.monotonic() - t0),
                endpoint,
            )
            return data
        if out_of_time:
            reason = "deadline"
            break
        if not alive:
            reason = "permanent"
            break
    if malformed_ok and malformed:
        return {}
    logger.warning(
        "openrouter all_models_failed reason=%s attempts=%d rounds=%d elapsed_ms=%d endpoint=%s",
        reason,
        attempts,
        rounds,
        _ms(time.monotonic() - start),
        endpoint,
    )
    raise AIUnavailable()
