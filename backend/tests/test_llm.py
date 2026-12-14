"""Gemini provider: schema is sent without $ref, valid JSON parses, bad output and blocks raise LLMError."""
import json

import httpx
import pytest

from app.services.extraction import Extracted
from app.services.llm import GeminiProvider, LLMError, _inline_refs


def test_schema_has_no_refs():
    out = _inline_refs(Extracted.model_json_schema())
    assert "$ref" not in json.dumps(out)
    assert "title" in out["properties"] and set(out["required"]) <= set(out["properties"])


def _fake(monkeypatch, status=200, body=None):
    sent = {}

    def post(url, json, timeout, headers):
        sent.update(url=url, body=json, headers=headers)
        return httpx.Response(status, json=body or {}, request=httpx.Request("POST", url))

    monkeypatch.setattr(httpx, "post", post)
    return sent


def _reply(text, finish="STOP"):
    return {"candidates": [{"content": {"parts": [{"text": text}]}, "finishReason": finish}]}


def test_parse_ok(monkeypatch):
    from pydantic import BaseModel

    class R(BaseModel):
        answer: str

    sent = _fake(monkeypatch, body=_reply('{"answer": "hi"}'))
    assert GeminiProvider("k", "m").parse(system="s", user="u", schema=R).answer == "hi"
    assert sent["headers"]["x-goog-api-key"] == "k" and "k" not in sent["url"]


@pytest.mark.parametrize("status,body", [(200, _reply("not json")), (200, _reply("{}", "MAX_TOKENS")),
                                         (200, {"promptFeedback": {"blockReason": "SAFETY"}}), (429, {}), (500, {})])
def test_parse_errors(monkeypatch, status, body):
    from pydantic import BaseModel

    class R(BaseModel):
        answer: str

    _fake(monkeypatch, status, body)
    with pytest.raises(LLMError):
        GeminiProvider("k", "m").parse(system="s", user="u", schema=R)
