import json
import re

import httpx
import pytest

from .conftest import GOOD, reply


def _err(status):
    return httpx.Response(status, json={"error": "x"})


def test_fallback_on_timeout(post, fake):
    fake.script["m1"] = httpx.ReadTimeout("slow")
    assert post().status_code == 200
    assert fake.calls == ["m1", "m2"]


def test_fallback_on_network_error(post, fake):
    fake.script["m1"] = httpx.ConnectError("down")
    assert post().status_code == 200


def test_fallback_on_5xx(post, fake):
    fake.script["m1"] = _err(503)
    assert post().status_code == 200
    assert fake.calls == ["m1", "m2"]


def test_fallback_on_429(post, fake):
    fake.script["m1"] = _err(429)
    assert post().status_code == 200


def test_fallback_on_malformed_json(post, fake):
    fake.script["m1"] = reply("not json at all")
    assert post().status_code == 200
    assert fake.calls == ["m1", "m2"]


def test_fallback_on_unexpected_shape(post, fake):
    fake.script["m1"] = httpx.Response(200, json={"nope": 1})
    assert post().status_code == 200


def test_first_model_success_stops(post, fake):
    assert post().status_code == 200
    assert fake.calls == ["m1"]


def test_all_models_fail_502_ai_unavailable(post, fake):
    fake.script["m1"] = httpx.ReadTimeout("slow")
    fake.script["m2"] = _err(500)
    r = post()
    assert r.status_code == 502
    assert r.json() == {"error": "ai_unavailable"}


def test_no_models_configured_502(post, fake, settings):
    settings.OPENROUTER_MODELS = []
    r = post()
    assert r.status_code == 502
    assert r.json() == {"error": "ai_unavailable"}


def test_request_uses_json_mode_and_does_not_leak_key_in_body(post, fake, monkeypatch):
    seen = {}

    def spy(url, **kwargs):
        seen.update(kwargs)
        r = reply(GOOD)
        r.request = httpx.Request("POST", url)
        return r

    monkeypatch.setattr(httpx, "post", spy)
    post()
    assert seen["json"]["response_format"] == {"type": "json_object"}
    assert "test-key" not in str(seen["json"])
    assert seen["timeout"].read <= 10


def test_malformed_everywhere_raises_by_default(fake):
    import pytest

    from ai.client import AIUnavailable, call_openrouter

    fake.script["m1"] = reply("nope")
    fake.script["m2"] = reply("[1]")
    with pytest.raises(AIUnavailable):
        call_openrouter([])


def test_malformed_ok_returns_empty(fake):
    from ai.client import call_openrouter

    fake.script["m1"] = reply("nope")
    fake.script["m2"] = reply("[1]")
    assert call_openrouter([], malformed_ok=True) == {}


def test_malformed_ok_still_raises_on_transport_failure(fake):
    import pytest

    from ai.client import AIUnavailable, call_openrouter

    fake.script["m1"] = httpx.ReadTimeout("slow")
    fake.script["m2"] = _err(503)
    with pytest.raises(AIUnavailable):
        call_openrouter([], malformed_ok=True)


def _fake_clock(monkeypatch, fake, advance_on):
    """Make `time.monotonic` advance by `advance_on[model]` seconds per call to that model."""
    import time

    now = [1000.0]
    monkeypatch.setattr(time, "monotonic", lambda: now[0])
    orig = type(fake).__call__
    fake.timeouts = {}

    def call(self, url, **kwargs):
        model = kwargs["json"]["model"]
        self.timeouts[model] = kwargs["timeout"]
        now[0] += advance_on.get(model, 0.1)
        return orig(self, url, **kwargs)

    monkeypatch.setattr(type(fake), "__call__", call)
    return now


