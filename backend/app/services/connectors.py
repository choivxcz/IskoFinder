"""Source connectors. Each returns FetchedItems from *publicly accessible* content only:
robots.txt is honoured, private/internal addresses are refused (SSRF guard), no login walls are bypassed.
Add a new source type by writing one function and registering it in CONNECTORS."""
from __future__ import annotations

import ipaddress
import logging
import re
import socket
import unicodedata
from dataclasses import dataclass
from datetime import date, datetime
from functools import lru_cache
from urllib.parse import urljoin, urlsplit
from urllib.robotparser import RobotFileParser

import feedparser
import httpx
from bs4 import BeautifulSoup

from ..config import get_settings
from ..models import Source, SourceKind
from .llm import LLMError, get_llm

log = logging.getLogger(__name__)
MAX_BYTES = 3_000_000
LINK_HINT = re.compile(r"scholar|grant|iskolar|financial[- ]assistance|educational[- ]assistance|stipend|study[- ]now|apply", re.I)


class ConnectorUnavailable(RuntimeError):
    """Source type needs credentials / approval that are not configured."""


def _plain_letters(s: str | None) -> str | None:
    return s and re.sub("[\U0001D400-\U0001D7FF]+", lambda m: unicodedata.normalize("NFKC", m[0]), s)


@dataclass
class FetchedItem:
    url: str | None
    title: str | None
    text: str
    published_at: date | None = None
    lead: bool = False  # text is a search-engine summary, not the page itself

    def __post_init__(self):
        # Facebook posts fake bold with math letters (𝐈𝐒𝐊𝐎𝐋𝐀𝐑 𝐍𝐆 𝐁𝐀𝐘𝐀𝐍); keyword checks and the AI need plain ones
        self.title, self.text = _plain_letters(self.title), _plain_letters(self.text)


def _assert_public(url: str) -> None:
    p = urlsplit(url)
    if p.scheme not in ("http", "https") or not p.hostname:
        raise ValueError(f"Refusing non-http URL: {url}")
    for info in socket.getaddrinfo(p.hostname, None):
        if not _public_ip(info[4][0]):
            raise ValueError(f"Refusing internal address for {p.hostname}")


# NAT64 prefixes embed an IPv4 address; on an IPv6-only network they can reach internal IPv4 hosts.
_NAT64 = (ipaddress.ip_network("64:ff9b::/96"), ipaddress.ip_network("64:ff9b:1::/48"))


def _public_ip(addr: str) -> bool:
    ip = ipaddress.ip_address(addr.split("%")[0])
    if ip.version == 6 and (ip.ipv4_mapped or any(ip in n for n in _NAT64)):
        return False
    return ip.is_global and not ip.is_multicast


def _assert_peer_public(response: httpx.Response) -> None:
    """Checks the address the connection actually reached. The name check above runs before connecting, so a domain
    whose DNS answer changes in between (DNS rebinding) could otherwise point the scanner at an internal host."""
    stream = response.extensions.get("network_stream")
    peer = stream.get_extra_info("server_addr") if stream else None
    if peer and not _public_ip(str(peer[0])):
        response.close()
        raise ValueError(f"Refusing internal address reached for {response.request.url.host}")


def _client() -> httpx.Client:
    # The hook re-checks each hop, so a public page cannot redirect the scanner to an internal address.
    return httpx.Client(timeout=20, follow_redirects=True, max_redirects=5, headers={"User-Agent": get_settings().http_user_agent},
                        event_hooks={"request": [lambda req: _assert_public(str(req.url))], "response": [_assert_peer_public]})


@lru_cache(maxsize=256)
def _robots(origin: str) -> RobotFileParser | None:
    rp = RobotFileParser()
    try:
        with _client() as c:
            r = c.get(origin + "/robots.txt")
        if r.status_code >= 400:
            return None  # no robots.txt -> allowed
        rp.parse(r.text.splitlines())
        return rp
    except httpx.HTTPError:
        return None


def allowed_by_robots(url: str) -> bool:
    p = urlsplit(url)
    rp = _robots(f"{p.scheme}://{p.netloc}")
    return True if rp is None else rp.can_fetch(get_settings().http_user_agent, url)


