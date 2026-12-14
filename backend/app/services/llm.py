"""LLM provider abstraction. The rest of the app only sees `get_llm()`; swap providers here.
Returns None when no provider is configured so callers fall back to deterministic code paths."""
from __future__ import annotations

import logging
from functools import lru_cache
from typing import TypeVar

from pydantic import BaseModel

from ..config import get_settings

log = logging.getLogger(__name__)
T = TypeVar("T", bound=BaseModel)


class LLMError(RuntimeError):
    pass


class LLMQuotaError(LLMError):
    """Rate limit or quota: retrying the next item now would fail too."""


class AnthropicProvider:
    name = "anthropic"

    def __init__(self, api_key: str, model: str, effort: str):
        import anthropic

        self._anthropic = anthropic
        self.client = anthropic.Anthropic(api_key=api_key, timeout=180, max_retries=2)
        self.model = model
        self.effort = effort

    def parse(self, *, system: str, user: str, schema: type[T], max_tokens: int = 16000) -> T:
        """Structured output validated against a Pydantic schema."""
        a = self._anthropic
        try:
            resp = self.client.beta.messages.parse(
                model=self.model,
                max_tokens=max_tokens,
                system=system,
                messages=[{"role": "user", "content": user}],
                output_format=schema,
                output_config={"effort": self.effort},
                thinking={"type": "adaptive"},
                # Server-side refusal fallback: re-runs a declined request on a fallback model.
                betas=["server-side-fallback-2026-07-01"],
                fallbacks="default",
            )
        except a.RateLimitError as e:
            raise LLMQuotaError("AI provider rate limit reached; retry later") from e
        except a.APIStatusError as e:
            raise LLMError(f"AI provider error {e.status_code}: {e.message}") from e
        except a.APIConnectionError as e:
            raise LLMError("Could not reach AI provider") from e
        if resp.stop_reason == "refusal":
            raise LLMError("AI provider declined this content")
        if resp.stop_reason == "max_tokens" or resp.parsed_output is None:
            raise LLMError(f"AI output incomplete (stop_reason={resp.stop_reason})")
        return resp.parsed_output

    def web_search(self, query: str, max_results: int = 10) -> list[tuple[str, str, str]]:
        """Uses Claude's server-side web search tool; returns (url, title, snippet). Claude's results are encrypted,
        so snippet is empty and every result must be fetched as a page."""
        a = self._anthropic
        messages: list = [{"role": "user", "content": (
            "Search the public web for current scholarship announcements matching this query and stop "
            f"after searching. Query: {query}")}]
        results: list[tuple[str, str]] = []
        try:
            for _ in range(3):  # resume pause_turn at most twice
                resp = self.client.messages.create(
                    model=self.model, max_tokens=4000, messages=messages,
                    tools=[{"type": "web_search_20260318", "name": "web_search", "max_uses": 3}],
                    output_config={"effort": "low"},
                )
                for block in resp.content:
                    if block.type == "web_search_tool_result" and isinstance(block.content, list):
                        results += [(r.url, r.title) for r in block.content if getattr(r, "url", None)]
                if resp.stop_reason != "pause_turn":
                    break
                messages = [messages[0], {"role": "assistant", "content": resp.content}]
        except a.APIStatusError as e:
            raise LLMError(f"Web search failed ({e.status_code}): {e.message}") from e
        except a.APIConnectionError as e:
            raise LLMError("Could not reach AI provider for web search") from e
        seen, out = set(), []
        for url, title in results:
            if url not in seen:
                seen.add(url)
                out.append((url, title, ""))
        return out[:max_results]


def _inline_refs(schema: dict) -> dict:
    """Pydantic emits $defs/$ref and titles; inline the refs and drop titles so Gemini's schema subset accepts it."""
    defs = schema.get("$defs", {})

    def walk(n, in_props=False):
        if isinstance(n, dict):
            if "$ref" in n and not in_props:
                return walk(defs[n["$ref"].split("/")[-1]])
            if in_props:  # keys here are field names (one may be "title"), not schema keywords
                return {k: walk(v) for k, v in n.items()}
            return {k: walk(v, k == "properties") for k, v in n.items() if k not in ("$defs", "title", "default")}
        return [walk(x) for x in n] if isinstance(n, list) else n

    return walk(schema)