def test_logs_one_line_per_attempt(post, fake, caplog):
    caplog.set_level("INFO", logger="ai.client")
    fake.script["m1"] = httpx.ReadTimeout("slow")
    assert post().status_code == 200
    lines = [r.getMessage() for r in caplog.records if r.name == "ai.client"]
    assert len(lines) == 2
    assert lines[0].startswith("openrouter model=m1 round=1 outcome=timeout latency_ms=")
    assert lines[1].startswith("openrouter model=m2 round=1 outcome=ok latency_ms=")


@pytest.mark.parametrize(
    "err,outcome",
    [
        (_err(503), "503"),
        (_err(429), "429"),
        (reply("nope"), "malformed"),
        (httpx.ConnectError("boom"), "network"),
    ],
)
def test_logs_outcome(fake, caplog, err, outcome):
    from ai.client import call_openrouter

    caplog.set_level("INFO", logger="ai.client")
    fake.script["m1"] = err
    call_openrouter([])
    assert f"model=m1 round=1 outcome={outcome} latency_ms=" in caplog.text
    assert "model=m2 round=1 outcome=ok" in caplog.text


def test_logs_contain_no_request_text(post, post_mate, fake, caplog):
    caplog.set_level("DEBUG")
    fake.script["m1"] = httpx.ReadTimeout("Bình 200000 test-key")
    fake.script["m2"] = _err(500)
    assert post().status_code == 502
    assert post_mate().status_code == 503
    assert "all_models_failed reason=attempt_cap attempts=16 rounds=8" in caplog.text
    for secret in ("Bình", "An trả", "200000", "800k", "test-key", "Bearer"):
        assert secret not in caplog.text


def test_second_model_gets_a_real_attempt_after_first_timeout(post, fake, monkeypatch):
    _fake_clock(monkeypatch, fake, {"m1": 10.0})
    fake.script["m1"] = httpx.ReadTimeout("slow")
    assert post().status_code == 200
    assert fake.calls == ["m1", "m2"]
    assert fake.timeouts["m2"].read >= 9


def test_per_model_timeout_is_capped_so_two_attempts_fit(fake, settings, monkeypatch):
    from ai.client import call_openrouter

    settings.OPENROUTER_TIMEOUT_S = 15
    _fake_clock(monkeypatch, fake, {"m1": 10.0})
    fake.script["m1"] = httpx.ReadTimeout("slow")
    call_openrouter([])
    assert fake.timeouts["m1"].read == 10
    assert fake.calls == ["m1", "m2"]


def test_skips_attempt_when_too_little_time_left(fake, monkeypatch, caplog):
    from ai.client import AIUnavailable, call_openrouter

    _fake_clock(monkeypatch, fake, {"m1": 19.0})
    fake.script["m1"] = httpx.ReadTimeout("slow")
    with pytest.raises(AIUnavailable):
        call_openrouter([])
    assert fake.calls == ["m1"]
    assert "model=m2 round=1 outcome=skipped_deadline" in caplog.text


def test_all_fail_error_codes_differ_from_quota(post, post_mate, post_bill, fake, settings):
    fake.script["m1"] = httpx.ReadTimeout("slow")
    fake.script["m2"] = _err(429)
    assert post().json() == {"error": "ai_unavailable"}
    assert post().status_code == 502
    assert post_mate().status_code == 503
    assert post_bill().status_code == 502
    settings.AI_LIMIT_PER_MINUTE = 1
    post(device="dev-q")
    r = post(device="dev-q")
    assert r.status_code == 429
    assert r.json() == {"error": "quota_exceeded"}


GOOD_JSON = '{"amount": 200000, "note": "Tiền xăng", "category": "Di chuyển", "payer": "Bình"}'


@pytest.mark.parametrize(
    "content",
    [
        f"```json\n{GOOD_JSON}\n```",
        f"```\n{GOOD_JSON}\n```",
        f"```JSON\n{GOOD_JSON}\n```",
        f"Here is the result: {GOOD_JSON} Hope it helps.",
    ],
)
def test_parses_wrapped_json(post, fake, content):
    fake.script["m1"] = reply(content)
    r = post()
    assert r.status_code == 200
    assert r.json()["amount"] == 200000
    assert fake.calls == ["m1"]