def fetch(url: str, client: httpx.Client) -> httpx.Response:
    _assert_public(url)
    if not allowed_by_robots(url):
        raise PermissionError(f"robots.txt disallows {url}")
    with client.stream("GET", url) as r:
        r.raise_for_status()
        body = b""
        for chunk in r.iter_bytes():
            body += chunk
            if len(body) > MAX_BYTES:
                raise ValueError(f"Response too large: {url}")
    # iter_bytes() already decompressed the body; drop the encoding headers or httpx would decompress it twice.
    headers = {k: v for k, v in r.headers.items() if k.lower() not in ("content-encoding", "content-length")}
    return httpx.Response(r.status_code, headers=headers, content=body, request=r.request)


def html_to_text(html: str) -> tuple[str | None, str, list[tuple[str, str]]]:
    """Returns (title, readable text, [(href, anchor text)])."""
    soup = BeautifulSoup(html, "html.parser")
    title = soup.title.get_text(strip=True) if soup.title else None
    links = [(a["href"], a.get_text(" ", strip=True)) for a in soup.find_all("a", href=True)]
    for tag in soup(["script", "style", "noscript", "nav", "footer", "header", "form", "iframe", "svg"]):
        tag.decompose()
    main = soup.find("article") or soup.find("main") or soup.body or soup
    for br in main.find_all(["br", "p", "li", "h1", "h2", "h3", "h4", "tr", "div"]):
        br.insert_after("\n")
    text = re.sub(r"\n\s*\n+", "\n\n", re.sub(r"[ \t\xa0]+", " ", main.get_text()))
    return title, text.strip()[:60000], links


def _page_item(url: str, client: httpx.Client) -> FetchedItem:
    r = fetch(url, client)
    title, text, links = html_to_text(r.text)
    apply_links = [urljoin(url, h) for h, t in links if re.search(r"apply|application|form|register|portal", h + " " + t, re.I)]
    if apply_links:
        text += "\n\nLinks on this page:\n" + "\n".join(dict.fromkeys(apply_links[:10]))
    return FetchedItem(url=str(r.url), title=title, text=text)


# ---------------- connectors ----------------
def rss(source: Source, client: httpx.Client) -> list[FetchedItem]:
    r = fetch(source.url, client)
    feed = feedparser.parse(r.content)
    items = []
    for e in feed.entries[:50]:
        body = e.get("content", [{}])[0].get("value") or e.get("summary", "")
        text = html_to_text(body)[1] if "<" in body else body
        pub = None
        if e.get("published_parsed"):
            pub = date(*e.published_parsed[:3])
        title = e.get("title")
        link = e.get("link")
        # Short teaser + scholarship keywords -> read the full article (respecting robots.txt).
        if link and len(text) < 600 and LINK_HINT.search(f"{title} {text}"):
            try:
                full = _page_item(link, client)
                text = full.text
            except Exception as ex:  # keep teaser on failure
                log.info("rss full-text fetch failed %s: %s", link, ex)
        items.append(FetchedItem(url=link, title=title, text=text, published_at=pub))
    return items


def webpage(source: Source, client: httpx.Client) -> list[FetchedItem]:
    """The page itself plus same-site links that look like scholarship announcements (depth 1)."""
    r = fetch(source.url, client)
    title, text, links = html_to_text(r.text)
    items = [FetchedItem(url=str(r.url), title=title, text=text)]
    host = urlsplit(str(r.url)).netloc
    seen = {str(r.url)}
    limit = int(source.config.get("max_pages", get_settings().max_pages_per_source))
    for href, anchor in links:
        u = urljoin(str(r.url), href).split("#")[0]
        if u in seen or urlsplit(u).netloc != host or not LINK_HINT.search(f"{u} {anchor}"):
            continue
        if re.search(r"\.(pdf|jpg|jpeg|png|docx?|xlsx?|zip)$", u, re.I):
            continue
        seen.add(u)
        try:
            items.append(_page_item(u, client))
        except Exception as ex:
            log.info("skip %s: %s", u, ex)
        if len(items) > limit:
            break
    return items


# Sites whose terms forbid automated collection: never fetched, only their search-result summary is used.
NO_FETCH = re.compile(r"(^|\.)(facebook\.com|fb\.com|fb\.watch|instagram\.com|tiktok\.com|x\.com|twitter\.com)$", re.I)


MIN_PAGE_TEXT = 300


