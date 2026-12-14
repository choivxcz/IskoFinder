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


def test_fetch_gzip_body_is_readable(monkeypatch):
    import gzip

    from app.services import connectors

    html = "<html><body>Scholarship now open</body></html>"
    transport = httpx.MockTransport(lambda req: httpx.Response(
        200, headers={"Content-Encoding": "gzip", "Content-Type": "text/html"}, content=gzip.compress(html.encode())))
    monkeypatch.setattr(connectors, "_assert_public", lambda url: None)
    monkeypatch.setattr(connectors, "allowed_by_robots", lambda url: True)
    with httpx.Client(transport=transport) as c:
        assert connectors.fetch("https://site.example/", c).text == html


def test_gemini_web_search_maps_snippets_to_results(monkeypatch):
    body = {"candidates": [{"content": {"parts": [{"text": "x"}]}, "groundingMetadata": {
        "groundingChunks": [{"web": {"uri": "https://www.facebook.com/PagsanjanLGU/posts/1", "title": "facebook.com"}},
                            {"web": {"uri": "https://unused.example/", "title": "unused"}}],
        "groundingSupports": [{"segment": {"text": "Pagsanjan LGU opens its scholarship until January 30, 2027."},
                               "groundingChunkIndices": [0]}]}}]}
    _fake(monkeypatch, body=body)
    out = GeminiProvider("k", "m").web_search("Pagsanjan Laguna scholarship")
    assert out == [("https://www.facebook.com/PagsanjanLGU/posts/1", "facebook.com",
                    "Pagsanjan LGU opens its scholarship until January 30, 2027.")]


def test_facebook_results_become_leads_without_fetching(monkeypatch):
    from app.models import Source, SourceKind
    from app.services import connectors

    class FakeLLM:
        def web_search(self, q, max_results=8):
            return [("https://www.facebook.com/PagsanjanLGU/posts/1", "facebook.com", "LGU scholarship, deadline Jan 30, 2027.")]

    monkeypatch.setattr(connectors, "get_llm", lambda: FakeLLM())
    monkeypatch.setattr(connectors, "_page_item", lambda *a: (_ for _ in ()).throw(AssertionError("fetched Facebook")))
    items = connectors.web_search(Source(name="t", kind=SourceKind.WEB_SEARCH, url="q", config={}), None)
    assert len(items) == 1 and items[0].lead and "deadline Jan 30, 2027" in items[0].text


def test_tavily_results_used_for_web_search(monkeypatch):
    from app.models import Source, SourceKind
    from app.services import connectors

    monkeypatch.setattr(connectors.get_settings(), "tavily_api_key", "tvly-test")
    seen = {}

    def handler(req):
        seen.update(auth=req.headers["authorization"], body=json.loads(req.content))
        return httpx.Response(200, json={"results": [
            {"url": "https://www.facebook.com/DLSULaguna/posts/1", "title": "Laguna 500 scholarship application 2026",
             "content": "Awardees receive PhP20,000 per term. Apply until January 30, 2027."}]})

    with httpx.Client(transport=httpx.MockTransport(handler)) as c:
        items = connectors.web_search(Source(name="t", kind=SourceKind.WEB_SEARCH, url="Laguna scholarship", config={}), c)
    assert seen["auth"] == "Bearer tvly-test" and seen["body"]["query"] == "Laguna scholarship"
    assert len(items) == 1 and items[0].lead and "January 30, 2027" in items[0].text