@pytest.mark.parametrize("content", ["Xin lỗi, tôi không đọc được", "[1, 2]", "{broken", ""])
def test_no_json_object_is_malformed(fake, content):
    from ai.client import call_openrouter

    fake.script["m1"] = reply(content)
    assert call_openrouter([])["amount"] == 200000
    assert fake.calls == ["m1", "m2"]
    fake.script["m2"] = reply(content)
    assert call_openrouter([], malformed_ok=True) == {}


def test_extract_object_cases():
    from ai.client import MalformedContent, _extract_object

    assert _extract_object('x {"a": {"b": 1}} y') == {"a": {"b": 1}}
    assert _extract_object('see {"a": "}{"} ok') == {"a": "}{"}
    assert _extract_object('{oops} then {"a": 1}') == {"a": 1}
    with pytest.raises(MalformedContent):
        _extract_object(None)
    with pytest.raises(MalformedContent):
        _extract_object("{" * 1000)


def test_bill_uses_bill_timeouts(post_bill, fake, settings, monkeypatch):
    settings.AI_BILL_MODEL_TIMEOUT_S = 20
    settings.AI_BILL_TOTAL_TIMEOUT_S = 45
    _fake_clock(monkeypatch, fake, {"m1": 20.0})
    fake.script["m1"] = httpx.ReadTimeout("slow")
    assert post_bill().status_code == 200
    assert fake.timeouts["m1"].read == 20
    assert fake.timeouts["m2"].read >= 20


def test_text_and_mate_keep_default_limits(post, post_mate, fake, monkeypatch):
    _fake_clock(monkeypatch, fake, {})
    post()
    assert fake.timeouts["m1"].read <= 10
    fake.timeouts.clear()
    post_mate()
    assert fake.timeouts["m1"].read <= 10


def test_bill_settings_defaults(monkeypatch):
    import importlib

    from config import settings as cfg

    monkeypatch.delenv("AI_BILL_MODEL_TIMEOUT_S", raising=False)
    monkeypatch.delenv("AI_BILL_TOTAL_TIMEOUT_S", raising=False)
    try:
        s = importlib.reload(cfg)
        assert (s.AI_BILL_MODEL_TIMEOUT_S, s.AI_BILL_TOTAL_TIMEOUT_S) == (20, 45)
        assert s.AI_BILL_MODEL_TIMEOUT_S > s.OPENROUTER_TIMEOUT_S
        assert s.AI_BILL_TOTAL_TIMEOUT_S > 20
    finally:
        monkeypatch.undo()
        importlib.reload(cfg)


@pytest.mark.parametrize(
    "fixture,endpoint", [("post", "text"), ("post_bill", "bill"), ("post_mate", "mate")]
)
def test_log_line_has_endpoint(request, fake, caplog, fixture, endpoint):
    caplog.set_level("INFO", logger="ai.client")
    fake.script["m1"] = httpx.ReadTimeout("slow")
    assert request.getfixturevalue(fixture)().status_code == 200
    lines = [r.getMessage() for r in caplog.records if r.name == "ai.client"]
    assert len(lines) == 2
    assert all(line.endswith(f"endpoint={endpoint}") for line in lines)


def test_bill_first_model_timeout_then_second_succeeds(post_bill, fake, caplog):
    caplog.set_level("INFO", logger="ai.client")
    fake.script["m1"] = httpx.ReadTimeout("slow")
    assert post_bill().status_code == 200
    assert fake.calls == ["m1", "m2"]
    lines = [r.getMessage() for r in caplog.records if r.name == "ai.client"]
    assert "outcome=timeout" in lines[0] and lines[0].endswith("endpoint=bill")
    assert "outcome=ok" in lines[1] and lines[1].endswith("endpoint=bill")