def tavily_search(query: str, max_results: int, client: httpx.Client, domains: list[str] | None = None) -> list[tuple[str, str, str]]:
    """Tavily search API: (url, title, snippet). Advanced depth (2 credits) returns the passages that match the query,
    which is what carries the who/what/when/where for results we may not open (Facebook posts)."""
    r = client.post("https://api.tavily.com/search", timeout=60,
                    headers={"Authorization": f"Bearer {get_settings().tavily_api_key}"},
                    json={"query": query, "search_depth": "advanced", "chunks_per_source": 3,
                          "max_results": max_results, "time_range": "year",
                          **({"include_domains": domains} if domains else {})})
    if r.status_code in (401, 403):
        raise ConnectorUnavailable("Tavily rejected the API key (TAVILY_API_KEY)")
    if r.status_code in (429, 432, 433):
        raise ConnectorUnavailable("Tavily monthly credits or rate limit reached; retry later")
    r.raise_for_status()
    return [(x["url"], x.get("title") or "", (x.get("content") or "").strip())
            for x in r.json().get("results", []) if x.get("url")]


def web_search(source: Source, client: httpx.Client) -> list[FetchedItem]:
    query = source.url or "scholarship Philippines now accepting applications"
    n = int(source.config.get("max_results", 8))
    llm = get_llm()
    try:
        if get_settings().tavily_api_key:
            results = tavily_search(query, n, client, source.config.get("include_domains"))
            if extra := source.config.get("extra_query"):
                try:
                    seen = {r[0] for r in results}
                    results += [r for r in tavily_search(extra, 3, client) if r[0] not in seen]
                except (ConnectorUnavailable, httpx.HTTPError) as e:  # keep what the main search already found
                    log.warning("extra search failed: %s", e)
        elif llm:
            results = llm.web_search(query, max_results=n)
        else:
            raise ConnectorUnavailable("Web search needs TAVILY_API_KEY (free plan) or ANTHROPIC_API_KEY")
    except LLMError as e:
        raise ConnectorUnavailable(str(e)) from e
    items = []
    for url, title, snippet in results:
        lead = FetchedItem(url=url, title=title or None, lead=True,
                           text=f"Web search summary (unverified; not the page itself):\n{snippet}")
        if NO_FETCH.search(urlsplit(url).hostname or ""):
            if snippet:
                items.append(lead)
            continue
        try:
            page = _page_item(url, client)
            # a page built by JavaScript reads as (almost) nothing: the search engine's passages say more
            items.append(lead if snippet and len(page.text) < MIN_PAGE_TEXT else page)
        except Exception as ex:  # blocked, robots.txt, gone: fall back to the summary when there is one
            log.info("search result not fetched %s: %s", url, ex)
            if snippet:
                items.append(lead)
    return items


def facebook_page(source: Source, client: httpx.Client) -> list[FetchedItem]:
    """Public posts of a Facebook Page via the official Graph API. Requires a token whose app has
    Meta's 'Page Public Content Access' feature approved (or the page admin's own page token).
    No scraping, no groups, no private content."""
    s = get_settings()
    token = source.config.get("access_token") or s.facebook_graph_token
    if not token:
        raise ConnectorUnavailable("FACEBOOK_GRAPH_TOKEN not configured. Requires Meta app review for "
                                   "Page Public Content Access; use a WEBPAGE/RSS source or manual submission meanwhile.")
    r = client.get(f"https://graph.facebook.com/{s.facebook_graph_version}/{source.url}/posts",
                   params={"fields": "message,permalink_url,created_time", "limit": 25, "access_token": token})
    if r.status_code != 200:
        raise ConnectorUnavailable(f"Graph API error {r.status_code}: {r.json().get('error', {}).get('message', r.text[:200])}")
    out = []
    for p in r.json().get("data", []):
        if not p.get("message"):
            continue
        pub = datetime.fromisoformat(p["created_time"].replace("+0000", "+00:00")).date() if p.get("created_time") else None
        out.append(FetchedItem(url=p.get("permalink_url"), title=None, text=p["message"], published_at=pub))
    return out


CONNECTORS = {
    SourceKind.RSS: rss,
    SourceKind.WEBPAGE: webpage,
    SourceKind.WEB_SEARCH: web_search,
    SourceKind.FACEBOOK_PAGE: facebook_page,
}


def fetch_source(source: Source) -> list[FetchedItem]:
    fn = CONNECTORS.get(source.kind)
    if not fn:
        raise ConnectorUnavailable(f"{source.kind.value} sources receive announcements by manual submission")
    with _client() as c:
        return fn(source, c)