class GeminiProvider:
    """Google Gemini over REST (free tier available), with Google Search grounding for web search."""
    name = "gemini"
    URL = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"

    def __init__(self, api_key: str, model: str):
        self.api_key, self.model = api_key, model

    def parse(self, *, system: str, user: str, schema: type[T], max_tokens: int = 16000) -> T:
        body = {"systemInstruction": {"parts": [{"text": system}]},
                "contents": [{"role": "user", "parts": [{"text": user}]}],
                "generationConfig": {"maxOutputTokens": max_tokens, "thinkingConfig": {"thinkingLevel": get_settings().gemini_thinking},
                                     "responseFormat": {"text": {
                    "mimeType": "APPLICATION_JSON", "schema": _inline_refs(schema.model_json_schema())}}}}
        data = self._post(body)
        if data.get("promptFeedback", {}).get("blockReason"):
            raise LLMError("AI provider declined this content")
        cand = (data.get("candidates") or [{}])[0]
        if cand.get("finishReason") not in (None, "STOP"):
            raise LLMError(f"AI output incomplete (finishReason={cand.get('finishReason')})")
        text = "".join(p.get("text", "") for p in cand.get("content", {}).get("parts", []) if not p.get("thought"))
        try:
            return schema.model_validate_json(text)
        except ValueError as e:
            raise LLMError("AI output did not match the expected format") from e

    def _post(self, body: dict) -> dict:
        import httpx

        try:
            r = httpx.post(self.URL.format(model=self.model), json=body, timeout=180,
                           headers={"x-goog-api-key": self.api_key})  # header, so the key never lands in URL logs
        except httpx.HTTPError as e:
            raise LLMError(f"Could not reach AI provider ({type(e).__name__})") from e
        if r.status_code == 429:
            raise LLMQuotaError("AI provider quota or rate limit reached; retry later")
        if r.status_code >= 400:
            raise LLMError(f"AI provider error {r.status_code}: {r.text[:300]}")
        return r.json()

    def web_search(self, query: str, max_results: int = 10) -> list[tuple[str, str, str]]:
        """Google Search grounding. Returns (url, title, snippet): snippet is the model's summary sentences that
        Google attributes to that result, so a result we may not fetch (a Facebook post) still yields who/what/when/where."""
        import httpx

        prompt = ("Search the web for scholarship or educational assistance announcements that are open now or opening "
                  f"soon, for: {query}. Include posts on official LGU, school and government Facebook pages. Write one "
                  "short paragraph per announcement: who offers it, what it is, the application dates or deadline, and "
                  "where or how to apply. Only state what the sources say; write 'not stated' for anything missing.")
        data = self._post({"contents": [{"role": "user", "parts": [{"text": prompt}]}], "tools": [{"google_search": {}}]})
        gm = (data.get("candidates") or [{}])[0].get("groundingMetadata") or {}
        chunks = gm.get("groundingChunks") or []
        snippets: dict[int, list[str]] = {}
        for sup in gm.get("groundingSupports") or []:
            text = (sup.get("segment") or {}).get("text", "").strip()
            for i in sup.get("groundingChunkIndices") or []:
                if text and text not in snippets.setdefault(i, []):
                    snippets[i].append(text)
        out, seen = [], set()
        with httpx.Client(timeout=15) as c:
            for i, ch in enumerate(chunks):
                web = ch.get("web") or {}
                url, title = web.get("uri"), web.get("title") or ""
                if not url or not snippets.get(i):
                    continue
                if "vertexaisearch.cloud.google.com" in url:  # Google's redirect link; read the target without visiting it
                    try:
                        url = c.get(url, follow_redirects=False).headers.get("location") or url
                    except httpx.HTTPError:
                        pass
                if url not in seen:
                    seen.add(url)
                    out.append((url, title, " ".join(snippets[i])))
        return out[:max_results]


@lru_cache
def get_llm() -> AnthropicProvider | GeminiProvider | None:
    s = get_settings()
    if s.anthropic_api_key:
        return AnthropicProvider(s.anthropic_api_key, s.llm_model, s.llm_effort)
    if s.gemini_api_key:
        return GeminiProvider(s.gemini_api_key, s.gemini_model)
    return None