def test_bill_logs_contain_no_image_data(post_bill, fake, caplog):
    import base64

    from .conftest import JPEG

    caplog.set_level("DEBUG")
    fake.script["m1"] = httpx.ReadTimeout("boom")
    fake.script["m2"] = _err(500)
    assert post_bill().status_code == 502
    assert "all_models_failed reason=attempt_cap attempts=16 rounds=8" in caplog.text
    assert base64.b64encode(JPEG).decode() not in caplog.text
    assert "test-key" not in caplog.text


def _reasoning_of(fake, model):
    return [b.get("reasoning") for b in fake.bodies if b["model"] == model]


def test_reasoning_off_by_default_on_text_bill_mate(post, post_bill, post_mate, fake):
    assert post().status_code == 200
    assert post_bill().status_code == 200
    assert post_mate().status_code == 200
    assert len(fake.bodies) == 3
    for body in fake.bodies:
        assert body["reasoning"] == {"effort": "none", "exclude": True}


def test_reasoning_effort_from_settings(post, fake, settings):
    settings.OPENROUTER_REASONING_EFFORT = "low"
    post()
    assert fake.bodies[0]["reasoning"] == {"effort": "low", "exclude": True}


def test_reasoning_empty_setting_sends_no_field(post, fake, settings):
    settings.OPENROUTER_REASONING_EFFORT = ""
    post()
    assert "reasoning" not in fake.bodies[0]


def test_reasoning_skipped_for_opted_out_model_only(post, fake, settings):
    settings.OPENROUTER_NO_REASONING_MODELS = ["m1"]
    fake.script["m1"] = _err(503)
    post()
    assert _reasoning_of(fake, "m1") == [None]
    assert _reasoning_of(fake, "m2") == [{"effort": "none", "exclude": True}]


@pytest.mark.parametrize("status", [400, 422])
def test_reasoning_rejected_retries_without_field(post, fake, status, monkeypatch):
    rejecting = {"on": True}
    orig = fake.__call__

    def call(url, **kwargs):
        if "reasoning" in kwargs["json"] and rejecting["on"]:
            fake.script["m1"] = _err(status)
        else:
            fake.script.pop("m1", None)
        return orig(url, **kwargs)

    monkeypatch.setattr(httpx, "post", call)
    assert post().status_code == 200
    assert fake.calls == ["m1", "m1"]
    assert "reasoning" in fake.bodies[0] and "reasoning" not in fake.bodies[1]
    # remembered: the next request does not send the field to m1 at all
    assert post().status_code == 200
    assert fake.calls == ["m1", "m1", "m1"]
    assert "reasoning" not in fake.bodies[2]


def test_400_without_reasoning_moves_to_next_model(post, fake, settings):
    settings.OPENROUTER_REASONING_EFFORT = ""
    fake.script["m1"] = _err(400)
    assert post().status_code == 200
    assert fake.calls == ["m1", "m2"]


def test_400_even_after_retry_moves_to_next_model(post, fake):
    fake.script["m1"] = _err(400)
    assert post().status_code == 200
    assert fake.calls == ["m1", "m1", "m2"]
    # not remembered: the failure was not caused by the reasoning field
    assert post().status_code == 200
    assert fake.calls == ["m1", "m1", "m2", "m1", "m1", "m2"]
    assert [b.get("reasoning") for b in fake.bodies if b["model"] == "m1"][2] == {
        "effort": "none",
        "exclude": True,
    }


def test_404_falls_through_immediately_and_is_logged(post, fake, caplog):
    fake.script["m1"] = _err(404)
    with caplog.at_level("WARNING"):
        assert post().status_code == 200
    assert fake.calls == ["m1", "m2"]
    assert "model=m1 round=1 outcome=404" in caplog.text


def test_all_models_404_is_502(post, fake):
    fake.script["m1"] = _err(404)
    fake.script["m2"] = _err(404)
    r = post()
    assert r.status_code == 502
    assert r.json() == {"error": "ai_unavailable"}


