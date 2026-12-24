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
    assert lines[0].startswith("openrouter model=m1 outcome=timeout latency_ms=")
    assert lines[1].startswith("openrouter model=m2 outcome=ok latency_ms=")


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
    assert f"model=m1 outcome={outcome} latency_ms=" in caplog.text
    assert "model=m2 outcome=ok" in caplog.text


def test_logs_contain_no_request_text(post, post_mate, fake, caplog):
    caplog.set_level("DEBUG")
    fake.script["m1"] = httpx.ReadTimeout("Bình 200000 test-key")
    fake.script["m2"] = _err(500)
    assert post().status_code == 502
    assert post_mate().status_code == 503
    assert "all_models_failed attempts=2" in caplog.text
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
    assert "model=m2 outcome=skipped_deadline" in caplog.text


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
    assert "all_models_failed attempts=2" in caplog.text
    assert base64.b64encode(JPEG).decode() not in caplog.text
    assert "test-key" not in caplog.text