def test_reasoning_settings_defaults_from_env(monkeypatch):
    import importlib

    from config import settings as cfg

    monkeypatch.delenv("OPENROUTER_REASONING_EFFORT", raising=False)
    monkeypatch.delenv("OPENROUTER_NO_REASONING_MODELS", raising=False)
    try:
        s = importlib.reload(cfg)
        assert s.OPENROUTER_REASONING_EFFORT == "none"
        assert s.OPENROUTER_NO_REASONING_MODELS == []
        monkeypatch.setenv("OPENROUTER_REASONING_EFFORT", "low")
        monkeypatch.setenv("OPENROUTER_NO_REASONING_MODELS", "a/b, c/d")
        s = importlib.reload(cfg)
        assert s.OPENROUTER_REASONING_EFFORT == "low"
        assert s.OPENROUTER_NO_REASONING_MODELS == ["a/b", "c/d"]
    finally:
        monkeypatch.undo()
        importlib.reload(cfg)


# --- second round (#974) ---


def _bill_ok_after_429(fake):
    fake.script["m1"] = [_err(429), reply(GOOD)]
    fake.script["m2"] = _err(429)


def test_bill_round1_all_429_round2_ok(post_bill, fake):
    _bill_ok_after_429(fake)
    assert post_bill().status_code == 200
    assert fake.calls == ["m1", "m2", "m1"]
    assert fake.sleeps == [1.0]


def test_round2_respects_retry_after(fake, monkeypatch):
    from ai.client import call_openrouter

    _clock_with_sleep(monkeypatch, fake)
    r = httpx.Response(429, json={"error": "x"}, headers={"Retry-After": "3"})
    fake.script["m1"] = [r, reply(GOOD)]
    fake.script["m2"] = _err(429)
    call_openrouter([])
    # m2 is retried after 1 s; m1 is blocked for 3 s and comes back in round 3
    assert fake.calls == ["m1", "m2", "m2", "m1"]
    assert fake.sleeps == [1.0, 2.0]


def test_retry_after_longer_than_cap_skips_round2(fake):
    from ai.client import AIUnavailable, call_openrouter

    r = httpx.Response(429, json={"error": "x"}, headers={"Retry-After": "30"})
    fake.script["m1"] = r
    fake.script["m2"] = r
    with pytest.raises(AIUnavailable):
        call_openrouter([])
    assert fake.calls == ["m1", "m2"]
    assert fake.sleeps == []


def test_retry_after_junk_uses_default_wait(fake):
    from ai.client import call_openrouter

    r = httpx.Response(503, json={"error": "x"}, headers={"Retry-After": "soon"})
    fake.script["m1"] = [r, reply(GOOD)]
    fake.script["m2"] = r
    call_openrouter([])
    assert fake.sleeps == [1.0]


@pytest.mark.parametrize(
    "err", [_err(502), _err(503), httpx.ConnectError("x"), httpx.ReadTimeout("x")]
)
def test_round2_on_transient_errors(fake, err):
    from ai.client import call_openrouter

    fake.script["m1"] = [err, reply(GOOD)]
    fake.script["m2"] = err
    call_openrouter([])
    assert fake.calls == ["m1", "m2", "m1"]


@pytest.mark.parametrize("status", [400, 401, 402, 403, 404])
def test_permanent_error_not_retried(fake, status, caplog, settings):
    settings.OPENROUTER_REASONING_EFFORT = ""
    from ai.client import AIUnavailable, call_openrouter

    fake.script["m1"] = _err(status)
    fake.script["m2"] = _err(status)
    with pytest.raises(AIUnavailable):
        call_openrouter([])
    assert fake.sleeps == []
    assert "retry_round" not in caplog.text
    assert set(fake.calls) == {"m1", "m2"}
    assert fake.calls.count("m1") == fake.calls.count("m2") == 1


def test_round2_skips_models_with_permanent_error(fake):
    from ai.client import call_openrouter

    fake.script["m1"] = _err(401)
    fake.script["m2"] = [_err(429), reply(GOOD)]
    call_openrouter([])
    assert fake.calls == ["m1", "m2", "m2"]


def test_attempt_log_has_round_and_outcome(post_bill, fake, caplog):
    caplog.set_level("INFO", logger="ai.client")
    _bill_ok_after_429(fake)
    assert post_bill().status_code == 200
    assert "round=1 outcome=429" in caplog.text
    assert "model=m1 round=2 outcome=ok" in caplog.text
    assert caplog.text.count("retry_round") == 1
    assert "endpoint=bill" in caplog.text


def test_bill_both_rounds_fail_ai_unavailable(post_bill, fake):
    fake.script["m1"] = _err(429)
    fake.script["m2"] = _err(503)
    r = post_bill()
    assert r.status_code == 502
    assert r.json() == {"error": "ai_unavailable"}
    assert fake.calls == ["m1", "m2"] * 8
    assert fake.sleeps == [1.0, 2.0, 4.0, 8.0, 10.0, 10.0, 10.0]


def test_no_second_round_when_no_time_left(fake, monkeypatch):
    from ai.client import AIUnavailable, call_openrouter

    _fake_clock(monkeypatch, fake, {"m1": 8.0, "m2": 8.0})
    fake.script["m1"] = _err(429)
    fake.script["m2"] = _err(429)
    with pytest.raises(AIUnavailable):
        call_openrouter([], total_timeout_s=18.0)
    assert fake.calls == ["m1", "m2"]
    assert fake.sleeps == []


def test_timeout_using_deadline_gives_no_round2(fake, monkeypatch):
    from ai.client import AIUnavailable, call_openrouter

    _fake_clock(monkeypatch, fake, {"m1": 19.0})
    fake.script["m1"] = httpx.ReadTimeout("slow")
    with pytest.raises(AIUnavailable):
        call_openrouter([])
    assert fake.sleeps == []


def test_text_and_mate_retry_within_their_limit(post, post_mate, fake):
    fake.script["m1"] = [_err(503), reply(GOOD)]
    fake.script["m2"] = _err(503)
    assert post().status_code == 200
    assert fake.calls == ["m1", "m2", "m1"]
    from ai.tests.conftest import MATE_BODY  # noqa: F401

    fake.calls.clear()
    fake.script["m1"] = [_err(503), reply(GOOD)]
    assert post_mate().status_code in (200, 502, 503)
    assert fake.calls[:3] == ["m1", "m2", "m1"]


def test_backoff_doubles_1_2_4(fake):
    from ai.client import AIUnavailable, call_openrouter

    fake.script["m1"] = _err(429)
    fake.script["m2"] = _err(429)
    with pytest.raises(AIUnavailable):
        call_openrouter([], total_timeout_s=1000.0)
    assert fake.sleeps[:3] == [1.0, 2.0, 4.0]


def test_attempts_capped(fake, caplog):
    from ai.client import MAX_ATTEMPTS, MAX_ROUNDS, AIUnavailable, call_openrouter

    fake.script["m1"] = _err(429)
    fake.script["m2"] = _err(429)
    with pytest.raises(AIUnavailable):
        call_openrouter([], total_timeout_s=1000.0)
    rounds = int(
        re.search(r"all_models_failed reason=\w+ attempts=\d+ rounds=(\d+)", caplog.text).group(1)
    )
    assert rounds <= MAX_ROUNDS
    assert "all_models_failed reason=attempt_cap" in caplog.text
    assert len(fake.calls) == MAX_ATTEMPTS
    assert len(fake.sleeps) <= MAX_ROUNDS - 1


def _body_error(code):
    return httpx.Response(200, json={"error": {"code": code, "message": "secret text"}})


@pytest.mark.parametrize("code", [429, 503])
def test_200_error_body_transient_is_retried(fake, code, caplog):
    from ai.client import call_openrouter

    fake.script["m1"] = [_body_error(code), reply(GOOD)]
    fake.script["m2"] = _body_error(code)
    call_openrouter([])
    assert fake.calls == ["m1", "m2", "m1"]
    assert fake.sleeps == [1.0]
    assert f"outcome={code}" in caplog.text
    assert "secret text" not in caplog.text


def test_200_error_body_permanent_is_not_retried(fake):
    from ai.client import AIUnavailable, call_openrouter

    fake.script["m1"] = _body_error(401)
    fake.script["m2"] = _body_error(401)
    with pytest.raises(AIUnavailable):
        call_openrouter([])
    assert fake.calls == ["m1", "m2"]
    assert fake.sleeps == []


@pytest.mark.parametrize("code", [True, "429", None, 200, 1.5])
def test_200_error_body_with_bad_code_is_ignored(fake, code):
    from ai.client import call_openrouter

    body = {"error": {"code": code}, "choices": [{"message": {"content": json.dumps(GOOD)}}]}
    fake.script["m1"] = httpx.Response(200, json=body)
    assert call_openrouter([]) == GOOD
    assert fake.calls == ["m1"]


def test_retry_after_3_only_blocks_that_model(fake, monkeypatch):
    from ai.client import AIUnavailable, call_openrouter

    _clock_with_sleep(monkeypatch, fake)
    r = httpx.Response(429, json={"error": "x"}, headers={"Retry-After": "3"})
    fake.script["m1"] = r
    fake.script["m2"] = _err(429)
    with pytest.raises(AIUnavailable):
        call_openrouter([], total_timeout_s=1000.0)
    assert fake.sleeps[:3] == [1.0, 2.0, 4.0]
    assert fake.calls[:4] == ["m1", "m2", "m2", "m1"]


def test_retry_after_long_stops_with_reason_retry_after(fake, caplog, monkeypatch):
    from ai.client import AIUnavailable, call_openrouter

    _clock_with_sleep(monkeypatch, fake)
    r = httpx.Response(429, json={"error": "x"}, headers={"Retry-After": "30"})
    fake.script["m1"] = r
    fake.script["m2"] = r
    with pytest.raises(AIUnavailable):
        call_openrouter([])
    assert fake.sleeps == []
    assert fake.calls == ["m1", "m2"]
    assert "all_models_failed reason=retry_after" in caplog.text


def test_all_retry_after_30_fits_bill_limit_then_succeeds(fake, monkeypatch):
    from ai.client import call_openrouter

    _clock_with_sleep(monkeypatch, fake)
    r = httpx.Response(429, json={"error": "x"}, headers={"Retry-After": "30"})
    fake.script["m1"] = [r, reply(GOOD)]
    fake.script["m2"] = r
    assert call_openrouter([], total_timeout_s=45.0) == GOOD
    assert len(fake.sleeps) == 1 and 29.5 < fake.sleeps[0] < 30.0


def test_four_models_429_for_15s_then_ok_succeeds(fake, monkeypatch):
    from ai.client import call_openrouter

    models = ["m1", "m2", "m3", "m4"]
    now = _clock_with_sleep(monkeypatch, fake)
    start = now[0]

    orig = type(fake).__call__

    def call(self, url, **kwargs):
        if now[0] >= start + 15:
            self.script = {}
        return orig(self, url, **kwargs)

    monkeypatch.setattr(type(fake), "__call__", call)
    for m in models:
        fake.script[m] = _err(429)
    assert call_openrouter([], models=models, total_timeout_s=45.0) == GOOD


def test_one_model_retry_after_30_others_recover_round_3(fake, monkeypatch):
    from ai.client import call_openrouter

    _clock_with_sleep(monkeypatch, fake)
    r = httpx.Response(429, json={"error": "x"}, headers={"Retry-After": "30"})
    fake.script["m1"] = r
    fake.script["m2"] = _err(429)
    fake.script["m3"] = [_err(429), _err(429), reply(GOOD)]
    assert call_openrouter([], models=["m1", "m2", "m3"], total_timeout_s=45.0) == GOOD
    assert fake.calls.count("m1") == 1


@pytest.mark.parametrize("n", [2, 3, 4, 5])
def test_bill_all_429_keeps_trying_until_near_limit(fake, monkeypatch, caplog, n):
    from ai.client import MAX_ATTEMPTS, AIUnavailable, call_openrouter

    models = [f"m{i}" for i in range(n)]
    now = _clock_with_sleep(monkeypatch, fake)
    start = now[0]
    for m in models:
        fake.script[m] = _err(429)
    with pytest.raises(AIUnavailable):
        call_openrouter([], models=models, total_timeout_s=45.0)
    assert fake.sleeps == sorted(fake.sleeps)
    assert len(fake.sleeps) >= 3
    assert 25 <= now[0] - start <= 45
    assert len(fake.calls) <= MAX_ATTEMPTS
    assert set(fake.calls) == set(models)
    assert "all_models_failed reason=" in caplog.text


def test_later_rounds_try_at_most_two_models(fake, monkeypatch):
    from ai.client import AIUnavailable, call_openrouter

    models = ["m1", "m2", "m3", "m4"]
    _clock_with_sleep(monkeypatch, fake)
    for m in models:
        fake.script[m] = _err(429)
    with pytest.raises(AIUnavailable):
        call_openrouter([], models=models, total_timeout_s=45.0)
    assert fake.calls[:4] == models
    assert fake.calls[4:8] == ["m1", "m2", "m3", "m4"]


def test_recovers_on_round_3_with_logs(fake, caplog):
    from ai.client import call_openrouter

    caplog.set_level("INFO", logger="ai.client")
    fake.script["m1"] = [_err(429), _err(429), reply(GOOD)]
    fake.script["m2"] = _err(429)
    assert call_openrouter([]) == GOOD
    assert fake.calls == ["m1", "m2", "m1", "m2", "m1"]
    assert fake.sleeps == [1.0, 2.0]
    assert "retry_round round=2 wait_ms=1000" in caplog.text
    assert "retry_round round=3 wait_ms=2000" in caplog.text
    assert "model=m1 round=3 outcome=ok" in caplog.text
    assert "all_models_failed" not in caplog.text


def test_logs_have_no_bill_content(post_bill, fake, caplog):
    caplog.set_level("INFO", logger="ai.client")
    fake.script["m1"] = _err(429)
    fake.script["m2"] = _err(429)
    post_bill()
    assert "retry_round" in caplog.text
    assert "base64" not in caplog.text
    assert "data:image" not in caplog.text


def _clock_with_sleep(monkeypatch, fake):
    """A clock that advances on each request (0.1 s) and on each sleep."""
    import time

    now = [1000.0]
    monkeypatch.setattr(time, "monotonic", lambda: now[0])

    def sleep(s):
        fake.sleeps.append(s)
        now[0] += s

    monkeypatch.setattr(time, "sleep", sleep)
    orig = type(fake).__call__

    def call(self, url, **kwargs):
        now[0] += 0.1
        return orig(self, url, **kwargs)

    monkeypatch.setattr(type(fake), "__call__", call)
    return now


def test_bill_total_limit_holds(post_bill, fake, settings, monkeypatch):
    settings.AI_BILL_TOTAL_TIMEOUT_S = 6.0
    now = _clock_with_sleep(monkeypatch, fake)
    fake.script["m1"] = _err(429)
    fake.script["m2"] = _err(429)
    r = post_bill()
    assert r.status_code == 502
    assert r.json() == {"error": "ai_unavailable"}
    assert now[0] - 1000.0 <= 6.0
    assert fake.sleeps == [1.0, 2.0]


def test_text_and_mate_total_limit_holds(post, post_mate, fake, monkeypatch):
    now = _clock_with_sleep(monkeypatch, fake)
    fake.script["m1"] = _err(503)
    fake.script["m2"] = _err(503)
    for poster, status in ((post, 502), (post_mate, 503)):
        start = now[0]
        fake.sleeps.clear()
        assert poster().status_code == status
        assert now[0] - start <= 20.0
        assert fake.sleeps == [1.0, 2.0, 4.0, 8.0]
